/**
 * Legal Research Agent - Main orchestrator for the 9-server MCP stack
 */

import { EventEmitter } from 'events';
import { randomUUID } from 'crypto';
import { serverManager } from '../mcp/MCPServerManager.js';
import { QueryRouter } from './QueryRouter.js';
import { ResultAggregator } from './ResultAggregator.js';
import { ContextManager } from './ContextManager.js';
import { logger } from '../utils/logger.js';
import type {
  ResearchQuery,
  ResearchContext,
  AggregatedResult,
  DataSource,
  HealthStatus,
} from '../types/index.js';

const log = logger.child({ module: 'LegalResearchAgent' });

export interface AgentConfig {
  autoConnect?: boolean;
  parallelQueries?: number;
  timeout?: number;
  enableContext?: boolean;
}

export interface ResearchRequest {
  query: string;
  sources?: DataSource[];
  context?: Partial<ResearchContext>;
  options?: {
    maxResults?: number;
    includeRelated?: boolean;
    saveTosession?: boolean;
  };
}

export interface ResearchResponse {
  id: string;
  query: string;
  results: AggregatedResult;
  suggestions?: string[];
  relatedQueries?: string[];
  processingTime: number;
}

export class LegalResearchAgent extends EventEmitter {
  private config: AgentConfig;
  private queryRouter: QueryRouter;
  private resultAggregator: ResultAggregator;
  private contextManager: ContextManager;
  private initialized = false;

  constructor(config: AgentConfig = {}) {
    super();
    this.config = {
      autoConnect: true,
      parallelQueries: 5,
      timeout: 60000,
      enableContext: true,
      ...config,
    };

    this.queryRouter = new QueryRouter();
    this.resultAggregator = new ResultAggregator();
    this.contextManager = new ContextManager();
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;

    log.info('Initializing Legal Research Agent...');

    // Register all MCP servers
    await this.registerServers();

    if (this.config.autoConnect) {
      await this.connectAll();
    }

    if (this.config.enableContext) {
      await this.contextManager.initialize();
    }

    this.initialized = true;
    log.info('Legal Research Agent initialized');
    this.emit('initialized');
  }

  private async registerServers(): Promise<void> {
    // USPTO Server
    await serverManager.registerServer({
      name: 'uspto',
      description: '60+ USPTO tools for patent prosecution, PTAB, prior art, litigation',
      version: '1.0.0',
      transport: {
        type: 'stdio',
        command: 'node',
        args: ['dist/servers/uspto/index.js'],
      },
      capabilities: { tools: true },
      tools: [],
    });

    // Lens Server
    await serverManager.registerServer({
      name: 'lens',
      description: '697K+ global patents (US, EP, WO, CN, JP)',
      version: '1.0.0',
      transport: {
        type: 'stdio',
        command: 'node',
        args: ['dist/servers/lens/index.js'],
      },
      capabilities: { tools: true },
      tools: [],
    });

    // SEC Server
    await serverManager.registerServer({
      name: 'sec',
      description: 'SEC filings (10-K, 10-Q, 8-K, insider transactions, XBRL)',
      version: '1.0.0',
      transport: {
        type: 'stdio',
        command: 'node',
        args: ['dist/servers/sec/index.js'],
      },
      capabilities: { tools: true },
      tools: [],
    });

    // CourtListener Server
    await serverManager.registerServer({
      name: 'courtlistener',
      description: 'Federal court dockets, opinions, judges',
      version: '1.0.0',
      transport: {
        type: 'stdio',
        command: 'node',
        args: ['dist/servers/courtlistener/index.js'],
      },
      capabilities: { tools: true },
      tools: [],
    });

    // OpenAlex Server
    await serverManager.registerServer({
      name: 'openalex',
      description: '250M+ academic papers for prior art research',
      version: '1.0.0',
      transport: {
        type: 'stdio',
        command: 'node',
        args: ['dist/servers/openalex/index.js'],
      },
      capabilities: { tools: true },
      tools: [],
    });

    // Federal Register Server
    await serverManager.registerServer({
      name: 'federal_register',
      description: 'Executive orders, regulations, agency actions',
      version: '1.0.0',
      transport: {
        type: 'stdio',
        command: 'node',
        args: ['dist/servers/federal-register/index.js'],
      },
      capabilities: { tools: true },
      tools: [],
    });

    // Congress Server
    await serverManager.registerServer({
      name: 'congress',
      description: 'Bills, resolutions, committee information',
      version: '1.0.0',
      transport: {
        type: 'stdio',
        command: 'node',
        args: ['dist/servers/congress/index.js'],
      },
      capabilities: { tools: true },
      tools: [],
    });

    // Microsoft Graph Server
    await serverManager.registerServer({
      name: 'microsoft_graph',
      description: 'Internal docs, Teams, Outlook emails and meetings',
      version: '1.0.0',
      transport: {
        type: 'stdio',
        command: 'node',
        args: ['dist/servers/microsoft-graph/index.js'],
      },
      capabilities: { tools: true },
      tools: [],
    });

    // Context Server
    await serverManager.registerServer({
      name: 'context',
      description: 'Research session management and cross-references',
      version: '1.0.0',
      transport: {
        type: 'stdio',
        command: 'node',
        args: ['dist/servers/context/index.js'],
      },
      capabilities: { tools: true },
      tools: [],
    });

    log.info('All 9 MCP servers registered');
  }

  async connectAll(): Promise<Map<DataSource, Error | null>> {
    log.info('Connecting to all MCP servers...');
    const results = await serverManager.connectAll();

    let connected = 0;
    let failed = 0;
    for (const [source, error] of results) {
      if (error) {
        log.error({ source, error: error.message }, 'Failed to connect');
        failed++;
      } else {
        log.info({ source }, 'Connected');
        connected++;
      }
    }

    log.info({ connected, failed, total: results.size }, 'Connection complete');
    this.emit('connected', { connected, failed });
    return results;
  }

  async research(request: ResearchRequest): Promise<ResearchResponse> {
    const startTime = Date.now();
    const requestId = randomUUID();

    log.info({ requestId, query: request.query }, 'Starting research request');

    // Build research context
    const context: ResearchContext = {
      sessionId: request.context?.sessionId || this.contextManager.currentSessionId || randomUUID(),
      userId: request.context?.userId,
      previousQueries: request.context?.previousQueries,
      relevantEntities: request.context?.relevantEntities,
      focus: request.context?.focus,
    };

    // Route query to appropriate servers
    const targetSources = request.sources ||
      await this.queryRouter.route(request.query, context);

    log.info({ requestId, sources: targetSources }, 'Query routed');

    // Execute queries in parallel
    const queryResults = await this.executeParallelQueries(
      targetSources,
      request.query,
      request.options
    );

    // Aggregate results
    const aggregatedResult = await this.resultAggregator.aggregate(
      queryResults,
      request.query,
      context
    );

    // Save to context if enabled
    if (this.config.enableContext && request.options?.saveTosession !== false) {
      await this.contextManager.recordQuery(request.query, targetSources, aggregatedResult);
    }

    const response: ResearchResponse = {
      id: requestId,
      query: request.query,
      results: aggregatedResult,
      suggestions: this.generateSuggestions(aggregatedResult),
      relatedQueries: this.generateRelatedQueries(request.query, aggregatedResult),
      processingTime: Date.now() - startTime,
    };

    log.info({
      requestId,
      totalResults: aggregatedResult.totalResults,
      processingTime: response.processingTime,
    }, 'Research complete');

    this.emit('research:complete', response);
    return response;
  }

  private async executeParallelQueries(
    sources: DataSource[],
    query: string,
    options?: { maxResults?: number }
  ): Promise<Map<DataSource, any>> {
    const results = new Map<DataSource, any>();
    const maxParallel = this.config.parallelQueries || 5;

    // Execute in batches
    for (let i = 0; i < sources.length; i += maxParallel) {
      const batch = sources.slice(i, i + maxParallel);
      const batchResults = await Promise.all(
        batch.map(async (source) => {
          try {
            const toolName = this.getSearchToolForSource(source);
            const result = await serverManager.executeTool(source, toolName, {
              query,
              maxResults: options?.maxResults || 50,
            });
            return { source, result, error: null };
          } catch (error) {
            log.error({ source, error }, 'Query failed');
            return { source, result: null, error };
          }
        })
      );

      for (const { source, result, error } of batchResults) {
        results.set(source, error ? { error: error.message } : result);
      }
    }

    return results;
  }

  private getSearchToolForSource(source: DataSource): string {
    const toolMap: Record<DataSource, string> = {
      uspto: 'search_patents',
      lens: 'search_global_patents',
      sec: 'search_filings',
      courtlistener: 'search_dockets',
      openalex: 'search_works',
      federal_register: 'search_documents',
      congress: 'search_bills',
      microsoft_graph: 'search_all',
      context: 'search_history',
    };
    return toolMap[source] || 'search';
  }

  private generateSuggestions(result: AggregatedResult): string[] {
    const suggestions: string[] = [];

    if (result.totalResults === 0) {
      suggestions.push('Try broadening your search terms');
      suggestions.push('Check for spelling variations');
      suggestions.push('Consider searching in additional sources');
    } else if (result.totalResults > 100) {
      suggestions.push('Consider adding filters to narrow results');
      suggestions.push('Try using more specific terms');
    }

    return suggestions;
  }

  private generateRelatedQueries(query: string, _result: AggregatedResult): string[] {
    // Simple related query generation
    const words = query.split(' ').filter((w) => w.length > 3);
    const related: string[] = [];

    if (words.length > 1) {
      related.push(words.slice(0, -1).join(' '));
      related.push(words.slice(1).join(' '));
    }

    return related;
  }

  // ==========================================================================
  // DIRECT TOOL ACCESS
  // ==========================================================================

  async executeTool(
    source: DataSource,
    tool: string,
    args: Record<string, unknown>
  ): Promise<any> {
    return serverManager.executeTool(source, tool, args);
  }

  async searchPatents(query: string, options?: any): Promise<any> {
    return this.executeTool('uspto', 'search_patents', { query, ...options });
  }

  async searchGlobalPatents(query: string, options?: any): Promise<any> {
    return this.executeTool('lens', 'search_global_patents', { query, ...options });
  }

  async searchFilings(query: string, options?: any): Promise<any> {
    return this.executeTool('sec', 'search_filings', { query, ...options });
  }

  async searchCases(query: string, options?: any): Promise<any> {
    return this.executeTool('courtlistener', 'search_dockets', { query, ...options });
  }

  async searchPapers(query: string, options?: any): Promise<any> {
    return this.executeTool('openalex', 'search_works', { query, ...options });
  }

  async searchRegulations(query: string, options?: any): Promise<any> {
    return this.executeTool('federal_register', 'search_documents', { query, ...options });
  }

  async searchBills(query: string, options?: any): Promise<any> {
    return this.executeTool('congress', 'search_bills', { query, ...options });
  }

  async searchEnterprise(query: string, options?: any): Promise<any> {
    return this.executeTool('microsoft_graph', 'search_all', { query, ...options });
  }

  // ==========================================================================
  // STATUS & HEALTH
  // ==========================================================================

  getStatus(): {
    initialized: boolean;
    servers: { total: number; connected: number; error: number };
  } {
    return {
      initialized: this.initialized,
      servers: serverManager.getServerCount(),
    };
  }

  async healthCheck(): Promise<Map<DataSource, HealthStatus>> {
    return serverManager.getHealthStatuses();
  }

  getAvailableTools(): Map<DataSource, any[]> {
    return serverManager.getAllTools();
  }

  searchTools(query: string): Array<{ server: DataSource; tool: any }> {
    return serverManager.searchTools(query);
  }

  // ==========================================================================
  // SESSION MANAGEMENT
  // ==========================================================================

  async createSession(name: string, tags?: string[]): Promise<string> {
    return this.contextManager.createSession(name, tags);
  }

  async getSession(): Promise<any> {
    return this.contextManager.getSession();
  }

  async exportSession(format: 'json' | 'markdown' = 'json'): Promise<string> {
    return this.contextManager.exportSession(format);
  }

  // ==========================================================================
  // CLEANUP
  // ==========================================================================

  async shutdown(): Promise<void> {
    log.info('Shutting down Legal Research Agent...');
    await serverManager.disconnectAll();
    this.initialized = false;
    log.info('Shutdown complete');
    this.emit('shutdown');
  }
}

export default LegalResearchAgent;

/**
 * Legal Research Agent - Main Entry Point
 *
 * A comprehensive AI-powered legal research agent with 9-server MCP stack:
 * - USPTO: 60+ tools for patent prosecution, PTAB decisions, prior art, litigation
 * - Lens: 697K+ global patents (US, EP, WO, CN, JP)
 * - SEC: Real-time 10-K, 10-Q, 8-K filings, insider transactions, XBRL data
 * - CourtListener: Federal court dockets, opinions, judges
 * - OpenAlex: 250M+ academic papers for prior art research
 * - Federal Register: Executive orders, regulations, agency actions
 * - Congress: Bills, resolutions, committee information
 * - Microsoft Graph: Teams, Outlook emails, meetings, SharePoint
 * - Context: Research session management and cross-references
 */

import 'dotenv/config';
import { LegalResearchAgent } from './agent/LegalResearchAgent.js';
import { logger } from './utils/logger.js';
import { cache } from './utils/cache.js';

const log = logger.child({ module: 'main' });

export { LegalResearchAgent } from './agent/LegalResearchAgent.js';
export { QueryRouter } from './agent/QueryRouter.js';
export { ResultAggregator } from './agent/ResultAggregator.js';
export { ContextManager } from './agent/ContextManager.js';
export { serverManager } from './mcp/MCPServerManager.js';
export * from './types/index.js';

async function main() {
  log.info('Starting Legal Research Agent...');

  // Initialize cache
  await cache.initialize();

  // Create and initialize agent
  const agent = new LegalResearchAgent({
    autoConnect: true,
    parallelQueries: 5,
    enableContext: true,
  });

  // Set up event handlers
  agent.on('initialized', () => {
    log.info('Agent initialized');
  });

  agent.on('connected', ({ connected, failed }) => {
    log.info({ connected, failed }, 'Server connections complete');
  });

  agent.on('research:complete', (response) => {
    log.info({
      id: response.id,
      results: response.results.totalResults,
      time: response.processingTime,
    }, 'Research complete');
  });

  agent.on('shutdown', () => {
    log.info('Agent shutdown complete');
  });

  // Initialize
  await agent.initialize();

  // Print status
  const status = agent.getStatus();
  log.info(status, 'Agent status');

  // Get available tools
  const tools = agent.getAvailableTools();
  let totalTools = 0;
  for (const [source, sourceTools] of tools) {
    log.info({ source, count: sourceTools.length }, 'Available tools');
    totalTools += sourceTools.length;
  }
  log.info({ totalTools }, 'Total tools available');

  // Example research query
  if (process.env.RUN_EXAMPLE === 'true') {
    log.info('Running example research query...');

    const response = await agent.research({
      query: 'machine learning patent prosecution strategies',
      options: {
        maxResults: 10,
        includeRelated: true,
      },
    });

    log.info({
      id: response.id,
      totalResults: response.results.totalResults,
      suggestions: response.suggestions,
      processingTime: response.processingTime,
    }, 'Example query results');
  }

  // Handle shutdown
  process.on('SIGINT', async () => {
    log.info('Received SIGINT, shutting down...');
    await agent.shutdown();
    await cache.shutdown();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    log.info('Received SIGTERM, shutting down...');
    await agent.shutdown();
    await cache.shutdown();
    process.exit(0);
  });

  return agent;
}

// Export for programmatic use
export async function createAgent(config?: any): Promise<LegalResearchAgent> {
  const agent = new LegalResearchAgent(config);
  await agent.initialize();
  return agent;
}

// Run if executed directly
if (process.argv[1]?.endsWith('index.js') || process.argv[1]?.endsWith('index.ts')) {
  main().catch((error) => {
    log.error({ error }, 'Fatal error');
    process.exit(1);
  });
}

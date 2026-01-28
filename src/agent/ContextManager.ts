/**
 * Context Manager - Manages research sessions and context
 */

import { randomUUID } from 'crypto';
import { serverManager } from '../mcp/MCPServerManager.js';
import type { DataSource, AggregatedResult } from '../types/index.js';
import { logger } from '../utils/logger.js';

const log = logger.child({ module: 'ContextManager' });

export class ContextManager {
  private _currentSessionId: string | null = null;
  private initialized = false;

  get currentSessionId(): string | null {
    return this._currentSessionId;
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Create default session
    try {
      const sessionId = await this.createSession('Default Research Session');
      this._currentSessionId = sessionId;
      this.initialized = true;
      log.info({ sessionId }, 'Context manager initialized');
    } catch (error) {
      log.warn({ error }, 'Failed to create default session');
      this.initialized = true;
    }
  }

  async createSession(name: string, tags?: string[]): Promise<string> {
    try {
      const result = await serverManager.executeTool('context', 'create_session', {
        name,
        tags: tags || [],
      });

      const session = this.parseToolResult(result);
      this._currentSessionId = session.id;
      log.info({ sessionId: session.id, name }, 'Session created');
      return session.id;
    } catch (error) {
      log.error({ error, name }, 'Failed to create session');
      // Return a local session ID as fallback
      const fallbackId = randomUUID();
      this._currentSessionId = fallbackId;
      return fallbackId;
    }
  }

  async getSession(sessionId?: string): Promise<any> {
    try {
      const result = await serverManager.executeTool('context', 'get_session', {
        sessionId: sessionId || this._currentSessionId,
      });
      return this.parseToolResult(result);
    } catch (error) {
      log.error({ error }, 'Failed to get session');
      return null;
    }
  }

  async recordQuery(
    query: string,
    sources: DataSource[],
    result: AggregatedResult
  ): Promise<void> {
    if (!this._currentSessionId) return;

    try {
      await serverManager.executeTool('context', 'record_query', {
        query,
        sources,
        resultCount: result.totalResults,
        keyFindings: result.summary ? [result.summary] : [],
      });
      log.debug({ query, sources }, 'Query recorded');
    } catch (error) {
      log.warn({ error, query }, 'Failed to record query');
    }
  }

  async addEntity(
    type: string,
    identifier: string,
    name: string,
    source: string,
    metadata?: Record<string, any>
  ): Promise<any> {
    try {
      const result = await serverManager.executeTool('context', 'add_entity', {
        type,
        identifier,
        name,
        source,
        metadata,
      });
      return this.parseToolResult(result);
    } catch (error) {
      log.error({ error, type, identifier }, 'Failed to add entity');
      return null;
    }
  }

  async addNote(
    content: string,
    relatedEntities?: string[],
    tags?: string[]
  ): Promise<any> {
    try {
      const result = await serverManager.executeTool('context', 'add_note', {
        content,
        relatedEntities,
        tags,
      });
      return this.parseToolResult(result);
    } catch (error) {
      log.error({ error }, 'Failed to add note');
      return null;
    }
  }

  async getContext(options?: {
    includeHistory?: boolean;
    includeEntities?: boolean;
    includeNotes?: boolean;
  }): Promise<any> {
    try {
      const result = await serverManager.executeTool('context', 'get_research_context', {
        sessionId: this._currentSessionId,
        ...options,
      });
      return this.parseToolResult(result);
    } catch (error) {
      log.error({ error }, 'Failed to get context');
      return null;
    }
  }

  async exportSession(format: 'json' | 'markdown' = 'json'): Promise<string> {
    try {
      const result = await serverManager.executeTool('context', 'export_session', {
        sessionId: this._currentSessionId,
        format,
      });
      const parsed = this.parseToolResult(result);
      return typeof parsed === 'string' ? parsed : JSON.stringify(parsed, null, 2);
    } catch (error) {
      log.error({ error }, 'Failed to export session');
      return '';
    }
  }

  async createCrossReference(
    sourceA: { type: string; id: string; name: string },
    sourceB: { type: string; id: string; name: string },
    relationship: string,
    confidence?: number
  ): Promise<any> {
    try {
      const result = await serverManager.executeTool('context', 'create_cross_reference', {
        sourceA,
        sourceB,
        relationship,
        confidence: confidence || 1,
      });
      return this.parseToolResult(result);
    } catch (error) {
      log.error({ error }, 'Failed to create cross-reference');
      return null;
    }
  }

  private parseToolResult(result: any): any {
    if (!result?.result?.content?.[0]?.text) {
      return result;
    }
    try {
      return JSON.parse(result.result.content[0].text);
    } catch {
      return result.result.content[0].text;
    }
  }
}

export default ContextManager;

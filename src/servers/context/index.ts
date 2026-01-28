/**
 * Context MCP Server - Research session management, history, and cross-reference
 */

import { z } from 'zod';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { randomUUID } from 'crypto';
import { logger } from '../../utils/logger.js';

const log = logger.child({ server: 'context' });

// In-memory storage (would use ChromaDB/vector store in production)
interface ResearchSession {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  queries: QueryRecord[];
  entities: EntityRecord[];
  notes: NoteRecord[];
  tags: string[];
  summary?: string;
}

interface QueryRecord {
  id: string;
  timestamp: string;
  query: string;
  sources: string[];
  resultCount: number;
  keyFindings: string[];
}

interface EntityRecord {
  id: string;
  type: 'patent' | 'company' | 'case' | 'person' | 'paper' | 'regulation' | 'bill';
  identifier: string;
  name: string;
  source: string;
  metadata: Record<string, any>;
  relations: { targetId: string; type: string }[];
}

interface NoteRecord {
  id: string;
  timestamp: string;
  content: string;
  relatedEntities: string[];
  tags: string[];
}

interface CrossReference {
  id: string;
  sourceA: { type: string; id: string; name: string };
  sourceB: { type: string; id: string; name: string };
  relationship: string;
  confidence: number;
  discoveredAt: string;
}

// Storage
const sessions = new Map<string, ResearchSession>();
const crossReferences: CrossReference[] = [];
let currentSessionId: string | null = null;

const tools = [
  // Session Management
  {
    name: 'create_session',
    description: 'Create a new research session',
    inputSchema: z.object({
      name: z.string().describe('Session name'),
      tags: z.array(z.string()).optional().describe('Tags for categorization'),
    }),
  },
  {
    name: 'get_session',
    description: 'Get current or specific research session',
    inputSchema: z.object({
      sessionId: z.string().optional().describe('Session ID (uses current if not specified)'),
    }),
  },
  {
    name: 'list_sessions',
    description: 'List all research sessions',
    inputSchema: z.object({
      tag: z.string().optional().describe('Filter by tag'),
      limit: z.number().optional().default(20),
    }),
  },
  {
    name: 'switch_session',
    description: 'Switch to a different research session',
    inputSchema: z.object({
      sessionId: z.string().describe('Session ID to switch to'),
    }),
  },
  {
    name: 'update_session',
    description: 'Update session metadata',
    inputSchema: z.object({
      sessionId: z.string().optional(),
      name: z.string().optional(),
      tags: z.array(z.string()).optional(),
      summary: z.string().optional(),
    }),
  },
  {
    name: 'delete_session',
    description: 'Delete a research session',
    inputSchema: z.object({
      sessionId: z.string().describe('Session ID to delete'),
    }),
  },

  // Query History
  {
    name: 'record_query',
    description: 'Record a query and its results in the session',
    inputSchema: z.object({
      query: z.string().describe('The search query'),
      sources: z.array(z.string()).describe('Data sources queried'),
      resultCount: z.number().describe('Number of results'),
      keyFindings: z.array(z.string()).optional().describe('Key findings/highlights'),
    }),
  },
  {
    name: 'get_query_history',
    description: 'Get query history for current session',
    inputSchema: z.object({
      sessionId: z.string().optional(),
      limit: z.number().optional().default(50),
    }),
  },
  {
    name: 'search_history',
    description: 'Search across all query history',
    inputSchema: z.object({
      query: z.string().describe('Search term'),
      source: z.string().optional().describe('Filter by source'),
    }),
  },

  // Entity Management
  {
    name: 'add_entity',
    description: 'Add an entity (patent, case, company, etc.) to the session',
    inputSchema: z.object({
      type: z.enum(['patent', 'company', 'case', 'person', 'paper', 'regulation', 'bill']),
      identifier: z.string().describe('Unique identifier'),
      name: z.string().describe('Display name'),
      source: z.string().describe('Data source'),
      metadata: z.record(z.any()).optional(),
    }),
  },
  {
    name: 'get_entities',
    description: 'Get entities in the current session',
    inputSchema: z.object({
      sessionId: z.string().optional(),
      type: z.string().optional().describe('Filter by entity type'),
    }),
  },
  {
    name: 'find_entity',
    description: 'Find an entity by identifier or name',
    inputSchema: z.object({
      query: z.string().describe('Identifier or name'),
    }),
  },
  {
    name: 'add_entity_relation',
    description: 'Add a relationship between two entities',
    inputSchema: z.object({
      sourceEntityId: z.string().describe('Source entity ID'),
      targetEntityId: z.string().describe('Target entity ID'),
      relationship: z.string().describe('Relationship type (e.g., cites, assignee_of, related_to)'),
    }),
  },
  {
    name: 'get_entity_relations',
    description: 'Get all relationships for an entity',
    inputSchema: z.object({
      entityId: z.string().describe('Entity ID'),
    }),
  },

  // Notes
  {
    name: 'add_note',
    description: 'Add a research note',
    inputSchema: z.object({
      content: z.string().describe('Note content'),
      relatedEntities: z.array(z.string()).optional().describe('Related entity IDs'),
      tags: z.array(z.string()).optional(),
    }),
  },
  {
    name: 'get_notes',
    description: 'Get notes from current session',
    inputSchema: z.object({
      sessionId: z.string().optional(),
      tag: z.string().optional(),
      entityId: z.string().optional().describe('Filter by related entity'),
    }),
  },
  {
    name: 'search_notes',
    description: 'Search notes across all sessions',
    inputSchema: z.object({
      query: z.string().describe('Search term'),
    }),
  },

  // Cross-References
  {
    name: 'create_cross_reference',
    description: 'Create a cross-reference between items from different sources',
    inputSchema: z.object({
      sourceA: z.object({
        type: z.string(),
        id: z.string(),
        name: z.string(),
      }),
      sourceB: z.object({
        type: z.string(),
        id: z.string(),
        name: z.string(),
      }),
      relationship: z.string().describe('Type of relationship'),
      confidence: z.number().min(0).max(1).optional().default(1),
    }),
  },
  {
    name: 'get_cross_references',
    description: 'Get cross-references for an item',
    inputSchema: z.object({
      type: z.string().optional(),
      id: z.string().optional(),
    }),
  },
  {
    name: 'find_connections',
    description: 'Find connections between two items across sources',
    inputSchema: z.object({
      itemA: z.object({
        type: z.string(),
        id: z.string(),
      }),
      itemB: z.object({
        type: z.string(),
        id: z.string(),
      }),
      maxDepth: z.number().optional().default(3),
    }),
  },

  // Context & Summary
  {
    name: 'get_research_context',
    description: 'Get full research context for the current session',
    inputSchema: z.object({
      sessionId: z.string().optional(),
      includeHistory: z.boolean().optional().default(true),
      includeEntities: z.boolean().optional().default(true),
      includeNotes: z.boolean().optional().default(true),
    }),
  },
  {
    name: 'generate_summary',
    description: 'Generate a summary of the research session',
    inputSchema: z.object({
      sessionId: z.string().optional(),
    }),
  },
  {
    name: 'export_session',
    description: 'Export session data in various formats',
    inputSchema: z.object({
      sessionId: z.string().optional(),
      format: z.enum(['json', 'markdown', 'csv']).default('json'),
    }),
  },

  // Related Research
  {
    name: 'get_related_research',
    description: 'Find related research from other sessions',
    inputSchema: z.object({
      query: z.string().optional(),
      entityType: z.string().optional(),
      tags: z.array(z.string()).optional(),
    }),
  },
];

export function createContextServer(): Server {
  const server = new Server(
    {
      name: 'context-server',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: tools.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema instanceof z.ZodSchema
          ? (t.inputSchema as z.ZodType<any>)._def
          : t.inputSchema,
      })),
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    log.info({ tool: name, args }, 'Executing Context tool');

    try {
      let result: any;
      const a = args as any;

      switch (name) {
        case 'create_session': {
          const session: ResearchSession = {
            id: randomUUID(),
            name: a.name,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            queries: [],
            entities: [],
            notes: [],
            tags: a.tags || [],
          };
          sessions.set(session.id, session);
          currentSessionId = session.id;
          result = session;
          break;
        }

        case 'get_session': {
          const sessionId = a.sessionId || currentSessionId;
          result = sessionId ? sessions.get(sessionId) : null;
          if (!result) {
            result = { error: 'No session found', currentSessionId };
          }
          break;
        }

        case 'list_sessions': {
          let sessionList = Array.from(sessions.values());
          if (a.tag) {
            sessionList = sessionList.filter((s) => s.tags.includes(a.tag));
          }
          result = sessionList.slice(0, a.limit).map((s) => ({
            id: s.id,
            name: s.name,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
            queryCount: s.queries.length,
            entityCount: s.entities.length,
            tags: s.tags,
          }));
          break;
        }

        case 'switch_session': {
          if (sessions.has(a.sessionId)) {
            currentSessionId = a.sessionId;
            result = { success: true, currentSessionId };
          } else {
            result = { error: 'Session not found' };
          }
          break;
        }

        case 'update_session': {
          const sessionId = a.sessionId || currentSessionId;
          const session = sessionId ? sessions.get(sessionId) : null;
          if (session) {
            if (a.name) session.name = a.name;
            if (a.tags) session.tags = a.tags;
            if (a.summary) session.summary = a.summary;
            session.updatedAt = new Date().toISOString();
            result = session;
          } else {
            result = { error: 'Session not found' };
          }
          break;
        }

        case 'delete_session': {
          if (sessions.delete(a.sessionId)) {
            if (currentSessionId === a.sessionId) {
              currentSessionId = null;
            }
            result = { success: true };
          } else {
            result = { error: 'Session not found' };
          }
          break;
        }

        case 'record_query': {
          const session = currentSessionId ? sessions.get(currentSessionId) : null;
          if (session) {
            const queryRecord: QueryRecord = {
              id: randomUUID(),
              timestamp: new Date().toISOString(),
              query: a.query,
              sources: a.sources,
              resultCount: a.resultCount,
              keyFindings: a.keyFindings || [],
            };
            session.queries.push(queryRecord);
            session.updatedAt = new Date().toISOString();
            result = queryRecord;
          } else {
            result = { error: 'No active session' };
          }
          break;
        }

        case 'get_query_history': {
          const sessionId = a.sessionId || currentSessionId;
          const session = sessionId ? sessions.get(sessionId) : null;
          result = session?.queries.slice(-a.limit) || [];
          break;
        }

        case 'search_history': {
          const allQueries: (QueryRecord & { sessionId: string })[] = [];
          for (const [sessionId, session] of sessions) {
            for (const query of session.queries) {
              if (query.query.toLowerCase().includes(a.query.toLowerCase())) {
                if (!a.source || query.sources.includes(a.source)) {
                  allQueries.push({ ...query, sessionId });
                }
              }
            }
          }
          result = allQueries;
          break;
        }

        case 'add_entity': {
          const session = currentSessionId ? sessions.get(currentSessionId) : null;
          if (session) {
            const entity: EntityRecord = {
              id: randomUUID(),
              type: a.type,
              identifier: a.identifier,
              name: a.name,
              source: a.source,
              metadata: a.metadata || {},
              relations: [],
            };
            session.entities.push(entity);
            session.updatedAt = new Date().toISOString();
            result = entity;
          } else {
            result = { error: 'No active session' };
          }
          break;
        }

        case 'get_entities': {
          const sessionId = a.sessionId || currentSessionId;
          const session = sessionId ? sessions.get(sessionId) : null;
          let entities = session?.entities || [];
          if (a.type) {
            entities = entities.filter((e) => e.type === a.type);
          }
          result = entities;
          break;
        }

        case 'find_entity': {
          for (const session of sessions.values()) {
            const found = session.entities.find(
              (e) =>
                e.identifier.toLowerCase().includes(a.query.toLowerCase()) ||
                e.name.toLowerCase().includes(a.query.toLowerCase())
            );
            if (found) {
              result = found;
              break;
            }
          }
          result = result || { error: 'Entity not found' };
          break;
        }

        case 'add_entity_relation': {
          const session = currentSessionId ? sessions.get(currentSessionId) : null;
          if (session) {
            const sourceEntity = session.entities.find((e) => e.id === a.sourceEntityId);
            if (sourceEntity) {
              sourceEntity.relations.push({
                targetId: a.targetEntityId,
                type: a.relationship,
              });
              result = { success: true, relation: { source: a.sourceEntityId, target: a.targetEntityId, type: a.relationship } };
            } else {
              result = { error: 'Source entity not found' };
            }
          } else {
            result = { error: 'No active session' };
          }
          break;
        }

        case 'get_entity_relations': {
          const session = currentSessionId ? sessions.get(currentSessionId) : null;
          if (session) {
            const entity = session.entities.find((e) => e.id === a.entityId);
            result = entity?.relations || [];
          } else {
            result = { error: 'No active session' };
          }
          break;
        }

        case 'add_note': {
          const session = currentSessionId ? sessions.get(currentSessionId) : null;
          if (session) {
            const note: NoteRecord = {
              id: randomUUID(),
              timestamp: new Date().toISOString(),
              content: a.content,
              relatedEntities: a.relatedEntities || [],
              tags: a.tags || [],
            };
            session.notes.push(note);
            session.updatedAt = new Date().toISOString();
            result = note;
          } else {
            result = { error: 'No active session' };
          }
          break;
        }

        case 'get_notes': {
          const sessionId = a.sessionId || currentSessionId;
          const session = sessionId ? sessions.get(sessionId) : null;
          let notes = session?.notes || [];
          if (a.tag) {
            notes = notes.filter((n) => n.tags.includes(a.tag));
          }
          if (a.entityId) {
            notes = notes.filter((n) => n.relatedEntities.includes(a.entityId));
          }
          result = notes;
          break;
        }

        case 'search_notes': {
          const allNotes: (NoteRecord & { sessionId: string })[] = [];
          for (const [sessionId, session] of sessions) {
            for (const note of session.notes) {
              if (note.content.toLowerCase().includes(a.query.toLowerCase())) {
                allNotes.push({ ...note, sessionId });
              }
            }
          }
          result = allNotes;
          break;
        }

        case 'create_cross_reference': {
          const ref: CrossReference = {
            id: randomUUID(),
            sourceA: a.sourceA,
            sourceB: a.sourceB,
            relationship: a.relationship,
            confidence: a.confidence,
            discoveredAt: new Date().toISOString(),
          };
          crossReferences.push(ref);
          result = ref;
          break;
        }

        case 'get_cross_references': {
          result = crossReferences.filter((ref) => {
            if (a.type && a.id) {
              return (
                (ref.sourceA.type === a.type && ref.sourceA.id === a.id) ||
                (ref.sourceB.type === a.type && ref.sourceB.id === a.id)
              );
            }
            if (a.type) {
              return ref.sourceA.type === a.type || ref.sourceB.type === a.type;
            }
            return true;
          });
          break;
        }

        case 'find_connections': {
          // Simple path finding between two items
          const connections: CrossReference[] = [];
          for (const ref of crossReferences) {
            if (
              (ref.sourceA.type === a.itemA.type && ref.sourceA.id === a.itemA.id) ||
              (ref.sourceB.type === a.itemA.type && ref.sourceB.id === a.itemA.id) ||
              (ref.sourceA.type === a.itemB.type && ref.sourceA.id === a.itemB.id) ||
              (ref.sourceB.type === a.itemB.type && ref.sourceB.id === a.itemB.id)
            ) {
              connections.push(ref);
            }
          }
          result = connections;
          break;
        }

        case 'get_research_context': {
          const sessionId = a.sessionId || currentSessionId;
          const session = sessionId ? sessions.get(sessionId) : null;
          if (session) {
            result = {
              session: {
                id: session.id,
                name: session.name,
                createdAt: session.createdAt,
                updatedAt: session.updatedAt,
                tags: session.tags,
                summary: session.summary,
              },
              history: a.includeHistory ? session.queries : undefined,
              entities: a.includeEntities ? session.entities : undefined,
              notes: a.includeNotes ? session.notes : undefined,
            };
          } else {
            result = { error: 'No session found' };
          }
          break;
        }

        case 'generate_summary': {
          const sessionId = a.sessionId || currentSessionId;
          const session = sessionId ? sessions.get(sessionId) : null;
          if (session) {
            const summary = {
              sessionName: session.name,
              duration: `${Math.round((new Date(session.updatedAt).getTime() - new Date(session.createdAt).getTime()) / 60000)} minutes`,
              totalQueries: session.queries.length,
              uniqueSources: [...new Set(session.queries.flatMap((q) => q.sources))],
              totalEntities: session.entities.length,
              entityBreakdown: session.entities.reduce((acc, e) => {
                acc[e.type] = (acc[e.type] || 0) + 1;
                return acc;
              }, {} as Record<string, number>),
              totalNotes: session.notes.length,
              recentQueries: session.queries.slice(-5).map((q) => q.query),
              keyFindings: session.queries.flatMap((q) => q.keyFindings).slice(-10),
            };
            result = summary;
          } else {
            result = { error: 'No session found' };
          }
          break;
        }

        case 'export_session': {
          const sessionId = a.sessionId || currentSessionId;
          const session = sessionId ? sessions.get(sessionId) : null;
          if (session) {
            if (a.format === 'json') {
              result = JSON.stringify(session, null, 2);
            } else if (a.format === 'markdown') {
              result = `# ${session.name}\n\n` +
                `Created: ${session.createdAt}\n` +
                `Updated: ${session.updatedAt}\n` +
                `Tags: ${session.tags.join(', ')}\n\n` +
                `## Queries (${session.queries.length})\n\n` +
                session.queries.map((q) => `- ${q.query} [${q.sources.join(', ')}]`).join('\n') +
                `\n\n## Entities (${session.entities.length})\n\n` +
                session.entities.map((e) => `- **${e.name}** (${e.type}): ${e.identifier}`).join('\n') +
                `\n\n## Notes (${session.notes.length})\n\n` +
                session.notes.map((n) => `- ${n.content}`).join('\n');
            } else {
              result = session;
            }
          } else {
            result = { error: 'No session found' };
          }
          break;
        }

        case 'get_related_research': {
          const related: any[] = [];
          for (const session of sessions.values()) {
            if (currentSessionId && session.id === currentSessionId) continue;

            let matches = false;
            if (a.query) {
              matches = session.queries.some((q) =>
                q.query.toLowerCase().includes(a.query.toLowerCase())
              );
            }
            if (a.entityType) {
              matches = matches || session.entities.some((e) => e.type === a.entityType);
            }
            if (a.tags?.length) {
              matches = matches || a.tags.some((t: string) => session.tags.includes(t));
            }

            if (matches) {
              related.push({
                sessionId: session.id,
                sessionName: session.name,
                relevantQueries: session.queries.filter((q) =>
                  a.query ? q.query.toLowerCase().includes(a.query.toLowerCase()) : false
                ),
                relevantEntities: session.entities.filter((e) =>
                  a.entityType ? e.type === a.entityType : false
                ),
              });
            }
          }
          result = related;
          break;
        }

        default:
          result = { message: `Tool '${name}' not implemented`, args };
      }

      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    } catch (error) {
      log.error({ tool: name, error }, 'Tool execution failed');
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error', tool: name }),
        }],
        isError: true,
      };
    }
  });

  return server;
}

async function main() {
  const server = createContextServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log.info('Context MCP Server started');
}

main().catch((error) => {
  log.error({ error }, 'Failed to start Context server');
  process.exit(1);
});

export default createContextServer;

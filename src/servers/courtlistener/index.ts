/**
 * CourtListener MCP Server - Federal court dockets, opinions, and judges
 */

import { z } from 'zod';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import axios from 'axios';
import pRetry from 'p-retry';
import { logger } from '../../utils/logger.js';
import { rateLimiter } from '../../utils/rateLimiter.js';
import { cache, Cache } from '../../utils/cache.js';

const log = logger.child({ server: 'courtlistener' });

const API_BASE = 'https://www.courtlistener.com/api/rest/v3';
const API_KEY = process.env.COURTLISTENER_API_KEY;

const tools = [
  // Docket Search
  {
    name: 'search_dockets',
    description: 'Search federal court dockets by case name, party, or docket number',
    inputSchema: z.object({
      query: z.string().optional().describe('Full-text search'),
      caseName: z.string().optional().describe('Case name'),
      docketNumber: z.string().optional().describe('Docket number'),
      court: z.string().optional().describe('Court ID (e.g., cacd, nysd, scotus)'),
      party: z.string().optional().describe('Party name'),
      attorney: z.string().optional().describe('Attorney name'),
      judge: z.string().optional().describe('Judge name'),
      natureOfSuit: z.string().optional().describe('Nature of suit code'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      status: z.enum(['open', 'closed', 'all']).optional().default('all'),
      maxResults: z.number().optional().default(100),
    }),
  },
  {
    name: 'get_docket',
    description: 'Get detailed docket information by ID',
    inputSchema: z.object({
      docketId: z.string().describe('CourtListener docket ID'),
      includeEntries: z.boolean().optional().default(true),
      includeParties: z.boolean().optional().default(true),
    }),
  },
  {
    name: 'get_docket_entries',
    description: 'Get all docket entries for a case',
    inputSchema: z.object({
      docketId: z.string().describe('CourtListener docket ID'),
      entryType: z.string().optional().describe('Filter by entry type'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
    }),
  },

  // Opinion Search
  {
    name: 'search_opinions',
    description: 'Search court opinions by text, citation, or case name',
    inputSchema: z.object({
      query: z.string().optional().describe('Full-text search in opinion'),
      caseName: z.string().optional().describe('Case name'),
      citation: z.string().optional().describe('Citation (e.g., 123 F.3d 456)'),
      court: z.string().optional().describe('Court ID'),
      judge: z.string().optional().describe('Judge name'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      citedMin: z.number().optional().describe('Minimum citation count'),
      status: z.enum(['published', 'unpublished', 'all']).optional().default('all'),
      maxResults: z.number().optional().default(100),
    }),
  },
  {
    name: 'get_opinion',
    description: 'Get full opinion text and metadata',
    inputSchema: z.object({
      opinionId: z.string().describe('CourtListener opinion ID'),
      includeCitations: z.boolean().optional().default(true),
    }),
  },
  {
    name: 'get_opinion_citations',
    description: 'Get citations to and from an opinion',
    inputSchema: z.object({
      opinionId: z.string().describe('CourtListener opinion ID'),
      direction: z.enum(['citing', 'cited_by', 'both']).optional().default('both'),
    }),
  },

  // Judge Information
  {
    name: 'search_judges',
    description: 'Search for judges by name, court, or appointing president',
    inputSchema: z.object({
      name: z.string().optional().describe('Judge name'),
      court: z.string().optional().describe('Court'),
      appointedBy: z.string().optional().describe('Appointing president'),
      activeOnly: z.boolean().optional().default(true),
    }),
  },
  {
    name: 'get_judge',
    description: 'Get detailed judge information',
    inputSchema: z.object({
      judgeId: z.string().describe('CourtListener judge ID'),
    }),
  },
  {
    name: 'get_judge_opinions',
    description: 'Get opinions authored by a specific judge',
    inputSchema: z.object({
      judgeId: z.string().describe('Judge ID'),
      maxResults: z.number().optional().default(50),
    }),
  },

  // Oral Arguments
  {
    name: 'search_oral_arguments',
    description: 'Search oral argument recordings',
    inputSchema: z.object({
      query: z.string().optional().describe('Search query'),
      court: z.string().optional().describe('Court ID'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'get_oral_argument',
    description: 'Get oral argument recording and metadata',
    inputSchema: z.object({
      argumentId: z.string().describe('Oral argument ID'),
    }),
  },

  // RECAP Archive
  {
    name: 'search_recap',
    description: 'Search RECAP archive of PACER documents',
    inputSchema: z.object({
      query: z.string().optional().describe('Search query'),
      court: z.string().optional().describe('Court ID'),
      documentType: z.string().optional().describe('Document type'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().optional().default(100),
    }),
  },
  {
    name: 'get_recap_document',
    description: 'Get RECAP document content',
    inputSchema: z.object({
      documentId: z.string().describe('RECAP document ID'),
    }),
  },

  // Patent Litigation
  {
    name: 'search_patent_cases',
    description: 'Search patent infringement cases',
    inputSchema: z.object({
      patentNumber: z.string().optional().describe('Patent number'),
      party: z.string().optional().describe('Party name'),
      court: z.string().optional().describe('Court'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      status: z.enum(['pending', 'closed', 'all']).optional().default('all'),
    }),
  },

  // Court Information
  {
    name: 'get_court_info',
    description: 'Get information about a specific court',
    inputSchema: z.object({
      courtId: z.string().describe('Court ID (e.g., cacd, nysd, scotus)'),
    }),
  },
  {
    name: 'list_courts',
    description: 'List all available courts',
    inputSchema: z.object({
      type: z.enum(['federal', 'state', 'bankruptcy', 'all']).optional().default('federal'),
    }),
  },

  // Alerts & Tracking
  {
    name: 'track_case',
    description: 'Set up tracking for a case (returns case summary)',
    inputSchema: z.object({
      docketId: z.string().describe('Docket ID to track'),
    }),
  },
];

async function makeApiCall(endpoint: string, params: Record<string, any> = {}): Promise<any> {
  await rateLimiter.acquire('courtlistener');

  return pRetry(
    async () => {
      const response = await axios.get(`${API_BASE}${endpoint}`, {
        params,
        headers: {
          'Authorization': API_KEY ? `Token ${API_KEY}` : undefined,
        },
      });
      return response.data;
    },
    { retries: 3 }
  );
}

export function createCourtListenerServer(): Server {
  const server = new Server(
    {
      name: 'courtlistener-server',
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
    log.info({ tool: name, args }, 'Executing CourtListener tool');

    try {
      let result: any;
      const typedArgs = args as any;

      switch (name) {
        case 'search_dockets':
          result = await makeApiCall('/dockets/', {
            q: typedArgs.query,
            case_name: typedArgs.caseName,
            docket_number: typedArgs.docketNumber,
            court: typedArgs.court,
            party_name: typedArgs.party,
            attorney: typedArgs.attorney,
            assigned_to: typedArgs.judge,
            nature_of_suit: typedArgs.natureOfSuit,
            date_filed__gte: typedArgs.dateRange?.from,
            date_filed__lte: typedArgs.dateRange?.to,
            page_size: typedArgs.maxResults,
          });
          break;

        case 'get_docket':
          result = await makeApiCall(`/dockets/${typedArgs.docketId}/`);
          if (typedArgs.includeEntries) {
            const entries = await makeApiCall('/docket-entries/', {
              docket: typedArgs.docketId,
              page_size: 100,
            });
            result.entries = entries.results;
          }
          break;

        case 'get_docket_entries':
          result = await makeApiCall('/docket-entries/', {
            docket: typedArgs.docketId,
            date_filed__gte: typedArgs.dateRange?.from,
            date_filed__lte: typedArgs.dateRange?.to,
            page_size: 200,
          });
          break;

        case 'search_opinions':
          result = await makeApiCall('/search/', {
            q: typedArgs.query,
            type: 'o', // opinions
            case_name: typedArgs.caseName,
            citation: typedArgs.citation,
            court: typedArgs.court,
            judge: typedArgs.judge,
            filed_after: typedArgs.dateRange?.from,
            filed_before: typedArgs.dateRange?.to,
            cited_gt: typedArgs.citedMin,
            stat_Published: typedArgs.status === 'published' ? 'on' : undefined,
            stat_Unpublished: typedArgs.status === 'unpublished' ? 'on' : undefined,
            page_size: typedArgs.maxResults,
          });
          break;

        case 'get_opinion':
          result = await makeApiCall(`/opinions/${typedArgs.opinionId}/`);
          if (typedArgs.includeCitations) {
            const citations = await makeApiCall('/citations/', {
              citing_opinion: typedArgs.opinionId,
              page_size: 100,
            });
            result.citations = citations.results;
          }
          break;

        case 'get_opinion_citations':
          const citingResults = typedArgs.direction !== 'cited_by'
            ? await makeApiCall('/citations/', { citing_opinion: typedArgs.opinionId, page_size: 100 })
            : { results: [] };
          const citedByResults = typedArgs.direction !== 'citing'
            ? await makeApiCall('/citations/', { cited_opinion: typedArgs.opinionId, page_size: 100 })
            : { results: [] };
          result = {
            citing: citingResults.results,
            cited_by: citedByResults.results,
          };
          break;

        case 'search_judges':
          result = await makeApiCall('/people/', {
            name_full: typedArgs.name,
            court: typedArgs.court,
            appointer: typedArgs.appointedBy,
            is_alias_for: null,
            page_size: 50,
          });
          break;

        case 'get_judge':
          result = await makeApiCall(`/people/${typedArgs.judgeId}/`);
          break;

        case 'get_judge_opinions':
          result = await makeApiCall('/search/', {
            q: '',
            type: 'o',
            judge: typedArgs.judgeId,
            page_size: typedArgs.maxResults,
          });
          break;

        case 'search_oral_arguments':
          result = await makeApiCall('/audio/', {
            q: typedArgs.query,
            court: typedArgs.court,
            date_argued__gte: typedArgs.dateRange?.from,
            date_argued__lte: typedArgs.dateRange?.to,
            page_size: typedArgs.maxResults,
          });
          break;

        case 'get_oral_argument':
          result = await makeApiCall(`/audio/${typedArgs.argumentId}/`);
          break;

        case 'search_recap':
          result = await makeApiCall('/recap/', {
            q: typedArgs.query,
            court: typedArgs.court,
            date_filed__gte: typedArgs.dateRange?.from,
            date_filed__lte: typedArgs.dateRange?.to,
            page_size: typedArgs.maxResults,
          });
          break;

        case 'get_recap_document':
          result = await makeApiCall(`/recap/${typedArgs.documentId}/`);
          break;

        case 'search_patent_cases':
          result = await makeApiCall('/dockets/', {
            q: typedArgs.patentNumber ? `patent:${typedArgs.patentNumber}` : undefined,
            party_name: typedArgs.party,
            court: typedArgs.court,
            nature_of_suit: '830', // Patent infringement NOS code
            date_filed__gte: typedArgs.dateRange?.from,
            date_filed__lte: typedArgs.dateRange?.to,
            page_size: 100,
          });
          break;

        case 'get_court_info':
          result = await makeApiCall(`/courts/${typedArgs.courtId}/`);
          break;

        case 'list_courts':
          result = await makeApiCall('/courts/', {
            jurisdiction: typedArgs.type === 'federal' ? 'F' :
                         typedArgs.type === 'state' ? 'S' :
                         typedArgs.type === 'bankruptcy' ? 'FB' : undefined,
            page_size: 200,
          });
          break;

        case 'track_case':
          result = await makeApiCall(`/dockets/${typedArgs.docketId}/`);
          result.tracking_status = 'Case summary retrieved. Set up alerts via CourtListener website.';
          break;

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
  const server = createCourtListenerServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log.info('CourtListener MCP Server started');
}

main().catch((error) => {
  log.error({ error }, 'Failed to start CourtListener server');
  process.exit(1);
});

export default createCourtListenerServer;

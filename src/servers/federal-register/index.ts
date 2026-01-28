/**
 * Federal Register MCP Server - Executive orders, regulations, and agency actions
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

const log = logger.child({ server: 'federal-register' });

const API_BASE = 'https://www.federalregister.gov/api/v1';

const tools = [
  // Document Search
  {
    name: 'search_documents',
    description: 'Search Federal Register documents by text, agency, or type',
    inputSchema: z.object({
      query: z.string().optional().describe('Full-text search'),
      documentType: z.enum(['RULE', 'PRORULE', 'NOTICE', 'PRESDOCU', 'all']).optional().default('all'),
      agency: z.string().optional().describe('Agency name or slug'),
      cfr: z.object({
        title: z.number().optional(),
        part: z.number().optional(),
      }).optional(),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      significantOnly: z.boolean().optional().default(false),
      maxResults: z.number().optional().default(100),
    }),
  },
  {
    name: 'get_document',
    description: 'Get detailed Federal Register document',
    inputSchema: z.object({
      documentNumber: z.string().describe('Document number'),
    }),
  },
  {
    name: 'get_document_text',
    description: 'Get full text of a Federal Register document',
    inputSchema: z.object({
      documentNumber: z.string().describe('Document number'),
    }),
  },

  // Executive Orders
  {
    name: 'search_executive_orders',
    description: 'Search presidential executive orders',
    inputSchema: z.object({
      query: z.string().optional().describe('Search query'),
      president: z.string().optional().describe('President name'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'get_executive_order',
    description: 'Get specific executive order by number',
    inputSchema: z.object({
      orderNumber: z.number().describe('Executive order number'),
    }),
  },
  {
    name: 'get_recent_executive_orders',
    description: 'Get recent executive orders',
    inputSchema: z.object({
      days: z.number().optional().default(30),
      maxResults: z.number().optional().default(20),
    }),
  },

  // Rules and Regulations
  {
    name: 'search_rules',
    description: 'Search final rules (regulations)',
    inputSchema: z.object({
      query: z.string().optional().describe('Search query'),
      agency: z.string().optional().describe('Agency'),
      cfr: z.object({
        title: z.number().optional(),
        part: z.number().optional(),
      }).optional(),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().optional().default(100),
    }),
  },
  {
    name: 'search_proposed_rules',
    description: 'Search proposed rules (open for comment)',
    inputSchema: z.object({
      query: z.string().optional().describe('Search query'),
      agency: z.string().optional().describe('Agency'),
      commentsClosing: z.boolean().optional().describe('Filter to rules with closing comment period'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().optional().default(100),
    }),
  },
  {
    name: 'get_open_comment_periods',
    description: 'Get documents with open comment periods',
    inputSchema: z.object({
      agency: z.string().optional().describe('Filter by agency'),
      closingWithin: z.number().optional().describe('Days until closing'),
      maxResults: z.number().optional().default(50),
    }),
  },

  // Agency Actions
  {
    name: 'search_agency_documents',
    description: 'Search all documents from a specific agency',
    inputSchema: z.object({
      agency: z.string().describe('Agency name or slug'),
      documentType: z.enum(['RULE', 'PRORULE', 'NOTICE', 'all']).optional().default('all'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().optional().default(100),
    }),
  },
  {
    name: 'get_agency_info',
    description: 'Get information about a federal agency',
    inputSchema: z.object({
      agency: z.string().describe('Agency name or slug'),
    }),
  },
  {
    name: 'list_agencies',
    description: 'List all federal agencies',
    inputSchema: z.object({}),
  },

  // CFR References
  {
    name: 'search_by_cfr',
    description: 'Search documents affecting specific CFR sections',
    inputSchema: z.object({
      title: z.number().describe('CFR title number'),
      part: z.number().optional().describe('CFR part number'),
      section: z.string().optional().describe('CFR section'),
      maxResults: z.number().optional().default(50),
    }),
  },

  // Topics and Significant Documents
  {
    name: 'search_by_topic',
    description: 'Search documents by topic/subject',
    inputSchema: z.object({
      topic: z.string().describe('Topic name'),
      documentType: z.enum(['RULE', 'PRORULE', 'NOTICE', 'PRESDOCU', 'all']).optional().default('all'),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'get_significant_documents',
    description: 'Get economically significant documents',
    inputSchema: z.object({
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().optional().default(50),
    }),
  },

  // Tracking
  {
    name: 'track_regulation',
    description: 'Track a regulation by RIN or docket',
    inputSchema: z.object({
      rin: z.string().optional().describe('Regulation identifier number'),
      docket: z.string().optional().describe('Docket ID'),
    }),
  },
  {
    name: 'get_public_inspection',
    description: 'Get documents on public inspection (upcoming)',
    inputSchema: z.object({
      agency: z.string().optional(),
      documentType: z.string().optional(),
    }),
  },
];

async function makeApiCall(endpoint: string, params: Record<string, any> = {}): Promise<any> {
  await rateLimiter.acquire('federal_register');

  return pRetry(
    async () => {
      const response = await axios.get(`${API_BASE}${endpoint}`, { params });
      return response.data;
    },
    { retries: 3 }
  );
}

export function createFederalRegisterServer(): Server {
  const server = new Server(
    {
      name: 'federal-register-server',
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
    log.info({ tool: name, args }, 'Executing Federal Register tool');

    try {
      let result: any;
      const a = args as any;

      switch (name) {
        case 'search_documents':
          result = await makeApiCall('/documents.json', {
            conditions: {
              term: a.query,
              type: a.documentType !== 'all' ? [a.documentType] : undefined,
              agencies: a.agency ? [a.agency] : undefined,
              cfr: a.cfr ? { title: a.cfr.title, part: a.cfr.part } : undefined,
              publication_date: {
                gte: a.dateRange?.from,
                lte: a.dateRange?.to,
              },
              significant: a.significantOnly ? '1' : undefined,
            },
            per_page: a.maxResults,
            order: 'relevance',
          });
          break;

        case 'get_document':
          result = await makeApiCall(`/documents/${a.documentNumber}.json`);
          break;

        case 'get_document_text':
          result = await makeApiCall(`/documents/${a.documentNumber}.json`, {
            fields: ['body_html_url', 'raw_text_url', 'full_text_xml_url'],
          });
          break;

        case 'search_executive_orders':
          result = await makeApiCall('/documents.json', {
            conditions: {
              term: a.query,
              type: ['PRESDOCU'],
              presidential_document_type: ['executive_order'],
              president: a.president,
              publication_date: {
                gte: a.dateRange?.from,
                lte: a.dateRange?.to,
              },
            },
            per_page: a.maxResults,
            order: 'newest',
          });
          break;

        case 'get_executive_order':
          result = await makeApiCall('/documents.json', {
            conditions: {
              type: ['PRESDOCU'],
              presidential_document_type: ['executive_order'],
              executive_order_number: a.orderNumber,
            },
          });
          result = result.results?.[0] || null;
          break;

        case 'get_recent_executive_orders':
          const fromDate = new Date();
          fromDate.setDate(fromDate.getDate() - a.days);
          result = await makeApiCall('/documents.json', {
            conditions: {
              type: ['PRESDOCU'],
              presidential_document_type: ['executive_order'],
              publication_date: { gte: fromDate.toISOString().split('T')[0] },
            },
            per_page: a.maxResults,
            order: 'newest',
          });
          break;

        case 'search_rules':
          result = await makeApiCall('/documents.json', {
            conditions: {
              term: a.query,
              type: ['RULE'],
              agencies: a.agency ? [a.agency] : undefined,
              cfr: a.cfr ? { title: a.cfr.title, part: a.cfr.part } : undefined,
              publication_date: {
                gte: a.dateRange?.from,
                lte: a.dateRange?.to,
              },
            },
            per_page: a.maxResults,
          });
          break;

        case 'search_proposed_rules':
          result = await makeApiCall('/documents.json', {
            conditions: {
              term: a.query,
              type: ['PRORULE'],
              agencies: a.agency ? [a.agency] : undefined,
              comment_date: a.commentsClosing ? { lte: new Date().toISOString().split('T')[0] } : undefined,
              publication_date: {
                gte: a.dateRange?.from,
                lte: a.dateRange?.to,
              },
            },
            per_page: a.maxResults,
          });
          break;

        case 'get_open_comment_periods':
          const closeDate = new Date();
          closeDate.setDate(closeDate.getDate() + (a.closingWithin || 30));
          result = await makeApiCall('/documents.json', {
            conditions: {
              agencies: a.agency ? [a.agency] : undefined,
              comment_date: {
                gte: new Date().toISOString().split('T')[0],
                lte: closeDate.toISOString().split('T')[0],
              },
            },
            per_page: a.maxResults,
            order: 'comment_date',
          });
          break;

        case 'search_agency_documents':
          result = await makeApiCall('/documents.json', {
            conditions: {
              agencies: [a.agency],
              type: a.documentType !== 'all' ? [a.documentType] : undefined,
              publication_date: {
                gte: a.dateRange?.from,
                lte: a.dateRange?.to,
              },
            },
            per_page: a.maxResults,
            order: 'newest',
          });
          break;

        case 'get_agency_info':
          result = await makeApiCall(`/agencies/${a.agency}.json`);
          break;

        case 'list_agencies':
          result = await makeApiCall('/agencies.json');
          break;

        case 'search_by_cfr':
          result = await makeApiCall('/documents.json', {
            conditions: {
              cfr: {
                title: a.title,
                part: a.part,
                section: a.section,
              },
            },
            per_page: a.maxResults,
          });
          break;

        case 'search_by_topic':
          result = await makeApiCall('/documents.json', {
            conditions: {
              topics: [a.topic],
              type: a.documentType !== 'all' ? [a.documentType] : undefined,
            },
            per_page: a.maxResults,
          });
          break;

        case 'get_significant_documents':
          result = await makeApiCall('/documents.json', {
            conditions: {
              significant: '1',
              publication_date: {
                gte: a.dateRange?.from,
                lte: a.dateRange?.to,
              },
            },
            per_page: a.maxResults,
            order: 'newest',
          });
          break;

        case 'track_regulation':
          result = await makeApiCall('/documents.json', {
            conditions: {
              regulation_id_number: a.rin,
              docket_id: a.docket,
            },
            order: 'newest',
          });
          break;

        case 'get_public_inspection':
          result = await makeApiCall('/public-inspection-documents.json', {
            conditions: {
              agencies: a.agency ? [a.agency] : undefined,
              type: a.documentType ? [a.documentType] : undefined,
            },
          });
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
  const server = createFederalRegisterServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log.info('Federal Register MCP Server started');
}

main().catch((error) => {
  log.error({ error }, 'Failed to start Federal Register server');
  process.exit(1);
});

export default createFederalRegisterServer;

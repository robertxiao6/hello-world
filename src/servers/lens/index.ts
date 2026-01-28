/**
 * Lens MCP Server - Global patent search across 697K+ patents (US, EP, WO, CN, JP)
 */

import { z } from 'zod';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { LensClient } from './client.js';
import { logger } from '../../utils/logger.js';

const log = logger.child({ server: 'lens' });

const tools = [
  {
    name: 'search_global_patents',
    description: 'Search 697K+ global patents across US, EP, WO, CN, JP and more jurisdictions',
    inputSchema: z.object({
      query: z.string().optional().describe('Full-text search query'),
      title: z.string().optional().describe('Search in title'),
      abstract: z.string().optional().describe('Search in abstract'),
      claims: z.string().optional().describe('Search in claims'),
      applicant: z.string().optional().describe('Applicant/assignee name'),
      inventor: z.string().optional().describe('Inventor name'),
      classification: z.string().optional().describe('CPC or IPC classification code'),
      jurisdiction: z.array(z.enum(['US', 'EP', 'WO', 'CN', 'JP', 'KR', 'DE', 'GB', 'FR', 'AU', 'CA', 'IN']))
        .optional()
        .describe('Filter by jurisdiction'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      dateField: z.enum(['filing', 'publication', 'grant']).optional().default('publication'),
      maxResults: z.number().min(1).max(500).optional().default(100),
      sortBy: z.enum(['relevance', 'date_published', 'date_filed', 'citations']).optional().default('relevance'),
    }),
  },
  {
    name: 'get_global_patent',
    description: 'Get detailed information about a specific patent by Lens ID or document number',
    inputSchema: z.object({
      lensId: z.string().optional().describe('Lens unique ID'),
      jurisdiction: z.string().optional().describe('Jurisdiction code (e.g., US, EP)'),
      documentNumber: z.string().optional().describe('Document number'),
      kind: z.string().optional().describe('Kind code (e.g., A1, B2)'),
    }),
  },
  {
    name: 'get_patent_family',
    description: 'Get all patents in the same patent family (simple and extended)',
    inputSchema: z.object({
      lensId: z.string().describe('Lens ID of any family member'),
    }),
  },
  {
    name: 'search_patent_families',
    description: 'Search and group results by patent family',
    inputSchema: z.object({
      query: z.string().describe('Search query'),
      jurisdiction: z.array(z.string()).optional(),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'get_patent_citations',
    description: 'Get citation information (forward and backward citations)',
    inputSchema: z.object({
      lensId: z.string().describe('Lens ID'),
      direction: z.enum(['cited', 'citing', 'both']).optional().default('both'),
    }),
  },
  {
    name: 'get_citation_network',
    description: 'Build citation network for a patent to specified depth',
    inputSchema: z.object({
      lensId: z.string().describe('Starting patent Lens ID'),
      depth: z.number().min(1).max(3).optional().default(2),
    }),
  },
  {
    name: 'get_legal_status',
    description: 'Get current legal status of a patent (active, expired, lapsed, etc.)',
    inputSchema: z.object({
      lensId: z.string().describe('Lens ID'),
    }),
  },
  {
    name: 'get_patent_analytics',
    description: 'Get patent analytics aggregations (by year, jurisdiction, classification, applicant)',
    inputSchema: z.object({
      applicant: z.string().optional().describe('Filter by applicant'),
      classification: z.string().optional().describe('Filter by classification'),
      jurisdiction: z.array(z.string()).optional(),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
    }),
  },
  {
    name: 'search_by_applicant',
    description: 'Find all patents filed by a specific applicant/company globally',
    inputSchema: z.object({
      applicant: z.string().describe('Applicant/company name'),
      jurisdiction: z.array(z.string()).optional(),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().optional().default(100),
    }),
  },
  {
    name: 'search_by_inventor',
    description: 'Find all patents by a specific inventor globally',
    inputSchema: z.object({
      inventor: z.string().describe('Inventor name'),
      jurisdiction: z.array(z.string()).optional(),
      maxResults: z.number().optional().default(100),
    }),
  },
  {
    name: 'search_by_classification',
    description: 'Search patents by CPC or IPC classification across jurisdictions',
    inputSchema: z.object({
      classification: z.string().describe('CPC or IPC code (e.g., H04L9)'),
      jurisdiction: z.array(z.string()).optional(),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().optional().default(100),
    }),
  },
  {
    name: 'compare_jurisdictions',
    description: 'Compare patent filings across different jurisdictions for a technology area',
    inputSchema: z.object({
      query: z.string().describe('Technology/search query'),
      jurisdictions: z.array(z.string()).describe('Jurisdictions to compare'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
    }),
  },
  {
    name: 'export_results',
    description: 'Export search results in different formats (JSON, CSV, BibTeX)',
    inputSchema: z.object({
      query: z.string().describe('Search query'),
      format: z.enum(['json', 'csv', 'bibtex']).default('json'),
      maxResults: z.number().optional().default(100),
    }),
  },
  {
    name: 'find_equivalent_patents',
    description: 'Find equivalent patents in other jurisdictions',
    inputSchema: z.object({
      lensId: z.string().describe('Lens ID'),
      targetJurisdictions: z.array(z.string()).optional().describe('Target jurisdictions to search'),
    }),
  },
  {
    name: 'track_patent_family',
    description: 'Get timeline of patent family prosecution across jurisdictions',
    inputSchema: z.object({
      lensId: z.string().describe('Lens ID of any family member'),
    }),
  },
];

export function createLensServer(): Server {
  const server = new Server(
    {
      name: 'lens-server',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  const client = new LensClient();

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
    log.info({ tool: name, args }, 'Executing Lens tool');

    try {
      let result: any;

      switch (name) {
        case 'search_global_patents':
          result = await client.searchPatents(args as any);
          break;

        case 'get_global_patent':
          if ((args as any).lensId) {
            result = await client.getPatent((args as any).lensId);
          } else if ((args as any).jurisdiction && (args as any).documentNumber) {
            result = await client.getPatentByNumber(
              (args as any).jurisdiction,
              (args as any).documentNumber,
              (args as any).kind
            );
          } else {
            throw new Error('Either lensId or jurisdiction+documentNumber required');
          }
          break;

        case 'get_patent_family':
          result = await client.getPatentFamily((args as any).lensId);
          break;

        case 'search_patent_families':
          result = await client.searchPatentFamilies(args as any);
          break;

        case 'get_patent_citations':
          result = await client.getCitations(
            (args as any).lensId,
            (args as any).direction
          );
          break;

        case 'get_citation_network':
          const network = await client.getCitationNetwork(
            (args as any).lensId,
            (args as any).depth
          );
          result = Array.from(network.entries()).map(([id, data]) => ({
            lensId: id,
            level: data.level,
            title: data.patent.title,
            jurisdiction: data.patent.jurisdiction,
          }));
          break;

        case 'get_legal_status':
          result = await client.getLegalStatus((args as any).lensId);
          break;

        case 'get_patent_analytics':
          result = await client.getPatentAnalytics(args as any);
          break;

        case 'search_by_applicant':
          result = await client.searchPatents({
            applicant: (args as any).applicant,
            jurisdiction: (args as any).jurisdiction,
            dateRange: (args as any).dateRange,
            maxResults: (args as any).maxResults,
          });
          break;

        case 'search_by_inventor':
          result = await client.searchPatents({
            inventor: (args as any).inventor,
            jurisdiction: (args as any).jurisdiction,
            maxResults: (args as any).maxResults,
          });
          break;

        case 'search_by_classification':
          result = await client.searchPatents({
            classification: (args as any).classification,
            jurisdiction: (args as any).jurisdiction,
            dateRange: (args as any).dateRange,
            maxResults: (args as any).maxResults,
          });
          break;

        case 'compare_jurisdictions':
          const comparisons: any[] = [];
          for (const jurisdiction of (args as any).jurisdictions) {
            const searchResult = await client.searchPatents({
              query: (args as any).query,
              jurisdiction: [jurisdiction],
              dateRange: (args as any).dateRange,
              maxResults: 10,
            });
            comparisons.push({
              jurisdiction,
              total: searchResult.total,
              sample: searchResult.results.slice(0, 5),
            });
          }
          result = comparisons;
          break;

        case 'export_results':
          result = await client.exportResults(
            { query: (args as any).query, maxResults: (args as any).maxResults },
            (args as any).format
          );
          break;

        case 'find_equivalent_patents':
          const family = await client.getPatentFamily((args as any).lensId);
          if (family) {
            const targetJurisdictions = (args as any).targetJurisdictions || ['US', 'EP', 'WO', 'CN', 'JP'];
            const equivalents = await client.searchPatents({
              query: `family_id:${family.familyId}`,
              jurisdiction: targetJurisdictions,
              maxResults: 50,
            });
            result = equivalents.results;
          } else {
            result = [];
          }
          break;

        case 'track_patent_family':
          const familyData = await client.getPatentFamily((args as any).lensId);
          if (familyData) {
            const members = await client.searchPatents({
              query: `family_id:${familyData.familyId}`,
              maxResults: 100,
              sortBy: 'date_filed',
            });
            result = members.results.map((p) => ({
              lensId: p.lensId,
              jurisdiction: p.jurisdiction,
              documentNumber: p.documentNumber,
              kind: p.kind,
              filingDate: p.filingDate,
              publicationDate: p.publicationDate,
              grantDate: p.grantDate,
              status: p.legalStatus,
            }));
          } else {
            result = [];
          }
          break;

        default:
          result = {
            message: `Tool '${name}' not yet implemented`,
            args,
          };
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    } catch (error) {
      log.error({ tool: name, error }, 'Tool execution failed');
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: error instanceof Error ? error.message : 'Unknown error',
              tool: name,
            }),
          },
        ],
        isError: true,
      };
    }
  });

  return server;
}

async function main() {
  const server = createLensServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log.info('Lens MCP Server started');
}

main().catch((error) => {
  log.error({ error }, 'Failed to start Lens server');
  process.exit(1);
});

export default createLensServer;

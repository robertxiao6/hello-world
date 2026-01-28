/**
 * SEC MCP Server - Real-time SEC filings (10-K, 10-Q, 8-K, insider transactions, XBRL)
 */

import { z } from 'zod';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { SECClient } from './client.js';
import { logger } from '../../utils/logger.js';

const log = logger.child({ server: 'sec' });

const tools = [
  // Company Search
  {
    name: 'search_company',
    description: 'Search for companies by name or ticker symbol',
    inputSchema: z.object({
      query: z.string().describe('Company name or ticker'),
    }),
  },
  {
    name: 'get_company_info',
    description: 'Get detailed company information by CIK or ticker',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
    }),
  },

  // Filing Search
  {
    name: 'search_filings',
    description: 'Search SEC filings by company, form type, and date range',
    inputSchema: z.object({
      cik: z.string().optional().describe('Company CIK'),
      ticker: z.string().optional().describe('Stock ticker'),
      companyName: z.string().optional().describe('Company name'),
      formTypes: z.array(z.string()).optional().describe('Form types (10-K, 10-Q, 8-K, etc.)'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().optional().default(100),
    }),
  },
  {
    name: 'get_filing',
    description: 'Get specific filing by accession number',
    inputSchema: z.object({
      accessionNumber: z.string().describe('SEC accession number (e.g., 0000000000-00-000000)'),
    }),
  },
  {
    name: 'full_text_search',
    description: 'Search SEC filings by full-text content',
    inputSchema: z.object({
      query: z.string().describe('Search query'),
      formTypes: z.array(z.string()).optional().describe('Filter by form types'),
      maxResults: z.number().optional().default(50),
    }),
  },

  // Specific Form Types
  {
    name: 'get_10k',
    description: 'Get latest 10-K annual report for a company',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
      year: z.number().optional().describe('Specific fiscal year'),
    }),
  },
  {
    name: 'get_10q',
    description: 'Get 10-Q quarterly reports for a company',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
      quarter: z.string().optional().describe('Specific quarter (e.g., 2024-Q1)'),
    }),
  },
  {
    name: 'get_8k',
    description: 'Get recent 8-K current reports (material events) for a company',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
      maxResults: z.number().optional().default(20),
    }),
  },
  {
    name: 'get_proxy_statements',
    description: 'Get proxy statements (DEF 14A) for a company',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
      maxResults: z.number().optional().default(5),
    }),
  },
  {
    name: 'get_registration_statements',
    description: 'Get registration statements (S-1, S-3, etc.) for a company',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
      formTypes: z.array(z.string()).optional().default(['S-1', 'S-3', 'S-4']),
    }),
  },

  // Insider Transactions
  {
    name: 'get_insider_transactions',
    description: 'Get insider transactions (Form 3, 4, 5) for a company',
    inputSchema: z.object({
      cik: z.string().optional().describe('Company CIK'),
      ticker: z.string().optional().describe('Stock ticker'),
      ownerName: z.string().optional().describe('Insider name'),
      transactionType: z.enum(['buy', 'sell', 'all']).optional().default('all'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().optional().default(100),
    }),
  },
  {
    name: 'get_beneficial_ownership',
    description: 'Get beneficial ownership filings (SC 13D/G) for a company',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
    }),
  },
  {
    name: 'get_institutional_holdings',
    description: 'Get institutional holdings (13F-HR) for a company or fund',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
    }),
  },

  // XBRL Data
  {
    name: 'get_company_facts',
    description: 'Get all XBRL facts for a company (comprehensive financial data)',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
    }),
  },
  {
    name: 'extract_xbrl',
    description: 'Extract specific XBRL concepts from company filings',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
      concepts: z.array(z.string()).describe('XBRL concepts to extract (e.g., Revenues, NetIncomeLoss)'),
    }),
  },
  {
    name: 'get_financial_metrics',
    description: 'Get key financial metrics (revenue, income, assets, etc.) for a company',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
    }),
  },
  {
    name: 'compare_financials',
    description: 'Compare financial metrics between multiple companies',
    inputSchema: z.object({
      companies: z.array(z.object({
        cik: z.string().optional(),
        ticker: z.string().optional(),
      })).describe('List of companies to compare'),
      metrics: z.array(z.string()).optional().describe('Specific metrics to compare'),
    }),
  },

  // Analysis
  {
    name: 'get_filing_history',
    description: 'Get complete filing history for a company',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
      startYear: z.number().optional(),
      endYear: z.number().optional(),
    }),
  },
  {
    name: 'track_company_events',
    description: 'Track material events from 8-K filings',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
      eventTypes: z.array(z.string()).optional().describe('8-K item numbers (e.g., 1.01, 2.01, 5.02)'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
    }),
  },
  {
    name: 'get_risk_factors',
    description: 'Extract risk factors from 10-K filings',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
    }),
  },
  {
    name: 'get_management_discussion',
    description: 'Extract MD&A (Management Discussion & Analysis) from filings',
    inputSchema: z.object({
      cik: z.string().optional().describe('CIK number'),
      ticker: z.string().optional().describe('Stock ticker'),
      formType: z.enum(['10-K', '10-Q']).optional().default('10-K'),
    }),
  },
];

export function createSECServer(): Server {
  const server = new Server(
    {
      name: 'sec-server',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  const client = new SECClient();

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
    log.info({ tool: name, args }, 'Executing SEC tool');

    try {
      let result: any;

      switch (name) {
        case 'search_company':
          result = await client.searchCompany((args as any).query);
          break;

        case 'get_company_info':
          const identifier = (args as any).cik || (args as any).ticker;
          result = (args as any).cik
            ? await client.getCompanyByCIK((args as any).cik)
            : await client.getCompanyByTicker((args as any).ticker);
          break;

        case 'search_filings':
          result = await client.searchFilings(args as any);
          break;

        case 'get_filing':
          result = await client.getFiling((args as any).accessionNumber);
          break;

        case 'full_text_search':
          result = await client.fullTextSearch(
            (args as any).query,
            (args as any).formTypes,
            (args as any).maxResults
          );
          break;

        case 'get_10k':
          const id10k = (args as any).cik || (args as any).ticker;
          result = await client.get10K(id10k, (args as any).year);
          break;

        case 'get_10q':
          const id10q = (args as any).cik || (args as any).ticker;
          result = await client.get10Q(id10q, (args as any).quarter);
          break;

        case 'get_8k':
          const id8k = (args as any).cik || (args as any).ticker;
          result = await client.get8K(id8k, (args as any).maxResults);
          break;

        case 'get_proxy_statements':
          result = await client.searchFilings({
            cik: (args as any).cik,
            ticker: (args as any).ticker,
            formTypes: ['DEF 14A', 'DEFA14A'],
            maxResults: (args as any).maxResults || 5,
          });
          break;

        case 'get_registration_statements':
          result = await client.searchFilings({
            cik: (args as any).cik,
            ticker: (args as any).ticker,
            formTypes: (args as any).formTypes,
          });
          break;

        case 'get_insider_transactions':
          result = await client.getInsiderTransactions(args as any);
          break;

        case 'get_beneficial_ownership':
          result = await client.searchFilings({
            cik: (args as any).cik,
            ticker: (args as any).ticker,
            formTypes: ['SC 13D', 'SC 13G', 'SC 13D/A', 'SC 13G/A'],
            maxResults: 50,
          });
          break;

        case 'get_institutional_holdings':
          result = await client.searchFilings({
            cik: (args as any).cik,
            ticker: (args as any).ticker,
            formTypes: ['13F-HR', '13F-HR/A'],
            maxResults: 20,
          });
          break;

        case 'get_company_facts':
          const factId = (args as any).cik || (args as any).ticker;
          result = await client.getCompanyFacts(factId);
          break;

        case 'extract_xbrl':
          const xbrlId = (args as any).cik || (args as any).ticker;
          result = await client.extractXBRL(xbrlId, (args as any).concepts);
          break;

        case 'get_financial_metrics':
          const metricsId = (args as any).cik || (args as any).ticker;
          result = await client.getFinancialMetrics(metricsId);
          break;

        case 'compare_financials':
          const comparisons = await Promise.all(
            (args as any).companies.map(async (c: any) => {
              const id = c.cik || c.ticker;
              const metrics = await client.getFinancialMetrics(id);
              return { identifier: id, metrics };
            })
          );
          result = comparisons;
          break;

        case 'get_filing_history':
          result = await client.searchFilings({
            cik: (args as any).cik,
            ticker: (args as any).ticker,
            maxResults: 1000,
          });
          if ((args as any).startYear || (args as any).endYear) {
            result = result.filter((f: any) => {
              const year = parseInt(f.filingDate?.split('-')[0]);
              if ((args as any).startYear && year < (args as any).startYear) return false;
              if ((args as any).endYear && year > (args as any).endYear) return false;
              return true;
            });
          }
          break;

        case 'track_company_events':
          const events8k = await client.get8K(
            (args as any).cik || (args as any).ticker,
            100
          );
          result = events8k.filter((f) => {
            if (!(args as any).eventTypes) return true;
            return f.items?.some((item) =>
              (args as any).eventTypes.includes(item)
            );
          });
          break;

        default:
          result = {
            message: `Tool '${name}' called`,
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
  const server = createSECServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log.info('SEC MCP Server started');
}

main().catch((error) => {
  log.error({ error }, 'Failed to start SEC server');
  process.exit(1);
});

export default createSECServer;

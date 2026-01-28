/**
 * Congress.gov MCP Server - Bills, resolutions, and committee information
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

const log = logger.child({ server: 'congress' });

const API_BASE = 'https://api.congress.gov/v3';
const API_KEY = process.env.CONGRESS_API_KEY;

const tools = [
  // Bill Search
  {
    name: 'search_bills',
    description: 'Search congressional bills by keyword, sponsor, or subject',
    inputSchema: z.object({
      query: z.string().optional().describe('Full-text search'),
      congress: z.number().optional().describe('Congress number (e.g., 118)'),
      billType: z.enum(['HR', 'S', 'HJRES', 'SJRES', 'HCONRES', 'SCONRES', 'HRES', 'SRES', 'all']).optional().default('all'),
      sponsor: z.string().optional().describe('Sponsor name or bioguide ID'),
      subject: z.string().optional().describe('Subject/policy area'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'get_bill',
    description: 'Get detailed bill information',
    inputSchema: z.object({
      congress: z.number().describe('Congress number'),
      billType: z.string().describe('Bill type (hr, s, hjres, etc.)'),
      billNumber: z.number().describe('Bill number'),
    }),
  },
  {
    name: 'get_bill_text',
    description: 'Get bill text versions',
    inputSchema: z.object({
      congress: z.number().describe('Congress number'),
      billType: z.string().describe('Bill type'),
      billNumber: z.number().describe('Bill number'),
    }),
  },
  {
    name: 'get_bill_actions',
    description: 'Get bill action history',
    inputSchema: z.object({
      congress: z.number().describe('Congress number'),
      billType: z.string().describe('Bill type'),
      billNumber: z.number().describe('Bill number'),
    }),
  },
  {
    name: 'get_bill_cosponsors',
    description: 'Get bill cosponsors',
    inputSchema: z.object({
      congress: z.number().describe('Congress number'),
      billType: z.string().describe('Bill type'),
      billNumber: z.number().describe('Bill number'),
    }),
  },
  {
    name: 'get_bill_summaries',
    description: 'Get bill summaries from CRS',
    inputSchema: z.object({
      congress: z.number().describe('Congress number'),
      billType: z.string().describe('Bill type'),
      billNumber: z.number().describe('Bill number'),
    }),
  },
  {
    name: 'get_related_bills',
    description: 'Get related bills',
    inputSchema: z.object({
      congress: z.number().describe('Congress number'),
      billType: z.string().describe('Bill type'),
      billNumber: z.number().describe('Bill number'),
    }),
  },

  // Amendment Search
  {
    name: 'search_amendments',
    description: 'Search bill amendments',
    inputSchema: z.object({
      congress: z.number().optional().describe('Congress number'),
      chamber: z.enum(['house', 'senate', 'all']).optional().default('all'),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'get_amendment',
    description: 'Get amendment details',
    inputSchema: z.object({
      congress: z.number().describe('Congress number'),
      amendmentType: z.string().describe('Amendment type (hamdt, samdt)'),
      amendmentNumber: z.number().describe('Amendment number'),
    }),
  },

  // Member Information
  {
    name: 'search_members',
    description: 'Search congressional members',
    inputSchema: z.object({
      name: z.string().optional().describe('Member name'),
      state: z.string().optional().describe('State code'),
      party: z.string().optional().describe('Party'),
      chamber: z.enum(['house', 'senate', 'all']).optional().default('all'),
      currentOnly: z.boolean().optional().default(true),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'get_member',
    description: 'Get member details by bioguide ID',
    inputSchema: z.object({
      bioguideId: z.string().describe('Bioguide ID'),
    }),
  },
  {
    name: 'get_member_sponsored_bills',
    description: 'Get bills sponsored by a member',
    inputSchema: z.object({
      bioguideId: z.string().describe('Bioguide ID'),
      congress: z.number().optional(),
      maxResults: z.number().optional().default(50),
    }),
  },

  // Committee Information
  {
    name: 'search_committees',
    description: 'Search congressional committees',
    inputSchema: z.object({
      name: z.string().optional().describe('Committee name'),
      chamber: z.enum(['house', 'senate', 'joint', 'all']).optional().default('all'),
    }),
  },
  {
    name: 'get_committee',
    description: 'Get committee details',
    inputSchema: z.object({
      chamber: z.string().describe('Chamber (house, senate, joint)'),
      committeeCode: z.string().describe('Committee code'),
    }),
  },
  {
    name: 'get_committee_reports',
    description: 'Get committee reports',
    inputSchema: z.object({
      congress: z.number().optional(),
      chamber: z.enum(['house', 'senate', 'all']).optional().default('all'),
      maxResults: z.number().optional().default(50),
    }),
  },

  // Hearing Information
  {
    name: 'search_hearings',
    description: 'Search congressional hearings',
    inputSchema: z.object({
      query: z.string().optional().describe('Search query'),
      congress: z.number().optional(),
      chamber: z.enum(['house', 'senate', 'all']).optional().default('all'),
      maxResults: z.number().optional().default(50),
    }),
  },

  // Voting Records
  {
    name: 'get_roll_call_votes',
    description: 'Get roll call votes',
    inputSchema: z.object({
      congress: z.number().describe('Congress number'),
      chamber: z.enum(['house', 'senate']).describe('Chamber'),
      session: z.number().optional().describe('Session number'),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'get_member_votes',
    description: 'Get voting record for a member',
    inputSchema: z.object({
      bioguideId: z.string().describe('Bioguide ID'),
      congress: z.number().optional(),
    }),
  },

  // Subject/Policy Area
  {
    name: 'get_subjects',
    description: 'Get legislative subjects/policy areas',
    inputSchema: z.object({
      query: z.string().optional().describe('Search subjects'),
    }),
  },
  {
    name: 'get_bills_by_subject',
    description: 'Get bills by subject/policy area',
    inputSchema: z.object({
      subject: z.string().describe('Subject name'),
      congress: z.number().optional(),
      maxResults: z.number().optional().default(50),
    }),
  },

  // Laws
  {
    name: 'search_laws',
    description: 'Search enacted laws',
    inputSchema: z.object({
      congress: z.number().optional().describe('Congress number'),
      lawType: z.enum(['public', 'private', 'all']).optional().default('public'),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'get_law',
    description: 'Get law details',
    inputSchema: z.object({
      congress: z.number().describe('Congress number'),
      lawType: z.enum(['public', 'private']).describe('Law type'),
      lawNumber: z.number().describe('Law number'),
    }),
  },

  // Tracking
  {
    name: 'track_legislation',
    description: 'Track a bill or resolution',
    inputSchema: z.object({
      congress: z.number().describe('Congress number'),
      billType: z.string().describe('Bill type'),
      billNumber: z.number().describe('Bill number'),
    }),
  },
];

async function makeApiCall(endpoint: string, params: Record<string, any> = {}): Promise<any> {
  await rateLimiter.acquire('congress');

  return pRetry(
    async () => {
      const response = await axios.get(`${API_BASE}${endpoint}`, {
        params: {
          ...params,
          api_key: API_KEY,
          format: 'json',
        },
      });
      return response.data;
    },
    { retries: 3 }
  );
}

export function createCongressServer(): Server {
  const server = new Server(
    {
      name: 'congress-server',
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
    log.info({ tool: name, args }, 'Executing Congress tool');

    try {
      let result: any;
      const a = args as any;

      switch (name) {
        case 'search_bills':
          result = await makeApiCall('/bill', {
            q: a.query,
            congress: a.congress,
            type: a.billType !== 'all' ? a.billType?.toLowerCase() : undefined,
            limit: a.maxResults,
          });
          break;

        case 'get_bill':
          result = await makeApiCall(`/bill/${a.congress}/${a.billType.toLowerCase()}/${a.billNumber}`);
          break;

        case 'get_bill_text':
          result = await makeApiCall(`/bill/${a.congress}/${a.billType.toLowerCase()}/${a.billNumber}/text`);
          break;

        case 'get_bill_actions':
          result = await makeApiCall(`/bill/${a.congress}/${a.billType.toLowerCase()}/${a.billNumber}/actions`);
          break;

        case 'get_bill_cosponsors':
          result = await makeApiCall(`/bill/${a.congress}/${a.billType.toLowerCase()}/${a.billNumber}/cosponsors`);
          break;

        case 'get_bill_summaries':
          result = await makeApiCall(`/bill/${a.congress}/${a.billType.toLowerCase()}/${a.billNumber}/summaries`);
          break;

        case 'get_related_bills':
          result = await makeApiCall(`/bill/${a.congress}/${a.billType.toLowerCase()}/${a.billNumber}/relatedbills`);
          break;

        case 'search_amendments':
          result = await makeApiCall('/amendment', {
            congress: a.congress,
            chamber: a.chamber !== 'all' ? a.chamber : undefined,
            limit: a.maxResults,
          });
          break;

        case 'get_amendment':
          result = await makeApiCall(`/amendment/${a.congress}/${a.amendmentType.toLowerCase()}/${a.amendmentNumber}`);
          break;

        case 'search_members':
          result = await makeApiCall('/member', {
            currentMember: a.currentOnly,
            limit: a.maxResults,
          });
          // Filter by name, state, party if provided
          if (result.members && (a.name || a.state || a.party || a.chamber)) {
            result.members = result.members.filter((m: any) => {
              if (a.name && !m.name?.toLowerCase().includes(a.name.toLowerCase())) return false;
              if (a.state && m.state !== a.state) return false;
              if (a.party && m.partyName !== a.party) return false;
              if (a.chamber !== 'all') {
                const inChamber = a.chamber === 'house' ? m.terms?.some((t: any) => t.chamber === 'House') :
                                 m.terms?.some((t: any) => t.chamber === 'Senate');
                if (!inChamber) return false;
              }
              return true;
            });
          }
          break;

        case 'get_member':
          result = await makeApiCall(`/member/${a.bioguideId}`);
          break;

        case 'get_member_sponsored_bills':
          result = await makeApiCall(`/member/${a.bioguideId}/sponsored-legislation`, {
            congress: a.congress,
            limit: a.maxResults,
          });
          break;

        case 'search_committees':
          result = await makeApiCall('/committee', {
            chamber: a.chamber !== 'all' ? a.chamber : undefined,
          });
          if (result.committees && a.name) {
            result.committees = result.committees.filter((c: any) =>
              c.name?.toLowerCase().includes(a.name.toLowerCase())
            );
          }
          break;

        case 'get_committee':
          result = await makeApiCall(`/committee/${a.chamber}/${a.committeeCode}`);
          break;

        case 'get_committee_reports':
          result = await makeApiCall('/committee-report', {
            congress: a.congress,
            chamber: a.chamber !== 'all' ? a.chamber : undefined,
            limit: a.maxResults,
          });
          break;

        case 'search_hearings':
          result = await makeApiCall('/hearing', {
            congress: a.congress,
            chamber: a.chamber !== 'all' ? a.chamber : undefined,
            limit: a.maxResults,
          });
          break;

        case 'get_roll_call_votes':
          result = await makeApiCall(`/vote/${a.congress}/${a.chamber}`, {
            limit: a.maxResults,
          });
          break;

        case 'get_member_votes':
          // This would require a different approach - fetch votes and filter
          result = { message: 'Use roll call votes and filter by member', bioguideId: a.bioguideId };
          break;

        case 'get_subjects':
          result = await makeApiCall('/subject');
          if (result.subjects && a.query) {
            result.subjects = result.subjects.filter((s: any) =>
              s.name?.toLowerCase().includes(a.query.toLowerCase())
            );
          }
          break;

        case 'get_bills_by_subject':
          result = await makeApiCall('/bill', {
            subject: a.subject,
            congress: a.congress,
            limit: a.maxResults,
          });
          break;

        case 'search_laws':
          result = await makeApiCall('/law', {
            congress: a.congress,
            type: a.lawType !== 'all' ? a.lawType : undefined,
            limit: a.maxResults,
          });
          break;

        case 'get_law':
          result = await makeApiCall(`/law/${a.congress}/${a.lawType}/${a.lawNumber}`);
          break;

        case 'track_legislation':
          result = await makeApiCall(`/bill/${a.congress}/${a.billType.toLowerCase()}/${a.billNumber}`);
          result.tracking_info = {
            url: `https://www.congress.gov/bill/${a.congress}th-congress/${a.billType.toLowerCase()}-bill/${a.billNumber}`,
            status: result.bill?.latestAction?.text,
          };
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
  const server = createCongressServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log.info('Congress MCP Server started');
}

main().catch((error) => {
  log.error({ error }, 'Failed to start Congress server');
  process.exit(1);
});

export default createCongressServer;

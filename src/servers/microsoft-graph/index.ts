/**
 * Microsoft Graph MCP Server - Internal docs, Teams, Outlook emails and meetings
 */

import { z } from 'zod';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import axios from 'axios';
import { ConfidentialClientApplication } from '@azure/msal-node';
import pRetry from 'p-retry';
import { logger } from '../../utils/logger.js';
import { rateLimiter } from '../../utils/rateLimiter.js';
import { cache, Cache } from '../../utils/cache.js';

const log = logger.child({ server: 'microsoft-graph' });

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

// MSAL configuration
const msalConfig = {
  auth: {
    clientId: process.env.AZURE_CLIENT_ID || '',
    clientSecret: process.env.AZURE_CLIENT_SECRET || '',
    authority: `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID || ''}`,
  },
};

const tools = [
  // Email Search
  {
    name: 'search_emails',
    description: 'Search Outlook emails by keyword, sender, recipient, or date',
    inputSchema: z.object({
      query: z.string().describe('Search query'),
      from: z.string().optional().describe('From email address'),
      to: z.string().optional().describe('To email address'),
      subject: z.string().optional().describe('Subject contains'),
      hasAttachment: z.boolean().optional(),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      folder: z.string().optional().describe('Mail folder'),
      importance: z.enum(['low', 'normal', 'high', 'all']).optional().default('all'),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'get_email',
    description: 'Get email details including body',
    inputSchema: z.object({
      messageId: z.string().describe('Email message ID'),
    }),
  },
  {
    name: 'get_email_attachments',
    description: 'Get email attachments',
    inputSchema: z.object({
      messageId: z.string().describe('Email message ID'),
    }),
  },
  {
    name: 'get_email_thread',
    description: 'Get email conversation thread',
    inputSchema: z.object({
      conversationId: z.string().describe('Conversation ID'),
    }),
  },

  // Calendar/Meetings
  {
    name: 'search_calendar',
    description: 'Search calendar events and meetings',
    inputSchema: z.object({
      query: z.string().optional().describe('Search query'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      organizer: z.string().optional().describe('Organizer email'),
      attendee: z.string().optional().describe('Attendee email'),
      isOnlineMeeting: z.boolean().optional(),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'get_event',
    description: 'Get event/meeting details',
    inputSchema: z.object({
      eventId: z.string().describe('Event ID'),
    }),
  },
  {
    name: 'get_upcoming_meetings',
    description: 'Get upcoming meetings',
    inputSchema: z.object({
      days: z.number().optional().default(7),
      maxResults: z.number().optional().default(20),
    }),
  },

  // Teams
  {
    name: 'search_teams_messages',
    description: 'Search Teams chat and channel messages',
    inputSchema: z.object({
      query: z.string().describe('Search query'),
      team: z.string().optional().describe('Team name'),
      channel: z.string().optional().describe('Channel name'),
      from: z.string().optional().describe('From user'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'get_teams_message',
    description: 'Get Teams message details',
    inputSchema: z.object({
      teamId: z.string().describe('Team ID'),
      channelId: z.string().describe('Channel ID'),
      messageId: z.string().describe('Message ID'),
    }),
  },
  {
    name: 'list_teams',
    description: 'List joined Teams',
    inputSchema: z.object({}),
  },
  {
    name: 'get_team_channels',
    description: 'Get channels in a Team',
    inputSchema: z.object({
      teamId: z.string().describe('Team ID'),
    }),
  },
  {
    name: 'get_channel_messages',
    description: 'Get recent messages from a Teams channel',
    inputSchema: z.object({
      teamId: z.string().describe('Team ID'),
      channelId: z.string().describe('Channel ID'),
      maxResults: z.number().optional().default(50),
    }),
  },

  // OneDrive/SharePoint Files
  {
    name: 'search_files',
    description: 'Search OneDrive and SharePoint files',
    inputSchema: z.object({
      query: z.string().describe('Search query'),
      fileType: z.string().optional().describe('File extension (e.g., docx, pdf)'),
      site: z.string().optional().describe('SharePoint site name'),
      folder: z.string().optional().describe('Folder path'),
      modifiedBy: z.string().optional().describe('Modified by user'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'get_file',
    description: 'Get file metadata and download URL',
    inputSchema: z.object({
      driveId: z.string().optional().describe('Drive ID'),
      itemId: z.string().describe('Item ID'),
    }),
  },
  {
    name: 'get_file_content',
    description: 'Get file content (text files only)',
    inputSchema: z.object({
      driveId: z.string().optional().describe('Drive ID'),
      itemId: z.string().describe('Item ID'),
    }),
  },
  {
    name: 'list_recent_files',
    description: 'List recently accessed files',
    inputSchema: z.object({
      maxResults: z.number().optional().default(25),
    }),
  },

  // SharePoint
  {
    name: 'search_sharepoint',
    description: 'Search SharePoint sites, lists, and documents',
    inputSchema: z.object({
      query: z.string().describe('Search query'),
      site: z.string().optional().describe('Site name'),
      contentType: z.enum(['site', 'list', 'listItem', 'driveItem', 'all']).optional().default('all'),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'list_sharepoint_sites',
    description: 'List accessible SharePoint sites',
    inputSchema: z.object({
      query: z.string().optional().describe('Site name filter'),
    }),
  },
  {
    name: 'get_sharepoint_site',
    description: 'Get SharePoint site details',
    inputSchema: z.object({
      siteId: z.string().describe('Site ID'),
    }),
  },
  {
    name: 'get_site_lists',
    description: 'Get lists in a SharePoint site',
    inputSchema: z.object({
      siteId: z.string().describe('Site ID'),
    }),
  },

  // People/Users
  {
    name: 'search_people',
    description: 'Search people in organization',
    inputSchema: z.object({
      query: z.string().describe('Name or email'),
      maxResults: z.number().optional().default(25),
    }),
  },
  {
    name: 'get_user',
    description: 'Get user profile',
    inputSchema: z.object({
      userId: z.string().optional().describe('User ID or UPN'),
    }),
  },

  // Unified Search
  {
    name: 'search_all',
    description: 'Search across emails, files, Teams, and calendar simultaneously',
    inputSchema: z.object({
      query: z.string().describe('Search query'),
      sources: z.array(z.enum(['email', 'files', 'teams', 'calendar', 'sharepoint']))
        .optional()
        .default(['email', 'files', 'teams', 'calendar']),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResultsPerSource: z.number().optional().default(10),
    }),
  },
];

class GraphClient {
  private msalClient: ConfidentialClientApplication | null = null;
  private accessToken: string | null = null;
  private tokenExpiry: Date | null = null;

  async getAccessToken(): Promise<string> {
    if (this.accessToken && this.tokenExpiry && new Date() < this.tokenExpiry) {
      return this.accessToken;
    }

    if (!msalConfig.auth.clientId || !msalConfig.auth.clientSecret) {
      throw new Error('Azure AD credentials not configured');
    }

    if (!this.msalClient) {
      this.msalClient = new ConfidentialClientApplication(msalConfig);
    }

    const result = await this.msalClient.acquireTokenByClientCredential({
      scopes: ['https://graph.microsoft.com/.default'],
    });

    if (!result?.accessToken) {
      throw new Error('Failed to acquire access token');
    }

    this.accessToken = result.accessToken;
    this.tokenExpiry = result.expiresOn || new Date(Date.now() + 3600000);
    return this.accessToken;
  }

  async makeRequest(endpoint: string, params: Record<string, any> = {}): Promise<any> {
    await rateLimiter.acquire('microsoft_graph');
    const token = await this.getAccessToken();

    return pRetry(
      async () => {
        const response = await axios.get(`${GRAPH_BASE}${endpoint}`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          params,
        });
        return response.data;
      },
      { retries: 3 }
    );
  }

  async search(entityTypes: string[], query: string, size = 25): Promise<any> {
    await rateLimiter.acquire('microsoft_graph');
    const token = await this.getAccessToken();

    const response = await axios.post(`${GRAPH_BASE}/search/query`, {
      requests: [{
        entityTypes,
        query: { queryString: query },
        size,
      }],
    }, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });

    return response.data;
  }
}

export function createMicrosoftGraphServer(): Server {
  const server = new Server(
    {
      name: 'microsoft-graph-server',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  const client = new GraphClient();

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
    log.info({ tool: name, args }, 'Executing Microsoft Graph tool');

    try {
      let result: any;
      const a = args as any;

      switch (name) {
        case 'search_emails': {
          let filter = `contains(subject,'${a.query}') or contains(body/content,'${a.query}')`;
          if (a.from) filter += ` and from/emailAddress/address eq '${a.from}'`;
          if (a.hasAttachment) filter += ' and hasAttachments eq true';
          if (a.importance !== 'all') filter += ` and importance eq '${a.importance}'`;

          result = await client.makeRequest('/me/messages', {
            $search: `"${a.query}"`,
            $top: a.maxResults,
            $select: 'id,subject,from,toRecipients,receivedDateTime,bodyPreview,hasAttachments,importance',
            $orderby: 'receivedDateTime desc',
          });
          break;
        }

        case 'get_email':
          result = await client.makeRequest(`/me/messages/${a.messageId}`, {
            $select: 'id,subject,from,toRecipients,ccRecipients,receivedDateTime,body,hasAttachments,importance,conversationId',
          });
          break;

        case 'get_email_attachments':
          result = await client.makeRequest(`/me/messages/${a.messageId}/attachments`);
          break;

        case 'get_email_thread':
          result = await client.makeRequest('/me/messages', {
            $filter: `conversationId eq '${a.conversationId}'`,
            $orderby: 'receivedDateTime asc',
          });
          break;

        case 'search_calendar': {
          const now = new Date();
          const startDate = a.dateRange?.from || now.toISOString();
          const endDate = a.dateRange?.to || new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();

          result = await client.makeRequest('/me/calendarView', {
            startDateTime: startDate,
            endDateTime: endDate,
            $top: a.maxResults,
            $select: 'id,subject,start,end,organizer,attendees,isOnlineMeeting,onlineMeetingUrl,bodyPreview',
            $filter: a.query ? `contains(subject,'${a.query}')` : undefined,
          });
          break;
        }

        case 'get_event':
          result = await client.makeRequest(`/me/events/${a.eventId}`);
          break;

        case 'get_upcoming_meetings': {
          const now = new Date();
          const endDate = new Date(now.getTime() + a.days * 24 * 60 * 60 * 1000);
          result = await client.makeRequest('/me/calendarView', {
            startDateTime: now.toISOString(),
            endDateTime: endDate.toISOString(),
            $top: a.maxResults,
            $orderby: 'start/dateTime',
          });
          break;
        }

        case 'search_teams_messages':
          result = await client.search(['chatMessage'], a.query, a.maxResults);
          break;

        case 'get_teams_message':
          result = await client.makeRequest(`/teams/${a.teamId}/channels/${a.channelId}/messages/${a.messageId}`);
          break;

        case 'list_teams':
          result = await client.makeRequest('/me/joinedTeams');
          break;

        case 'get_team_channels':
          result = await client.makeRequest(`/teams/${a.teamId}/channels`);
          break;

        case 'get_channel_messages':
          result = await client.makeRequest(`/teams/${a.teamId}/channels/${a.channelId}/messages`, {
            $top: a.maxResults,
          });
          break;

        case 'search_files':
          result = await client.search(['driveItem'], a.query, a.maxResults);
          break;

        case 'get_file':
          if (a.driveId) {
            result = await client.makeRequest(`/drives/${a.driveId}/items/${a.itemId}`);
          } else {
            result = await client.makeRequest(`/me/drive/items/${a.itemId}`);
          }
          break;

        case 'get_file_content':
          // Note: This returns download URL, actual content download needs handling
          if (a.driveId) {
            result = await client.makeRequest(`/drives/${a.driveId}/items/${a.itemId}/content`);
          } else {
            result = await client.makeRequest(`/me/drive/items/${a.itemId}/content`);
          }
          break;

        case 'list_recent_files':
          result = await client.makeRequest('/me/drive/recent', {
            $top: a.maxResults,
          });
          break;

        case 'search_sharepoint':
          const entityTypes = a.contentType === 'all'
            ? ['site', 'list', 'listItem', 'driveItem']
            : [a.contentType];
          result = await client.search(entityTypes, a.query, a.maxResults);
          break;

        case 'list_sharepoint_sites':
          result = await client.makeRequest('/sites', {
            $search: a.query,
          });
          break;

        case 'get_sharepoint_site':
          result = await client.makeRequest(`/sites/${a.siteId}`);
          break;

        case 'get_site_lists':
          result = await client.makeRequest(`/sites/${a.siteId}/lists`);
          break;

        case 'search_people':
          result = await client.makeRequest('/me/people', {
            $search: `"${a.query}"`,
            $top: a.maxResults,
          });
          break;

        case 'get_user':
          result = await client.makeRequest(a.userId ? `/users/${a.userId}` : '/me');
          break;

        case 'search_all': {
          const sourceMap: Record<string, string[]> = {
            email: ['message'],
            files: ['driveItem'],
            teams: ['chatMessage'],
            calendar: ['event'],
            sharepoint: ['site', 'list', 'listItem'],
          };

          const entityTypes = a.sources.flatMap((s: string) => sourceMap[s] || []);
          result = await client.search(entityTypes, a.query, a.maxResultsPerSource * a.sources.length);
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
  const server = createMicrosoftGraphServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log.info('Microsoft Graph MCP Server started');
}

main().catch((error) => {
  log.error({ error }, 'Failed to start Microsoft Graph server');
  process.exit(1);
});

export default createMicrosoftGraphServer;

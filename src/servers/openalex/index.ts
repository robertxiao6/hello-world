/**
 * OpenAlex MCP Server - 250M+ academic papers for prior art research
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

const log = logger.child({ server: 'openalex' });

const API_BASE = 'https://api.openalex.org';
const EMAIL = process.env.OPENALEX_EMAIL || 'contact@example.com';

const tools = [
  // Work (Paper) Search
  {
    name: 'search_works',
    description: 'Search 250M+ academic papers by title, abstract, author, concept, or DOI',
    inputSchema: z.object({
      query: z.string().optional().describe('Full-text search query'),
      title: z.string().optional().describe('Title search'),
      abstract: z.string().optional().describe('Abstract search'),
      author: z.string().optional().describe('Author name'),
      authorId: z.string().optional().describe('OpenAlex author ID'),
      institution: z.string().optional().describe('Institution name'),
      concept: z.string().optional().describe('Concept/topic'),
      doi: z.string().optional().describe('DOI'),
      publishedYear: z.number().optional().describe('Publication year'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      openAccessOnly: z.boolean().optional().default(false),
      citedByMin: z.number().optional().describe('Minimum citations'),
      type: z.enum(['article', 'book', 'book-chapter', 'dissertation', 'all']).optional().default('all'),
      maxResults: z.number().optional().default(50),
      sortBy: z.enum(['relevance', 'cited_by_count', 'publication_date']).optional().default('relevance'),
    }),
  },
  {
    name: 'get_work',
    description: 'Get detailed information about a specific work/paper',
    inputSchema: z.object({
      workId: z.string().optional().describe('OpenAlex work ID'),
      doi: z.string().optional().describe('DOI'),
    }),
  },
  {
    name: 'get_work_citations',
    description: 'Get papers that cite or are cited by a work',
    inputSchema: z.object({
      workId: z.string().describe('OpenAlex work ID'),
      direction: z.enum(['citing', 'cited_by', 'both']).optional().default('both'),
      maxResults: z.number().optional().default(100),
    }),
  },
  {
    name: 'get_related_works',
    description: 'Get semantically related papers',
    inputSchema: z.object({
      workId: z.string().describe('OpenAlex work ID'),
      maxResults: z.number().optional().default(20),
    }),
  },

  // Author Search
  {
    name: 'search_authors',
    description: 'Search for academic authors',
    inputSchema: z.object({
      query: z.string().describe('Author name'),
      institution: z.string().optional().describe('Institution'),
      concept: z.string().optional().describe('Research area'),
      maxResults: z.number().optional().default(25),
    }),
  },
  {
    name: 'get_author',
    description: 'Get detailed author information',
    inputSchema: z.object({
      authorId: z.string().optional().describe('OpenAlex author ID'),
      orcid: z.string().optional().describe('ORCID'),
    }),
  },
  {
    name: 'get_author_works',
    description: 'Get all works by an author',
    inputSchema: z.object({
      authorId: z.string().describe('OpenAlex author ID'),
      maxResults: z.number().optional().default(100),
      sortBy: z.enum(['publication_date', 'cited_by_count']).optional().default('publication_date'),
    }),
  },

  // Institution Search
  {
    name: 'search_institutions',
    description: 'Search for academic institutions',
    inputSchema: z.object({
      query: z.string().describe('Institution name'),
      country: z.string().optional().describe('Country code'),
      type: z.string().optional().describe('Institution type'),
      maxResults: z.number().optional().default(25),
    }),
  },
  {
    name: 'get_institution',
    description: 'Get detailed institution information',
    inputSchema: z.object({
      institutionId: z.string().optional().describe('OpenAlex institution ID'),
      ror: z.string().optional().describe('ROR ID'),
    }),
  },

  // Concept Search
  {
    name: 'search_concepts',
    description: 'Search for research concepts/topics',
    inputSchema: z.object({
      query: z.string().describe('Concept name'),
      level: z.number().optional().describe('Concept hierarchy level (0-5)'),
      maxResults: z.number().optional().default(25),
    }),
  },
  {
    name: 'get_concept',
    description: 'Get detailed concept information',
    inputSchema: z.object({
      conceptId: z.string().describe('OpenAlex concept ID'),
    }),
  },
  {
    name: 'get_concept_works',
    description: 'Get works tagged with a concept',
    inputSchema: z.object({
      conceptId: z.string().describe('OpenAlex concept ID'),
      maxResults: z.number().optional().default(100),
    }),
  },

  // Source (Journal) Search
  {
    name: 'search_sources',
    description: 'Search for journals, conferences, repositories',
    inputSchema: z.object({
      query: z.string().describe('Source name'),
      type: z.enum(['journal', 'conference', 'repository', 'all']).optional().default('all'),
      maxResults: z.number().optional().default(25),
    }),
  },
  {
    name: 'get_source',
    description: 'Get detailed source/journal information',
    inputSchema: z.object({
      sourceId: z.string().optional().describe('OpenAlex source ID'),
      issn: z.string().optional().describe('ISSN'),
    }),
  },

  // Funder Search
  {
    name: 'search_funders',
    description: 'Search for research funders',
    inputSchema: z.object({
      query: z.string().describe('Funder name'),
      country: z.string().optional().describe('Country'),
      maxResults: z.number().optional().default(25),
    }),
  },
  {
    name: 'get_funder',
    description: 'Get detailed funder information',
    inputSchema: z.object({
      funderId: z.string().describe('OpenAlex funder ID'),
    }),
  },

  // Prior Art Research
  {
    name: 'search_prior_art',
    description: 'Search academic literature for potential prior art',
    inputSchema: z.object({
      claimText: z.string().describe('Invention claim or description'),
      dateLimit: z.string().optional().describe('Prior art must be before this date'),
      concepts: z.array(z.string()).optional().describe('Relevant concepts'),
      maxResults: z.number().optional().default(50),
    }),
  },
  {
    name: 'find_seminal_papers',
    description: 'Find highly-cited seminal papers in a field',
    inputSchema: z.object({
      concept: z.string().describe('Research concept'),
      citedByMin: z.number().optional().default(100),
      maxResults: z.number().optional().default(20),
    }),
  },

  // Analytics
  {
    name: 'get_citation_trends',
    description: 'Get citation trends for works, authors, or concepts',
    inputSchema: z.object({
      entityType: z.enum(['work', 'author', 'concept', 'institution']),
      entityId: z.string().describe('Entity ID'),
      years: z.number().optional().default(10),
    }),
  },
  {
    name: 'compare_authors',
    description: 'Compare citation metrics between authors',
    inputSchema: z.object({
      authorIds: z.array(z.string()).describe('List of author IDs'),
    }),
  },
];

async function makeApiCall(endpoint: string, params: Record<string, any> = {}): Promise<any> {
  await rateLimiter.acquire('openalex');

  return pRetry(
    async () => {
      const response = await axios.get(`${API_BASE}${endpoint}`, {
        params: {
          ...params,
          mailto: EMAIL,
        },
      });
      return response.data;
    },
    { retries: 3 }
  );
}

export function createOpenAlexServer(): Server {
  const server = new Server(
    {
      name: 'openalex-server',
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
    log.info({ tool: name, args }, 'Executing OpenAlex tool');

    try {
      let result: any;
      const a = args as any;

      switch (name) {
        case 'search_works': {
          const filters: string[] = [];
          if (a.author) filters.push(`author.display_name.search:${a.author}`);
          if (a.authorId) filters.push(`author.id:${a.authorId}`);
          if (a.institution) filters.push(`institutions.display_name.search:${a.institution}`);
          if (a.concept) filters.push(`concepts.display_name.search:${a.concept}`);
          if (a.doi) filters.push(`doi:${a.doi}`);
          if (a.publishedYear) filters.push(`publication_year:${a.publishedYear}`);
          if (a.dateRange?.from) filters.push(`from_publication_date:${a.dateRange.from}`);
          if (a.dateRange?.to) filters.push(`to_publication_date:${a.dateRange.to}`);
          if (a.openAccessOnly) filters.push(`is_oa:true`);
          if (a.citedByMin) filters.push(`cited_by_count:>${a.citedByMin}`);
          if (a.type !== 'all') filters.push(`type:${a.type}`);

          result = await makeApiCall('/works', {
            search: a.query || a.title || a.abstract,
            filter: filters.length > 0 ? filters.join(',') : undefined,
            sort: a.sortBy === 'relevance' ? 'relevance_score:desc' :
                  a.sortBy === 'cited_by_count' ? 'cited_by_count:desc' : 'publication_date:desc',
            per_page: a.maxResults,
          });
          break;
        }

        case 'get_work':
          if (a.doi) {
            result = await makeApiCall(`/works/https://doi.org/${a.doi.replace(/^https?:\/\/doi\.org\//i, '')}`);
          } else {
            result = await makeApiCall(`/works/${a.workId}`);
          }
          break;

        case 'get_work_citations':
          const citing = a.direction !== 'cited_by'
            ? await makeApiCall('/works', { filter: `cites:${a.workId}`, per_page: a.maxResults })
            : { results: [] };
          const citedBy = a.direction !== 'citing'
            ? await makeApiCall('/works', { filter: `cited_by:${a.workId}`, per_page: a.maxResults })
            : { results: [] };
          result = { citing: citing.results, cited_by: citedBy.results };
          break;

        case 'get_related_works':
          result = await makeApiCall(`/works/${a.workId}/related_works`, { per_page: a.maxResults });
          break;

        case 'search_authors':
          result = await makeApiCall('/authors', {
            search: a.query,
            filter: a.institution ? `last_known_institution.display_name.search:${a.institution}` : undefined,
            per_page: a.maxResults,
          });
          break;

        case 'get_author':
          if (a.orcid) {
            result = await makeApiCall(`/authors/https://orcid.org/${a.orcid}`);
          } else {
            result = await makeApiCall(`/authors/${a.authorId}`);
          }
          break;

        case 'get_author_works':
          result = await makeApiCall('/works', {
            filter: `author.id:${a.authorId}`,
            sort: a.sortBy === 'cited_by_count' ? 'cited_by_count:desc' : 'publication_date:desc',
            per_page: a.maxResults,
          });
          break;

        case 'search_institutions':
          result = await makeApiCall('/institutions', {
            search: a.query,
            filter: a.country ? `country_code:${a.country}` : undefined,
            per_page: a.maxResults,
          });
          break;

        case 'get_institution':
          if (a.ror) {
            result = await makeApiCall(`/institutions/https://ror.org/${a.ror}`);
          } else {
            result = await makeApiCall(`/institutions/${a.institutionId}`);
          }
          break;

        case 'search_concepts':
          result = await makeApiCall('/concepts', {
            search: a.query,
            filter: a.level !== undefined ? `level:${a.level}` : undefined,
            per_page: a.maxResults,
          });
          break;

        case 'get_concept':
          result = await makeApiCall(`/concepts/${a.conceptId}`);
          break;

        case 'get_concept_works':
          result = await makeApiCall('/works', {
            filter: `concepts.id:${a.conceptId}`,
            sort: 'cited_by_count:desc',
            per_page: a.maxResults,
          });
          break;

        case 'search_sources':
          result = await makeApiCall('/sources', {
            search: a.query,
            filter: a.type !== 'all' ? `type:${a.type}` : undefined,
            per_page: a.maxResults,
          });
          break;

        case 'get_source':
          if (a.issn) {
            result = await makeApiCall(`/sources/issn:${a.issn}`);
          } else {
            result = await makeApiCall(`/sources/${a.sourceId}`);
          }
          break;

        case 'search_funders':
          result = await makeApiCall('/funders', {
            search: a.query,
            filter: a.country ? `country_code:${a.country}` : undefined,
            per_page: a.maxResults,
          });
          break;

        case 'get_funder':
          result = await makeApiCall(`/funders/${a.funderId}`);
          break;

        case 'search_prior_art':
          const filters: string[] = [];
          if (a.dateLimit) filters.push(`to_publication_date:${a.dateLimit}`);
          if (a.concepts) filters.push(`concepts.display_name.search:${a.concepts.join('|')}`);
          result = await makeApiCall('/works', {
            search: a.claimText,
            filter: filters.length > 0 ? filters.join(',') : undefined,
            sort: 'relevance_score:desc',
            per_page: a.maxResults,
          });
          break;

        case 'find_seminal_papers':
          result = await makeApiCall('/works', {
            filter: `concepts.display_name.search:${a.concept},cited_by_count:>${a.citedByMin}`,
            sort: 'cited_by_count:desc',
            per_page: a.maxResults,
          });
          break;

        case 'get_citation_trends':
          result = await makeApiCall(`/${a.entityType}s/${a.entityId}`, {
            select: 'id,display_name,counts_by_year',
          });
          break;

        case 'compare_authors':
          const authors = await Promise.all(
            a.authorIds.map((id: string) => makeApiCall(`/authors/${id}`))
          );
          result = authors.map((author: any) => ({
            id: author.id,
            name: author.display_name,
            works_count: author.works_count,
            cited_by_count: author.cited_by_count,
            h_index: author.summary_stats?.h_index,
            i10_index: author.summary_stats?.i10_index,
          }));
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
  const server = createOpenAlexServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log.info('OpenAlex MCP Server started');
}

main().catch((error) => {
  log.error({ error }, 'Failed to start OpenAlex server');
  process.exit(1);
});

export default createOpenAlexServer;

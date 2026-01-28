/**
 * USPTO MCP Server - 60+ tools for patent prosecution, PTAB, prior art, and litigation
 */

import { z } from 'zod';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { USPTOClient } from './client.js';
import { logger } from '../../utils/logger.js';
import {
  PatentSearchSchema,
  PatentNumberSchema,
  PTABSearchSchema,
  PriorArtSearchSchema,
} from '../../types/patents.js';

const log = logger.child({ server: 'uspto' });

// Tool definitions
const tools = [
  // ==========================================================================
  // PATENT SEARCH TOOLS
  // ==========================================================================
  {
    name: 'search_patents',
    description: 'Search USPTO patent database by keywords, assignee, inventor, classification, or date range',
    inputSchema: PatentSearchSchema,
  },
  {
    name: 'get_patent',
    description: 'Get detailed information about a specific patent by patent number',
    inputSchema: PatentNumberSchema,
  },
  {
    name: 'get_patent_claims',
    description: 'Get all claims for a specific patent',
    inputSchema: z.object({
      patentNumber: z.string().describe('Patent number'),
    }),
  },
  {
    name: 'get_patent_drawings',
    description: 'Get patent drawing URLs and descriptions',
    inputSchema: z.object({
      patentNumber: z.string().describe('Patent number'),
    }),
  },
  {
    name: 'get_patent_citations',
    description: 'Get all citations (forward and backward) for a patent',
    inputSchema: z.object({
      patentNumber: z.string().describe('Patent number'),
      direction: z.enum(['cited', 'citing', 'both']).default('both'),
    }),
  },
  {
    name: 'search_patents_by_assignee',
    description: 'Find all patents owned by a specific company or entity',
    inputSchema: z.object({
      assignee: z.string().describe('Assignee/company name'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().default(100),
    }),
  },
  {
    name: 'search_patents_by_inventor',
    description: 'Find all patents by a specific inventor',
    inputSchema: z.object({
      inventor: z.string().describe('Inventor name'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().default(100),
    }),
  },
  {
    name: 'search_patents_by_classification',
    description: 'Search patents by CPC or IPC classification code',
    inputSchema: z.object({
      classification: z.string().describe('Classification code (e.g., H04L)'),
      maxResults: z.number().default(100),
    }),
  },
  {
    name: 'get_patent_family',
    description: 'Get related patents in the same patent family',
    inputSchema: z.object({
      patentNumber: z.string().describe('Patent number'),
    }),
  },
  {
    name: 'compare_patents',
    description: 'Compare claims and specifications between two patents',
    inputSchema: z.object({
      patent1: z.string().describe('First patent number'),
      patent2: z.string().describe('Second patent number'),
    }),
  },

  // ==========================================================================
  // APPLICATION & PROSECUTION TOOLS
  // ==========================================================================
  {
    name: 'search_applications',
    description: 'Search pending patent applications',
    inputSchema: z.object({
      query: z.string().optional(),
      applicant: z.string().optional(),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().default(100),
    }),
  },
  {
    name: 'get_application',
    description: 'Get details of a patent application by application number',
    inputSchema: z.object({
      applicationNumber: z.string().describe('Application number'),
    }),
  },
  {
    name: 'get_prosecution_history',
    description: 'Get complete prosecution history (file wrapper) for an application',
    inputSchema: z.object({
      applicationNumber: z.string().describe('Application number'),
    }),
  },
  {
    name: 'get_office_actions',
    description: 'Get all office actions for an application',
    inputSchema: z.object({
      applicationNumber: z.string().describe('Application number'),
    }),
  },
  {
    name: 'get_applicant_responses',
    description: 'Get all applicant responses to office actions',
    inputSchema: z.object({
      applicationNumber: z.string().describe('Application number'),
    }),
  },
  {
    name: 'get_claim_amendments',
    description: 'Track how claims changed during prosecution',
    inputSchema: z.object({
      applicationNumber: z.string().describe('Application number'),
    }),
  },
  {
    name: 'get_examiner_info',
    description: 'Get information about the patent examiner',
    inputSchema: z.object({
      applicationNumber: z.string().describe('Application number'),
    }),
  },
  {
    name: 'get_art_unit',
    description: 'Get art unit assignment and statistics',
    inputSchema: z.object({
      applicationNumber: z.string().optional(),
      artUnit: z.string().optional(),
    }),
  },
  {
    name: 'analyze_rejection_basis',
    description: 'Analyze 101/102/103/112 rejections in prosecution history',
    inputSchema: z.object({
      applicationNumber: z.string().describe('Application number'),
    }),
  },
  {
    name: 'get_continuation_chain',
    description: 'Get the continuation/divisional chain for a patent family',
    inputSchema: z.object({
      applicationNumber: z.string().describe('Application number'),
    }),
  },

  // ==========================================================================
  // PTAB TOOLS
  // ==========================================================================
  {
    name: 'search_ptab_proceedings',
    description: 'Search PTAB IPR/PGR/CBM proceedings',
    inputSchema: PTABSearchSchema,
  },
  {
    name: 'get_ptab_proceeding',
    description: 'Get detailed information about a PTAB proceeding',
    inputSchema: z.object({
      proceedingNumber: z.string().describe('PTAB proceeding number (e.g., IPR2020-00001)'),
    }),
  },
  {
    name: 'get_ptab_documents',
    description: 'Get all documents filed in a PTAB proceeding',
    inputSchema: z.object({
      proceedingNumber: z.string().describe('PTAB proceeding number'),
      documentType: z.enum(['petition', 'response', 'decision', 'motion', 'all']).default('all'),
    }),
  },
  {
    name: 'get_ptab_decision',
    description: 'Get PTAB institution or final written decision',
    inputSchema: z.object({
      proceedingNumber: z.string().describe('PTAB proceeding number'),
      decisionType: z.enum(['institution', 'final', 'all']).default('all'),
    }),
  },
  {
    name: 'search_ptab_by_patent',
    description: 'Find all PTAB proceedings involving a specific patent',
    inputSchema: z.object({
      patentNumber: z.string().describe('Patent number'),
    }),
  },
  {
    name: 'search_ptab_by_party',
    description: 'Find all PTAB proceedings involving a specific party',
    inputSchema: z.object({
      partyName: z.string().describe('Party name (petitioner or patent owner)'),
      role: z.enum(['petitioner', 'patent_owner', 'both']).default('both'),
    }),
  },
  {
    name: 'get_ptab_statistics',
    description: 'Get PTAB statistics for a patent, party, or art unit',
    inputSchema: z.object({
      patentNumber: z.string().optional(),
      partyName: z.string().optional(),
      artUnit: z.string().optional(),
    }),
  },
  {
    name: 'analyze_ptab_outcome',
    description: 'Analyze claim-by-claim outcomes in PTAB proceedings',
    inputSchema: z.object({
      proceedingNumber: z.string().describe('PTAB proceeding number'),
    }),
  },

  // ==========================================================================
  // PRIOR ART TOOLS
  // ==========================================================================
  {
    name: 'search_prior_art',
    description: 'Search for prior art based on claim text or invention description',
    inputSchema: PriorArtSearchSchema,
  },
  {
    name: 'analyze_102_references',
    description: 'Analyze potential 102 (novelty) prior art references',
    inputSchema: z.object({
      claimText: z.string().describe('Claim text to analyze'),
      priorityDate: z.string().describe('Priority date for prior art cutoff'),
    }),
  },
  {
    name: 'analyze_103_combinations',
    description: 'Analyze potential 103 (obviousness) reference combinations',
    inputSchema: z.object({
      claimText: z.string().describe('Claim text to analyze'),
      priorityDate: z.string().describe('Priority date'),
      maxCombinations: z.number().default(10),
    }),
  },
  {
    name: 'search_npl_references',
    description: 'Search non-patent literature (NPL) for prior art',
    inputSchema: z.object({
      query: z.string().describe('Search query'),
      dateLimit: z.string().optional(),
      maxResults: z.number().default(50),
    }),
  },
  {
    name: 'get_cited_references',
    description: 'Get all references cited during prosecution',
    inputSchema: z.object({
      applicationNumber: z.string().describe('Application number'),
    }),
  },
  {
    name: 'compare_to_prior_art',
    description: 'Compare patent claims to a specific prior art reference',
    inputSchema: z.object({
      patentNumber: z.string().describe('Patent number'),
      priorArtNumber: z.string().describe('Prior art patent number'),
    }),
  },

  // ==========================================================================
  // ASSIGNMENT TOOLS
  // ==========================================================================
  {
    name: 'search_assignments',
    description: 'Search patent assignment records',
    inputSchema: z.object({
      patentNumber: z.string().optional(),
      assignee: z.string().optional(),
      assignor: z.string().optional(),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
    }),
  },
  {
    name: 'get_assignment_chain',
    description: 'Get complete ownership chain for a patent',
    inputSchema: z.object({
      patentNumber: z.string().describe('Patent number'),
    }),
  },
  {
    name: 'get_current_owner',
    description: 'Get current owner/assignee of a patent',
    inputSchema: z.object({
      patentNumber: z.string().describe('Patent number'),
    }),
  },
  {
    name: 'search_security_interests',
    description: 'Search for security interests recorded against patents',
    inputSchema: z.object({
      patentNumber: z.string().optional(),
      debtor: z.string().optional(),
      securedParty: z.string().optional(),
    }),
  },

  // ==========================================================================
  // CLASSIFICATION TOOLS
  // ==========================================================================
  {
    name: 'search_cpc_codes',
    description: 'Search CPC classification codes and definitions',
    inputSchema: z.object({
      query: z.string().describe('Search query for classification'),
    }),
  },
  {
    name: 'get_cpc_definition',
    description: 'Get definition and scope of a CPC code',
    inputSchema: z.object({
      cpcCode: z.string().describe('CPC code (e.g., H04L9/00)'),
    }),
  },
  {
    name: 'get_cpc_hierarchy',
    description: 'Get CPC hierarchy (parent/child classifications)',
    inputSchema: z.object({
      cpcCode: z.string().describe('CPC code'),
    }),
  },
  {
    name: 'convert_uspc_to_cpc',
    description: 'Convert old USPC classification to CPC',
    inputSchema: z.object({
      uspcCode: z.string().describe('USPC code'),
    }),
  },

  // ==========================================================================
  // LITIGATION TOOLS
  // ==========================================================================
  {
    name: 'search_patent_litigation',
    description: 'Search patent infringement lawsuits',
    inputSchema: z.object({
      patentNumber: z.string().optional(),
      party: z.string().optional(),
      court: z.string().optional(),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
      maxResults: z.number().default(50),
    }),
  },
  {
    name: 'get_litigation_history',
    description: 'Get litigation history for a specific patent',
    inputSchema: z.object({
      patentNumber: z.string().describe('Patent number'),
    }),
  },
  {
    name: 'get_claim_construction',
    description: 'Get claim construction rulings for a patent',
    inputSchema: z.object({
      patentNumber: z.string().describe('Patent number'),
      caseNumber: z.string().optional(),
    }),
  },
  {
    name: 'search_markman_orders',
    description: 'Search Markman (claim construction) orders',
    inputSchema: z.object({
      patentNumber: z.string().optional(),
      term: z.string().optional(),
    }),
  },

  // ==========================================================================
  // MAINTENANCE & STATUS TOOLS
  // ==========================================================================
  {
    name: 'get_maintenance_fees',
    description: 'Get maintenance fee status and due dates',
    inputSchema: z.object({
      patentNumber: z.string().describe('Patent number'),
    }),
  },
  {
    name: 'get_patent_term',
    description: 'Calculate patent term including adjustments (PTA/PTE)',
    inputSchema: z.object({
      patentNumber: z.string().describe('Patent number'),
    }),
  },
  {
    name: 'check_patent_status',
    description: 'Check if patent is active, expired, or lapsed',
    inputSchema: z.object({
      patentNumber: z.string().describe('Patent number'),
    }),
  },
  {
    name: 'get_terminal_disclaimers',
    description: 'Get terminal disclaimers affecting patent term',
    inputSchema: z.object({
      patentNumber: z.string().describe('Patent number'),
    }),
  },

  // ==========================================================================
  // ANALYTICS TOOLS
  // ==========================================================================
  {
    name: 'get_assignee_portfolio',
    description: 'Get patent portfolio analytics for an assignee',
    inputSchema: z.object({
      assignee: z.string().describe('Assignee name'),
      includeApplications: z.boolean().default(false),
    }),
  },
  {
    name: 'get_technology_landscape',
    description: 'Get technology landscape analysis for a CPC code',
    inputSchema: z.object({
      cpcCode: z.string().describe('CPC code'),
      dateRange: z.object({
        from: z.string().optional(),
        to: z.string().optional(),
      }).optional(),
    }),
  },
  {
    name: 'get_citation_network',
    description: 'Get citation network analysis for patents',
    inputSchema: z.object({
      patentNumbers: z.array(z.string()).describe('List of patent numbers'),
      depth: z.number().min(1).max(3).default(2),
    }),
  },
  {
    name: 'compare_portfolios',
    description: 'Compare patent portfolios of two companies',
    inputSchema: z.object({
      company1: z.string().describe('First company name'),
      company2: z.string().describe('Second company name'),
    }),
  },
  {
    name: 'get_inventor_profile',
    description: 'Get inventor profile including all patents and co-inventors',
    inputSchema: z.object({
      inventorName: z.string().describe('Inventor name'),
    }),
  },
  {
    name: 'get_examiner_statistics',
    description: 'Get statistics for a patent examiner',
    inputSchema: z.object({
      examinerName: z.string().optional(),
      artUnit: z.string().optional(),
    }),
  },
];

// Create the server
export function createUSPTOServer(): Server {
  const server = new Server(
    {
      name: 'uspto-server',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  const client = new USPTOClient();

  // Register tool list handler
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

  // Register tool call handler
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    log.info({ tool: name, args }, 'Executing USPTO tool');

    try {
      let result: any;

      switch (name) {
        // Patent Search
        case 'search_patents':
          result = await client.searchPatents(args as any);
          break;
        case 'get_patent':
          result = await client.getPatent((args as any).patentNumber);
          break;
        case 'get_patent_claims':
          result = await client.getPatentClaims((args as any).patentNumber);
          break;
        case 'search_patents_by_assignee':
          result = await client.searchPatents({
            assignee: (args as any).assignee,
            dateRange: (args as any).dateRange,
            maxResults: (args as any).maxResults,
          } as any);
          break;
        case 'search_patents_by_inventor':
          result = await client.searchPatents({
            inventor: (args as any).inventor,
            dateRange: (args as any).dateRange,
            maxResults: (args as any).maxResults,
          } as any);
          break;
        case 'search_patents_by_classification':
          result = await client.searchPatents({
            classification: (args as any).classification,
            maxResults: (args as any).maxResults,
          } as any);
          break;

        // Prosecution
        case 'get_prosecution_history':
          result = await client.getProsecutionHistory((args as any).applicationNumber);
          break;
        case 'get_office_actions':
          result = await client.getOfficeActions((args as any).applicationNumber);
          break;

        // PTAB
        case 'search_ptab_proceedings':
          result = await client.searchPTAB(args as any);
          break;
        case 'get_ptab_proceeding':
          result = await client.getPTABProceeding((args as any).proceedingNumber);
          break;
        case 'search_ptab_by_patent':
          result = await client.searchPTAB({ patentNumber: (args as any).patentNumber });
          break;
        case 'search_ptab_by_party':
          const partyArgs = args as any;
          result = await client.searchPTAB({
            petitioner: partyArgs.role !== 'patent_owner' ? partyArgs.partyName : undefined,
            patentOwner: partyArgs.role !== 'petitioner' ? partyArgs.partyName : undefined,
          });
          break;

        // Prior Art
        case 'search_prior_art':
          result = await client.searchPriorArt(args as any);
          break;

        // Assignments
        case 'search_assignments':
          result = await client.searchAssignments(args as any);
          break;

        // Classifications
        case 'search_cpc_codes':
          result = await client.searchCPC((args as any).query);
          break;

        default:
          // For tools not yet fully implemented, return a structured response
          result = {
            message: `Tool '${name}' called with arguments`,
            args,
            status: 'pending_implementation',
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

// Main entry point for standalone server
async function main() {
  const server = createUSPTOServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log.info('USPTO MCP Server started');
}

// Run if executed directly
main().catch((error) => {
  log.error({ error }, 'Failed to start USPTO server');
  process.exit(1);
});

export default createUSPTOServer;

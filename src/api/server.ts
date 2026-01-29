/**
 * API Server - Express server that exposes the Legal Research Agent via REST endpoints
 */

import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { LegalResearchAgent } from '../agent/LegalResearchAgent.js';
import { logger } from '../utils/logger.js';
import type { DataSource, HealthStatus } from '../types/index.js';

const log = logger.child({ module: 'APIServer' });

// Initialize Express app
const app = express();
app.use(cors());
app.use(express.json());

// Initialize the agent
const agent = new LegalResearchAgent({
  autoConnect: false,
  parallelQueries: 5,
  timeout: 60000,
  enableContext: true,
});

// Request logging middleware
app.use((req: Request, _res: Response, next: NextFunction) => {
  log.info({ method: req.method, path: req.path }, 'Incoming request');
  next();
});

// Error handling wrapper
function asyncHandler(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

// =============================================================================
// HEALTH & STATUS ENDPOINTS
// =============================================================================

/**
 * GET /api/status - Get agent status
 */
app.get('/api/status', asyncHandler(async (_req: Request, res: Response) => {
  const status = agent.getStatus();
  res.json({ success: true, data: status });
}));

/**
 * GET /api/health - Get health status of all servers
 */
app.get('/api/health', asyncHandler(async (_req: Request, res: Response) => {
  const health = await agent.healthCheck();
  const healthObject: Record<string, HealthStatus> = {};
  for (const [source, status] of health) {
    healthObject[source] = status;
  }
  res.json({ success: true, data: healthObject });
}));

// =============================================================================
// INITIALIZATION ENDPOINTS
// =============================================================================

/**
 * POST /api/initialize - Initialize the agent
 */
app.post('/api/initialize', asyncHandler(async (_req: Request, res: Response) => {
  await agent.initialize();
  res.json({ success: true });
}));

/**
 * POST /api/connect - Connect all servers
 */
app.post('/api/connect', asyncHandler(async (_req: Request, res: Response) => {
  const results = await agent.connectAll();
  const resultObject: Record<string, string | null> = {};
  for (const [source, error] of results) {
    resultObject[source] = error ? error.message : null;
  }
  res.json({ success: true, data: resultObject });
}));

// =============================================================================
// RESEARCH ENDPOINTS
// =============================================================================

/**
 * POST /api/research - Execute a research query
 */
app.post('/api/research', asyncHandler(async (req: Request, res: Response) => {
  const { query, sources, context, options } = req.body;

  if (!query || typeof query !== 'string') {
    res.status(400).json({ success: false, error: 'Query is required' });
    return;
  }

  const response = await agent.research({
    query,
    sources: sources as DataSource[] | undefined,
    context,
    options,
  });

  res.json({ success: true, data: response });
}));

// =============================================================================
// TOOL ENDPOINTS
// =============================================================================

/**
 * GET /api/tools - Get all available tools
 */
app.get('/api/tools', asyncHandler(async (_req: Request, res: Response) => {
  const tools = agent.getAvailableTools();
  const toolsObject: Record<string, { name: string; description: string }[]> = {};
  for (const [source, toolList] of tools) {
    toolsObject[source] = toolList.map((t: any) => ({
      name: t.name,
      description: t.description || '',
    }));
  }
  res.json({ success: true, data: toolsObject });
}));

/**
 * GET /api/tools/search - Search tools by query
 */
app.get('/api/tools/search', asyncHandler(async (req: Request, res: Response) => {
  const query = req.query.q as string;
  if (!query) {
    res.status(400).json({ success: false, error: 'Query parameter q is required' });
    return;
  }
  const results = agent.searchTools(query);
  res.json({ success: true, data: results });
}));

/**
 * POST /api/tools/:source/:tool - Execute a specific tool
 */
app.post('/api/tools/:source/:tool', asyncHandler(async (req: Request, res: Response) => {
  const { source, tool } = req.params;
  const args = req.body;

  const result = await agent.executeTool(source as DataSource, tool, args);
  res.json({ success: true, data: result });
}));

// =============================================================================
// SESSION ENDPOINTS
// =============================================================================

/**
 * POST /api/sessions - Create a new session
 */
app.post('/api/sessions', asyncHandler(async (req: Request, res: Response) => {
  const { name, tags } = req.body;
  if (!name) {
    res.status(400).json({ success: false, error: 'Session name is required' });
    return;
  }
  const sessionId = await agent.createSession(name, tags);
  const session = await agent.getSession();
  res.json({ success: true, data: { id: sessionId, ...session } });
}));

/**
 * GET /api/sessions/current - Get current session
 */
app.get('/api/sessions/current', asyncHandler(async (_req: Request, res: Response) => {
  const session = await agent.getSession();
  res.json({ success: true, data: session });
}));

/**
 * GET /api/sessions/export - Export current session
 */
app.get('/api/sessions/export', asyncHandler(async (req: Request, res: Response) => {
  const format = (req.query.format as 'json' | 'markdown') || 'json';
  const content = await agent.exportSession(format);
  res.json({ success: true, data: content });
}));

// =============================================================================
// DIRECT ACCESS ENDPOINTS
// =============================================================================

/**
 * POST /api/patents/search - Search USPTO patents
 */
app.post('/api/patents/search', asyncHandler(async (req: Request, res: Response) => {
  const result = await agent.searchPatents(req.body.query, req.body);
  res.json({ success: true, data: result });
}));

/**
 * POST /api/patents/global - Search Lens.org global patents
 */
app.post('/api/patents/global', asyncHandler(async (req: Request, res: Response) => {
  const result = await agent.searchGlobalPatents(req.body.query, req.body);
  res.json({ success: true, data: result });
}));

/**
 * POST /api/filings/search - Search SEC filings
 */
app.post('/api/filings/search', asyncHandler(async (req: Request, res: Response) => {
  const result = await agent.searchFilings(req.body.query, req.body);
  res.json({ success: true, data: result });
}));

/**
 * POST /api/cases/search - Search CourtListener cases
 */
app.post('/api/cases/search', asyncHandler(async (req: Request, res: Response) => {
  const result = await agent.searchCases(req.body.query, req.body);
  res.json({ success: true, data: result });
}));

/**
 * POST /api/papers/search - Search OpenAlex papers
 */
app.post('/api/papers/search', asyncHandler(async (req: Request, res: Response) => {
  const result = await agent.searchPapers(req.body.query, req.body);
  res.json({ success: true, data: result });
}));

/**
 * POST /api/regulations/search - Search Federal Register
 */
app.post('/api/regulations/search', asyncHandler(async (req: Request, res: Response) => {
  const result = await agent.searchRegulations(req.body.query, req.body);
  res.json({ success: true, data: result });
}));

/**
 * POST /api/bills/search - Search Congress.gov bills
 */
app.post('/api/bills/search', asyncHandler(async (req: Request, res: Response) => {
  const result = await agent.searchBills(req.body.query, req.body);
  res.json({ success: true, data: result });
}));

/**
 * POST /api/enterprise/search - Search Microsoft 365
 */
app.post('/api/enterprise/search', asyncHandler(async (req: Request, res: Response) => {
  const result = await agent.searchEnterprise(req.body.query, req.body);
  res.json({ success: true, data: result });
}));

// =============================================================================
// ERROR HANDLING
// =============================================================================

// 404 handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({ success: false, error: 'Not found' });
});

// Global error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  log.error({ error: err.message, stack: err.stack }, 'API Error');
  res.status(500).json({ success: false, error: err.message });
});

// =============================================================================
// SERVER STARTUP
// =============================================================================

const PORT = process.env.API_PORT || 4000;

export async function startServer(): Promise<void> {
  // Initialize agent first
  log.info('Initializing Legal Research Agent...');
  await agent.initialize();

  app.listen(PORT, () => {
    log.info({ port: PORT }, 'API Server started');
    console.log(`\n🚀 Legal Research Agent API running at http://localhost:${PORT}`);
    console.log('\nEndpoints:');
    console.log('  GET  /api/status       - Agent status');
    console.log('  GET  /api/health       - Server health');
    console.log('  POST /api/initialize   - Initialize agent');
    console.log('  POST /api/connect      - Connect servers');
    console.log('  POST /api/research     - Execute research query');
    console.log('  GET  /api/tools        - List all tools');
    console.log('  POST /api/tools/:s/:t  - Execute specific tool');
    console.log('  POST /api/sessions     - Create session');
    console.log('  GET  /api/sessions/*   - Session management\n');
  });
}

// Export for direct execution
export { app, agent };

// Run if executed directly
const isMainModule = import.meta.url === `file://${process.argv[1]}`;
if (isMainModule) {
  startServer().catch((err) => {
    log.error({ error: err.message }, 'Failed to start server');
    process.exit(1);
  });
}

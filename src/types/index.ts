/**
 * Legal Research Agent - Core Type Definitions
 */

import { z } from 'zod';

// =============================================================================
// MCP PROTOCOL TYPES
// =============================================================================

export interface MCPTool {
  name: string;
  description: string;
  inputSchema: z.ZodSchema;
  handler: (params: unknown) => Promise<MCPToolResult>;
}

export interface MCPToolResult {
  success: boolean;
  data?: unknown;
  error?: string;
  metadata?: {
    source: string;
    timestamp: string;
    requestId: string;
    cached?: boolean;
    rateLimitRemaining?: number;
  };
}

export interface MCPServerConfig {
  name: string;
  version: string;
  description: string;
  capabilities: string[];
  tools: MCPTool[];
}

export interface MCPRequest {
  method: string;
  params?: Record<string, unknown>;
}

export interface MCPResponse {
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

// =============================================================================
// RESEARCH TYPES
// =============================================================================

export interface ResearchQuery {
  id: string;
  query: string;
  context?: ResearchContext;
  filters?: QueryFilters;
  options?: QueryOptions;
}

export interface ResearchContext {
  sessionId: string;
  userId?: string;
  previousQueries?: string[];
  relevantEntities?: Entity[];
  focus?: ResearchFocus;
}

export interface ResearchFocus {
  type: 'patent' | 'litigation' | 'regulatory' | 'academic' | 'corporate' | 'general';
  jurisdiction?: string[];
  dateRange?: DateRange;
  entities?: string[];
}

export interface Entity {
  type: 'company' | 'person' | 'patent' | 'case' | 'regulation' | 'paper';
  id: string;
  name: string;
  metadata?: Record<string, unknown>;
}

export interface QueryFilters {
  dateRange?: DateRange;
  jurisdictions?: string[];
  documentTypes?: string[];
  sources?: DataSource[];
  excludeSources?: DataSource[];
}

export interface QueryOptions {
  maxResults?: number;
  includeMetadata?: boolean;
  includeCitations?: boolean;
  includeRelated?: boolean;
  sortBy?: 'relevance' | 'date' | 'citations';
  sortOrder?: 'asc' | 'desc';
}

export interface DateRange {
  from?: string;
  to?: string;
}

export type DataSource =
  | 'uspto'
  | 'lens'
  | 'sec'
  | 'courtlistener'
  | 'openalex'
  | 'federal_register'
  | 'congress'
  | 'microsoft_graph'
  | 'context';

// =============================================================================
// RESULT TYPES
// =============================================================================

export interface AggregatedResult {
  id: string;
  query: string;
  timestamp: string;
  results: SourceResult[];
  summary?: string;
  crossReferences?: CrossReference[];
  totalResults: number;
  processingTime: number;
}

export interface SourceResult {
  source: DataSource;
  success: boolean;
  results: SearchResult[];
  error?: string;
  metadata: {
    totalAvailable: number;
    returned: number;
    processingTime: number;
  };
}

export interface SearchResult {
  id: string;
  type: ResultType;
  title: string;
  snippet?: string;
  url?: string;
  date?: string;
  relevanceScore?: number;
  source: DataSource;
  metadata: Record<string, unknown>;
}

export type ResultType =
  | 'patent'
  | 'patent_application'
  | 'ptab_decision'
  | 'court_case'
  | 'court_opinion'
  | 'sec_filing'
  | 'academic_paper'
  | 'regulation'
  | 'executive_order'
  | 'bill'
  | 'email'
  | 'document'
  | 'meeting'
  | 'teams_message';

export interface CrossReference {
  sourceA: {
    source: DataSource;
    id: string;
    type: ResultType;
  };
  sourceB: {
    source: DataSource;
    id: string;
    type: ResultType;
  };
  relationship: string;
  confidence: number;
}

// =============================================================================
// SERVER HEALTH & STATUS
// =============================================================================

export interface HealthStatus {
  server: string;
  status: 'healthy' | 'degraded' | 'unhealthy';
  latency: number;
  lastCheck: string;
  details?: {
    apiStatus?: boolean;
    cacheStatus?: boolean;
    rateLimitStatus?: {
      remaining: number;
      resetAt: string;
    };
  };
}

export interface ServerStats {
  requestsTotal: number;
  requestsSuccess: number;
  requestsFailed: number;
  averageLatency: number;
  cacheHitRate: number;
  uptime: number;
}

// =============================================================================
// ERROR TYPES
// =============================================================================

export class LegalResearchError extends Error {
  constructor(
    message: string,
    public code: string,
    public source?: DataSource,
    public details?: unknown
  ) {
    super(message);
    this.name = 'LegalResearchError';
  }
}

export class RateLimitError extends LegalResearchError {
  constructor(
    source: DataSource,
    public retryAfter: number
  ) {
    super(`Rate limit exceeded for ${source}`, 'RATE_LIMIT', source);
    this.name = 'RateLimitError';
  }
}

export class AuthenticationError extends LegalResearchError {
  constructor(source: DataSource) {
    super(`Authentication failed for ${source}`, 'AUTH_FAILED', source);
    this.name = 'AuthenticationError';
  }
}

// =============================================================================
// PAGINATION
// =============================================================================

export interface PaginationParams {
  page?: number;
  pageSize?: number;
  cursor?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    currentPage: number;
    pageSize: number;
    totalPages: number;
    totalResults: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    nextCursor?: string;
  };
}

// =============================================================================
// EXPORT ALL SUB-TYPES
// =============================================================================

export * from './patents.js';
export * from './filings.js';
export * from './courts.js';
export * from './research.js';

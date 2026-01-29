// Data Sources - 9 MCP servers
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

// Server metadata
export interface ServerInfo {
  name: DataSource;
  displayName: string;
  description: string;
  icon: string;
  color: string;
  category: 'patents' | 'filings' | 'courts' | 'academic' | 'regulatory' | 'legislative' | 'enterprise' | 'context';
}

export const SERVER_INFO: Record<DataSource, ServerInfo> = {
  uspto: {
    name: 'uspto',
    displayName: 'USPTO',
    description: '60+ tools for patent prosecution, PTAB, prior art, litigation',
    icon: 'FileText',
    color: '#1e40af',
    category: 'patents',
  },
  lens: {
    name: 'lens',
    displayName: 'Lens.org',
    description: '697K+ global patents (US, EP, WO, CN, JP)',
    icon: 'Globe',
    color: '#7c3aed',
    category: 'patents',
  },
  sec: {
    name: 'sec',
    displayName: 'SEC EDGAR',
    description: '10-K, 10-Q, 8-K filings, insider transactions, XBRL',
    icon: 'Building2',
    color: '#059669',
    category: 'filings',
  },
  courtlistener: {
    name: 'courtlistener',
    displayName: 'CourtListener',
    description: 'Federal court dockets, opinions, judges',
    icon: 'Scale',
    color: '#dc2626',
    category: 'courts',
  },
  openalex: {
    name: 'openalex',
    displayName: 'OpenAlex',
    description: '250M+ academic papers for prior art research',
    icon: 'GraduationCap',
    color: '#ea580c',
    category: 'academic',
  },
  federal_register: {
    name: 'federal_register',
    displayName: 'Federal Register',
    description: 'Executive orders, regulations, agency actions',
    icon: 'Landmark',
    color: '#0891b2',
    category: 'regulatory',
  },
  congress: {
    name: 'congress',
    displayName: 'Congress.gov',
    description: 'Bills, resolutions, committee information',
    icon: 'Vote',
    color: '#4f46e5',
    category: 'legislative',
  },
  microsoft_graph: {
    name: 'microsoft_graph',
    displayName: 'Microsoft 365',
    description: 'Internal docs, Teams, Outlook emails',
    icon: 'Mail',
    color: '#0078d4',
    category: 'enterprise',
  },
  context: {
    name: 'context',
    displayName: 'Research Context',
    description: 'Session management and cross-references',
    icon: 'History',
    color: '#64748b',
    category: 'context',
  },
};

// Health Status
export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy' | 'unknown';
  lastCheck: string;
  responseTime?: number;
  error?: string;
}

// Research Request/Response
export interface ResearchRequest {
  query: string;
  sources?: DataSource[];
  context?: {
    sessionId?: string;
    userId?: string;
    focus?: string;
  };
  options?: {
    maxResults?: number;
    includeRelated?: boolean;
    saveToSession?: boolean;
  };
}

export interface ResearchResponse {
  id: string;
  query: string;
  results: AggregatedResult;
  suggestions?: string[];
  relatedQueries?: string[];
  processingTime: number;
}

export interface AggregatedResult {
  totalResults: number;
  sources: SourceResults[];
  synthesis?: string;
  citations?: Citation[];
  keyEntities?: Entity[];
  timeline?: TimelineEvent[];
}

export interface SourceResults {
  source: DataSource;
  count: number;
  items: ResultItem[];
  error?: string;
}

export interface ResultItem {
  id: string;
  title: string;
  type: string;
  date?: string;
  summary?: string;
  url?: string;
  metadata?: Record<string, unknown>;
  relevanceScore?: number;
}

export interface Citation {
  id: string;
  text: string;
  source: DataSource;
  itemId: string;
  url?: string;
}

export interface Entity {
  name: string;
  type: 'person' | 'organization' | 'patent' | 'case' | 'bill' | 'regulation' | 'paper';
  mentions: number;
  sources: DataSource[];
}

export interface TimelineEvent {
  date: string;
  title: string;
  description?: string;
  source: DataSource;
  itemId: string;
}

// Session
export interface Session {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  queryCount: number;
  tags?: string[];
}

// Agent Status
export interface AgentStatus {
  initialized: boolean;
  servers: {
    total: number;
    connected: number;
    error: number;
  };
}

// API Types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

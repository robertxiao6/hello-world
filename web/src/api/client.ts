import axios, { AxiosError } from 'axios';
import type {
  DataSource,
  ResearchRequest,
  ResearchResponse,
  AgentStatus,
  HealthStatus,
  Session,
  ApiResponse,
} from '../types';

const api = axios.create({
  baseURL: '/api',
  timeout: 120000, // 2 minutes for research queries
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor for logging
api.interceptors.request.use((config) => {
  console.log(`[API] ${config.method?.toUpperCase()} ${config.url}`);
  return config;
});

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ error: string }>) => {
    const message = error.response?.data?.error || error.message;
    console.error(`[API Error] ${message}`);
    return Promise.reject(new Error(message));
  }
);

// Agent Status
export async function getAgentStatus(): Promise<AgentStatus> {
  const response = await api.get<ApiResponse<AgentStatus>>('/status');
  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Failed to get status');
  }
  return response.data.data;
}

// Health Check
export async function getHealthStatus(): Promise<Record<DataSource, HealthStatus>> {
  const response = await api.get<ApiResponse<Record<DataSource, HealthStatus>>>('/health');
  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Failed to get health status');
  }
  return response.data.data;
}

// Research
export async function research(request: ResearchRequest): Promise<ResearchResponse> {
  const response = await api.post<ApiResponse<ResearchResponse>>('/research', request);
  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Research request failed');
  }
  return response.data.data;
}

// Direct Tool Execution
export async function executeTool(
  source: DataSource,
  tool: string,
  args: Record<string, unknown>
): Promise<unknown> {
  const response = await api.post<ApiResponse<unknown>>(`/tools/${source}/${tool}`, args);
  if (!response.data.success) {
    throw new Error(response.data.error || 'Tool execution failed');
  }
  return response.data.data;
}

// Get Available Tools
export async function getTools(): Promise<Record<DataSource, { name: string; description: string }[]>> {
  const response = await api.get<ApiResponse<Record<DataSource, { name: string; description: string }[]>>>('/tools');
  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Failed to get tools');
  }
  return response.data.data;
}

// Search Tools
export async function searchTools(query: string): Promise<{ server: DataSource; tool: { name: string; description: string } }[]> {
  const response = await api.get<ApiResponse<{ server: DataSource; tool: { name: string; description: string } }[]>>('/tools/search', {
    params: { q: query },
  });
  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Failed to search tools');
  }
  return response.data.data;
}

// Sessions
export async function createSession(name: string, tags?: string[]): Promise<Session> {
  const response = await api.post<ApiResponse<Session>>('/sessions', { name, tags });
  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Failed to create session');
  }
  return response.data.data;
}

export async function getSession(): Promise<Session | null> {
  const response = await api.get<ApiResponse<Session | null>>('/sessions/current');
  if (!response.data.success) {
    throw new Error(response.data.error || 'Failed to get session');
  }
  return response.data.data || null;
}

export async function exportSession(format: 'json' | 'markdown' = 'json'): Promise<string> {
  const response = await api.get<ApiResponse<string>>('/sessions/export', {
    params: { format },
  });
  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Failed to export session');
  }
  return response.data.data;
}

// Initialize Agent
export async function initializeAgent(): Promise<void> {
  const response = await api.post<ApiResponse<void>>('/initialize');
  if (!response.data.success) {
    throw new Error(response.data.error || 'Failed to initialize agent');
  }
}

// Connect All Servers
export async function connectServers(): Promise<Record<DataSource, string | null>> {
  const response = await api.post<ApiResponse<Record<DataSource, string | null>>>('/connect');
  if (!response.data.success || !response.data.data) {
    throw new Error(response.data.error || 'Failed to connect servers');
  }
  return response.data.data;
}

export default api;

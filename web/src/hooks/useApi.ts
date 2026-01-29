import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as api from '../api/client';
import type { ResearchRequest, DataSource } from '../types';

// Agent Status
export function useAgentStatus() {
  return useQuery({
    queryKey: ['agentStatus'],
    queryFn: api.getAgentStatus,
    refetchInterval: 30000, // Refresh every 30 seconds
  });
}

// Health Status
export function useHealthStatus() {
  return useQuery({
    queryKey: ['healthStatus'],
    queryFn: api.getHealthStatus,
    refetchInterval: 60000, // Refresh every minute
  });
}

// Research
export function useResearch() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (request: ResearchRequest) => api.research(request),
    onSuccess: () => {
      // Invalidate session data as it may have changed
      queryClient.invalidateQueries({ queryKey: ['session'] });
    },
  });
}

// Tools
export function useTools() {
  return useQuery({
    queryKey: ['tools'],
    queryFn: api.getTools,
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });
}

export function useSearchTools(query: string) {
  return useQuery({
    queryKey: ['searchTools', query],
    queryFn: () => api.searchTools(query),
    enabled: query.length > 0,
  });
}

export function useExecuteTool() {
  return useMutation({
    mutationFn: ({ source, tool, args }: { source: DataSource; tool: string; args: Record<string, unknown> }) =>
      api.executeTool(source, tool, args),
  });
}

// Sessions
export function useSession() {
  return useQuery({
    queryKey: ['session'],
    queryFn: api.getSession,
  });
}

export function useCreateSession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ name, tags }: { name: string; tags?: string[] }) =>
      api.createSession(name, tags),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['session'] });
    },
  });
}

export function useExportSession() {
  return useMutation({
    mutationFn: (format: 'json' | 'markdown') => api.exportSession(format),
  });
}

// Initialize
export function useInitializeAgent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: api.initializeAgent,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['agentStatus'] });
      queryClient.invalidateQueries({ queryKey: ['healthStatus'] });
    },
  });
}

export function useConnectServers() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: api.connectServers,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['agentStatus'] });
      queryClient.invalidateQueries({ queryKey: ['healthStatus'] });
    },
  });
}

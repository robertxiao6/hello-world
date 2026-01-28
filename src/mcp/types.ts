/**
 * MCP Protocol Types
 */

import { z } from 'zod';

// =============================================================================
// JSON-RPC BASE TYPES
// =============================================================================

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: string | number;
  method: string;
  params?: unknown;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number;
  result?: unknown;
  error?: JsonRpcError;
}

export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

export interface JsonRpcNotification {
  jsonrpc: '2.0';
  method: string;
  params?: unknown;
}

// JSON-RPC Error Codes
export const JsonRpcErrorCode = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
} as const;

// =============================================================================
// MCP PROTOCOL TYPES
// =============================================================================

export interface MCPServerInfo {
  name: string;
  version: string;
  protocolVersion: string;
}

export interface MCPClientInfo {
  name: string;
  version: string;
}

export interface MCPCapabilities {
  tools?: boolean | MCPToolCapabilities;
  resources?: boolean | MCPResourceCapabilities;
  prompts?: boolean | MCPPromptCapabilities;
  logging?: boolean;
  experimental?: Record<string, unknown>;
}

export interface MCPToolCapabilities {
  listChanged?: boolean;
}

export interface MCPResourceCapabilities {
  subscribe?: boolean;
  listChanged?: boolean;
}

export interface MCPPromptCapabilities {
  listChanged?: boolean;
}

// =============================================================================
// TOOL TYPES
// =============================================================================

export interface MCPToolDefinition {
  name: string;
  description: string;
  inputSchema: z.ZodSchema | object;
}

export interface MCPToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

export interface MCPToolResult {
  content: MCPContent[];
  isError?: boolean;
}

export interface MCPContent {
  type: 'text' | 'image' | 'resource';
  text?: string;
  data?: string;
  mimeType?: string;
  uri?: string;
}

// =============================================================================
// RESOURCE TYPES
// =============================================================================

export interface MCPResource {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface MCPResourceContents {
  uri: string;
  mimeType?: string;
  text?: string;
  blob?: string;
}

export interface MCPResourceTemplate {
  uriTemplate: string;
  name: string;
  description?: string;
  mimeType?: string;
}

// =============================================================================
// PROMPT TYPES
// =============================================================================

export interface MCPPrompt {
  name: string;
  description?: string;
  arguments?: MCPPromptArgument[];
}

export interface MCPPromptArgument {
  name: string;
  description?: string;
  required?: boolean;
}

export interface MCPPromptMessage {
  role: 'user' | 'assistant';
  content: MCPContent;
}

// =============================================================================
// LOGGING TYPES
// =============================================================================

export type MCPLogLevel = 'debug' | 'info' | 'notice' | 'warning' | 'error' | 'critical' | 'alert' | 'emergency';

export interface MCPLogMessage {
  level: MCPLogLevel;
  logger?: string;
  data?: unknown;
}

// =============================================================================
// MESSAGE TYPES (Request/Response)
// =============================================================================

// Initialize
export interface InitializeRequest {
  protocolVersion: string;
  capabilities: MCPCapabilities;
  clientInfo: MCPClientInfo;
}

export interface InitializeResponse {
  protocolVersion: string;
  capabilities: MCPCapabilities;
  serverInfo: MCPServerInfo;
  instructions?: string;
}

// List Tools
export interface ListToolsRequest {
  cursor?: string;
}

export interface ListToolsResponse {
  tools: MCPToolDefinition[];
  nextCursor?: string;
}

// Call Tool
export interface CallToolRequest {
  name: string;
  arguments?: Record<string, unknown>;
}

export interface CallToolResponse {
  content: MCPContent[];
  isError?: boolean;
}

// List Resources
export interface ListResourcesRequest {
  cursor?: string;
}

export interface ListResourcesResponse {
  resources: MCPResource[];
  nextCursor?: string;
}

// Read Resource
export interface ReadResourceRequest {
  uri: string;
}

export interface ReadResourceResponse {
  contents: MCPResourceContents[];
}

// List Prompts
export interface ListPromptsRequest {
  cursor?: string;
}

export interface ListPromptsResponse {
  prompts: MCPPrompt[];
  nextCursor?: string;
}

// Get Prompt
export interface GetPromptRequest {
  name: string;
  arguments?: Record<string, string>;
}

export interface GetPromptResponse {
  description?: string;
  messages: MCPPromptMessage[];
}

// =============================================================================
// TRANSPORT TYPES
// =============================================================================

export type MCPTransportType = 'stdio' | 'http' | 'websocket';

export interface MCPTransportConfig {
  type: MCPTransportType;
  // stdio specific
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  // http specific
  url?: string;
  headers?: Record<string, string>;
  // websocket specific
  wsUrl?: string;
}

// =============================================================================
// SERVER CONFIGURATION
// =============================================================================

export interface MCPServerConfiguration {
  name: string;
  description: string;
  version: string;
  transport: MCPTransportConfig;
  capabilities: MCPCapabilities;
  tools: MCPToolDefinition[];
  resources?: MCPResource[];
  prompts?: MCPPrompt[];
  environment?: Record<string, string>;
  healthCheck?: {
    enabled: boolean;
    interval?: number;
    timeout?: number;
  };
}

// =============================================================================
// HELPER TYPES
// =============================================================================

export type MCPMethod =
  | 'initialize'
  | 'initialized'
  | 'ping'
  | 'tools/list'
  | 'tools/call'
  | 'resources/list'
  | 'resources/read'
  | 'resources/subscribe'
  | 'resources/unsubscribe'
  | 'prompts/list'
  | 'prompts/get'
  | 'logging/setLevel'
  | 'notifications/cancelled'
  | 'notifications/progress'
  | 'notifications/resources/list_changed'
  | 'notifications/tools/list_changed'
  | 'notifications/prompts/list_changed';

export interface MCPServerState {
  initialized: boolean;
  capabilities: MCPCapabilities;
  tools: Map<string, MCPToolDefinition>;
  resources: Map<string, MCPResource>;
  prompts: Map<string, MCPPrompt>;
}

// =============================================================================
// ZOD SCHEMAS FOR VALIDATION
// =============================================================================

export const MCPToolCallSchema = z.object({
  name: z.string(),
  arguments: z.record(z.unknown()).optional().default({}),
});

export const MCPContentSchema = z.object({
  type: z.enum(['text', 'image', 'resource']),
  text: z.string().optional(),
  data: z.string().optional(),
  mimeType: z.string().optional(),
  uri: z.string().optional(),
});

export const MCPToolResultSchema = z.object({
  content: z.array(MCPContentSchema),
  isError: z.boolean().optional(),
});

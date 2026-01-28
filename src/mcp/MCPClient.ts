/**
 * MCP Client - Base client for connecting to MCP servers
 */

import { spawn, ChildProcess } from 'child_process';
import { EventEmitter } from 'events';
import { randomUUID } from 'crypto';
import axios, { AxiosInstance } from 'axios';
import { logger } from '../utils/logger.js';
import type {
  MCPTransportConfig,
  MCPCapabilities,
  MCPClientInfo,
  MCPServerInfo,
  MCPToolDefinition,
  MCPToolResult,
  MCPResource,
  MCPPrompt,
  JsonRpcRequest,
  JsonRpcResponse,
  InitializeResponse,
  ListToolsResponse,
  CallToolResponse,
  ListResourcesResponse,
  ReadResourceResponse,
} from './types.js';

const log = logger.child({ module: 'MCPClient' });

export interface MCPClientOptions {
  name: string;
  transport: MCPTransportConfig;
  timeout?: number;
  retries?: number;
}

type RequestResolver = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
};

export class MCPClient extends EventEmitter {
  private name: string;
  private transport: MCPTransportConfig;
  private timeout: number;
  private retries: number;
  private initialized = false;
  private serverInfo?: MCPServerInfo;
  private capabilities?: MCPCapabilities;

  // Transport-specific
  private process?: ChildProcess;
  private httpClient?: AxiosInstance;
  private messageBuffer = '';
  private pendingRequests = new Map<string | number, RequestResolver>();

  constructor(options: MCPClientOptions) {
    super();
    this.name = options.name;
    this.transport = options.transport;
    this.timeout = options.timeout || 30000;
    this.retries = options.retries || 3;
  }

  async connect(): Promise<void> {
    log.info({ name: this.name, transport: this.transport.type }, 'Connecting to MCP server');

    switch (this.transport.type) {
      case 'stdio':
        await this.connectStdio();
        break;
      case 'http':
        await this.connectHttp();
        break;
      default:
        throw new Error(`Unsupported transport type: ${this.transport.type}`);
    }

    // Initialize the connection
    await this.initialize();
    this.initialized = true;
    log.info({ name: this.name }, 'MCP server connected and initialized');
  }

  private async connectStdio(): Promise<void> {
    const { command, args, env } = this.transport;
    if (!command) {
      throw new Error('Command required for stdio transport');
    }

    this.process = spawn(command, args || [], {
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.process.stdout?.on('data', (data: Buffer) => {
      this.handleStdioData(data);
    });

    this.process.stderr?.on('data', (data: Buffer) => {
      log.warn({ name: this.name, stderr: data.toString() }, 'Server stderr');
    });

    this.process.on('error', (error) => {
      log.error({ name: this.name, error }, 'Process error');
      this.emit('error', error);
    });

    this.process.on('exit', (code, signal) => {
      log.info({ name: this.name, code, signal }, 'Process exited');
      this.emit('close', code, signal);
    });
  }

  private handleStdioData(data: Buffer): void {
    this.messageBuffer += data.toString();

    // Process complete JSON-RPC messages (newline-delimited)
    const lines = this.messageBuffer.split('\n');
    this.messageBuffer = lines.pop() || '';

    for (const line of lines) {
      if (line.trim()) {
        try {
          const message = JSON.parse(line) as JsonRpcResponse;
          this.handleMessage(message);
        } catch (error) {
          log.error({ name: this.name, line, error }, 'Failed to parse message');
        }
      }
    }
  }

  private async connectHttp(): Promise<void> {
    const { url, headers } = this.transport;
    if (!url) {
      throw new Error('URL required for HTTP transport');
    }

    this.httpClient = axios.create({
      baseURL: url,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      timeout: this.timeout,
    });
  }

  private handleMessage(message: JsonRpcResponse): void {
    if (message.id !== undefined) {
      // Response to a request
      const pending = this.pendingRequests.get(message.id);
      if (pending) {
        clearTimeout(pending.timeout);
        this.pendingRequests.delete(message.id);

        if (message.error) {
          pending.reject(new Error(message.error.message));
        } else {
          pending.resolve(message.result);
        }
      }
    } else {
      // Notification
      this.emit('notification', message);
    }
  }

  private async sendRequest<T>(method: string, params?: unknown): Promise<T> {
    const id = randomUUID();
    const request: JsonRpcRequest = {
      jsonrpc: '2.0',
      id,
      method,
      params,
    };

    if (this.transport.type === 'stdio') {
      return this.sendStdioRequest<T>(request);
    } else if (this.transport.type === 'http') {
      return this.sendHttpRequest<T>(request);
    }

    throw new Error(`Unsupported transport: ${this.transport.type}`);
  }

  private async sendStdioRequest<T>(request: JsonRpcRequest): Promise<T> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(request.id);
        reject(new Error(`Request timeout: ${request.method}`));
      }, this.timeout);

      this.pendingRequests.set(request.id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timeout,
      });

      const message = JSON.stringify(request) + '\n';
      this.process?.stdin?.write(message);
    });
  }

  private async sendHttpRequest<T>(request: JsonRpcRequest): Promise<T> {
    if (!this.httpClient) {
      throw new Error('HTTP client not initialized');
    }

    let lastError: Error | undefined;

    for (let attempt = 0; attempt < this.retries; attempt++) {
      try {
        const response = await this.httpClient.post<JsonRpcResponse>('/', request);

        if (response.data.error) {
          throw new Error(response.data.error.message);
        }

        return response.data.result as T;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        log.warn({ name: this.name, attempt, error: lastError }, 'HTTP request failed, retrying');

        if (attempt < this.retries - 1) {
          await this.delay(Math.pow(2, attempt) * 1000);
        }
      }
    }

    throw lastError || new Error('Request failed');
  }

  private async initialize(): Promise<void> {
    const clientInfo: MCPClientInfo = {
      name: 'legal-research-agent',
      version: '1.0.0',
    };

    const capabilities: MCPCapabilities = {
      tools: true,
      resources: true,
      prompts: true,
      logging: true,
    };

    const response = await this.sendRequest<InitializeResponse>('initialize', {
      protocolVersion: '2024-11-05',
      capabilities,
      clientInfo,
    });

    this.serverInfo = response.serverInfo;
    this.capabilities = response.capabilities;

    // Send initialized notification
    await this.sendNotification('notifications/initialized', {});

    log.info({ name: this.name, serverInfo: this.serverInfo }, 'Server initialized');
  }

  private async sendNotification(method: string, params?: unknown): Promise<void> {
    const notification = {
      jsonrpc: '2.0' as const,
      method,
      params,
    };

    if (this.transport.type === 'stdio') {
      const message = JSON.stringify(notification) + '\n';
      this.process?.stdin?.write(message);
    } else if (this.transport.type === 'http' && this.httpClient) {
      await this.httpClient.post('/', notification);
    }
  }

  // ==========================================================================
  // PUBLIC API
  // ==========================================================================

  async listTools(): Promise<MCPToolDefinition[]> {
    this.ensureInitialized();
    const response = await this.sendRequest<ListToolsResponse>('tools/list', {});
    return response.tools;
  }

  async callTool(name: string, args: Record<string, unknown> = {}): Promise<MCPToolResult> {
    this.ensureInitialized();
    const startTime = Date.now();

    try {
      const response = await this.sendRequest<CallToolResponse>('tools/call', {
        name,
        arguments: args,
      });

      log.info({
        name: this.name,
        tool: name,
        duration: Date.now() - startTime,
        isError: response.isError,
      }, 'Tool call completed');

      return {
        content: response.content,
        isError: response.isError,
      };
    } catch (error) {
      log.error({ name: this.name, tool: name, error }, 'Tool call failed');
      throw error;
    }
  }

  async listResources(): Promise<MCPResource[]> {
    this.ensureInitialized();
    const response = await this.sendRequest<ListResourcesResponse>('resources/list', {});
    return response.resources;
  }

  async readResource(uri: string): Promise<ReadResourceResponse> {
    this.ensureInitialized();
    return this.sendRequest<ReadResourceResponse>('resources/read', { uri });
  }

  async listPrompts(): Promise<MCPPrompt[]> {
    this.ensureInitialized();
    const response = await this.sendRequest<{ prompts: MCPPrompt[] }>('prompts/list', {});
    return response.prompts;
  }

  async ping(): Promise<boolean> {
    try {
      await this.sendRequest<object>('ping', {});
      return true;
    } catch {
      return false;
    }
  }

  async disconnect(): Promise<void> {
    log.info({ name: this.name }, 'Disconnecting from MCP server');

    if (this.process) {
      this.process.kill();
      this.process = undefined;
    }

    this.httpClient = undefined;
    this.initialized = false;
    this.pendingRequests.clear();
  }

  // ==========================================================================
  // GETTERS
  // ==========================================================================

  get isConnected(): boolean {
    return this.initialized;
  }

  get server(): MCPServerInfo | undefined {
    return this.serverInfo;
  }

  get serverCapabilities(): MCPCapabilities | undefined {
    return this.capabilities;
  }

  // ==========================================================================
  // HELPERS
  // ==========================================================================

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error('MCP client not initialized');
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

export default MCPClient;

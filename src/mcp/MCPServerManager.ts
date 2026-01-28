/**
 * MCP Server Manager - Manages connections to all MCP servers
 */

import { EventEmitter } from 'events';
import { MCPClient } from './MCPClient.js';
import type {
  MCPServerConfiguration,
  MCPToolDefinition,
  MCPToolResult,
  MCPResource,
} from './types.js';
import type { DataSource, HealthStatus } from '../types/index.js';
import { logger } from '../utils/logger.js';

const log = logger.child({ module: 'MCPServerManager' });

export interface ServerConnection {
  name: DataSource;
  client: MCPClient;
  config: MCPServerConfiguration;
  status: 'disconnected' | 'connecting' | 'connected' | 'error';
  lastHealthCheck?: Date;
  healthStatus?: HealthStatus;
  tools: MCPToolDefinition[];
  resources: MCPResource[];
}

export interface ToolExecutionResult {
  server: DataSource;
  tool: string;
  result: MCPToolResult;
  duration: number;
}

export class MCPServerManager extends EventEmitter {
  private servers = new Map<DataSource, ServerConnection>();
  private healthCheckInterval?: NodeJS.Timeout;
  private healthCheckFrequency = 60000; // 1 minute

  constructor() {
    super();
  }

  async registerServer(config: MCPServerConfiguration): Promise<void> {
    const name = config.name as DataSource;

    if (this.servers.has(name)) {
      log.warn({ name }, 'Server already registered, replacing');
      await this.disconnectServer(name);
    }

    const client = new MCPClient({
      name: config.name,
      transport: config.transport,
      timeout: config.healthCheck?.timeout || 30000,
    });

    const connection: ServerConnection = {
      name,
      client,
      config,
      status: 'disconnected',
      tools: [],
      resources: [],
    };

    this.servers.set(name, connection);

    // Set up event handlers
    client.on('error', (error) => {
      log.error({ name, error }, 'Server error');
      connection.status = 'error';
      this.emit('serverError', name, error);
    });

    client.on('close', (code, signal) => {
      log.info({ name, code, signal }, 'Server closed');
      connection.status = 'disconnected';
      this.emit('serverClosed', name, code, signal);
    });

    log.info({ name }, 'Server registered');
  }

  async connectServer(name: DataSource): Promise<void> {
    const connection = this.servers.get(name);
    if (!connection) {
      throw new Error(`Server not registered: ${name}`);
    }

    if (connection.status === 'connected') {
      log.info({ name }, 'Server already connected');
      return;
    }

    connection.status = 'connecting';

    try {
      await connection.client.connect();

      // Fetch available tools and resources
      connection.tools = await connection.client.listTools();
      connection.resources = await connection.client.listResources();
      connection.status = 'connected';

      log.info({
        name,
        tools: connection.tools.length,
        resources: connection.resources.length,
      }, 'Server connected');

      this.emit('serverConnected', name);
    } catch (error) {
      connection.status = 'error';
      log.error({ name, error }, 'Failed to connect to server');
      throw error;
    }
  }

  async connectAll(): Promise<Map<DataSource, Error | null>> {
    const results = new Map<DataSource, Error | null>();

    const connectPromises = Array.from(this.servers.keys()).map(async (name) => {
      try {
        await this.connectServer(name);
        results.set(name, null);
      } catch (error) {
        results.set(name, error instanceof Error ? error : new Error(String(error)));
      }
    });

    await Promise.all(connectPromises);

    // Start health checks
    this.startHealthChecks();

    return results;
  }

  async disconnectServer(name: DataSource): Promise<void> {
    const connection = this.servers.get(name);
    if (!connection) {
      return;
    }

    try {
      await connection.client.disconnect();
      connection.status = 'disconnected';
      log.info({ name }, 'Server disconnected');
    } catch (error) {
      log.error({ name, error }, 'Error disconnecting server');
    }
  }

  async disconnectAll(): Promise<void> {
    this.stopHealthChecks();

    await Promise.all(
      Array.from(this.servers.keys()).map((name) => this.disconnectServer(name))
    );
  }

  // ==========================================================================
  // TOOL EXECUTION
  // ==========================================================================

  async executeTool(
    server: DataSource,
    tool: string,
    args: Record<string, unknown> = {}
  ): Promise<ToolExecutionResult> {
    const connection = this.servers.get(server);
    if (!connection) {
      throw new Error(`Server not registered: ${server}`);
    }

    if (connection.status !== 'connected') {
      throw new Error(`Server not connected: ${server}`);
    }

    const startTime = Date.now();

    try {
      const result = await connection.client.callTool(tool, args);
      const duration = Date.now() - startTime;

      log.info({ server, tool, duration }, 'Tool executed');

      return {
        server,
        tool,
        result,
        duration,
      };
    } catch (error) {
      log.error({ server, tool, error }, 'Tool execution failed');
      throw error;
    }
  }

  async executeToolMultiple(
    requests: Array<{ server: DataSource; tool: string; args?: Record<string, unknown> }>
  ): Promise<ToolExecutionResult[]> {
    const promises = requests.map((req) =>
      this.executeTool(req.server, req.tool, req.args || {})
        .catch((error) => ({
          server: req.server,
          tool: req.tool,
          result: {
            content: [{ type: 'text' as const, text: error.message }],
            isError: true,
          },
          duration: 0,
        }))
    );

    return Promise.all(promises);
  }

  // ==========================================================================
  // TOOL DISCOVERY
  // ==========================================================================

  getServerTools(name: DataSource): MCPToolDefinition[] {
    const connection = this.servers.get(name);
    return connection?.tools || [];
  }

  getAllTools(): Map<DataSource, MCPToolDefinition[]> {
    const result = new Map<DataSource, MCPToolDefinition[]>();
    for (const [name, connection] of this.servers) {
      result.set(name, connection.tools);
    }
    return result;
  }

  findTool(toolName: string): { server: DataSource; tool: MCPToolDefinition } | undefined {
    for (const [name, connection] of this.servers) {
      const tool = connection.tools.find((t) => t.name === toolName);
      if (tool) {
        return { server: name, tool };
      }
    }
    return undefined;
  }

  searchTools(query: string): Array<{ server: DataSource; tool: MCPToolDefinition }> {
    const results: Array<{ server: DataSource; tool: MCPToolDefinition }> = [];
    const lowerQuery = query.toLowerCase();

    for (const [name, connection] of this.servers) {
      for (const tool of connection.tools) {
        if (
          tool.name.toLowerCase().includes(lowerQuery) ||
          tool.description.toLowerCase().includes(lowerQuery)
        ) {
          results.push({ server: name, tool });
        }
      }
    }

    return results;
  }

  // ==========================================================================
  // HEALTH CHECKS
  // ==========================================================================

  private startHealthChecks(): void {
    if (this.healthCheckInterval) {
      return;
    }

    this.healthCheckInterval = setInterval(() => {
      this.performHealthChecks();
    }, this.healthCheckFrequency);

    // Run initial health check
    this.performHealthChecks();
  }

  private stopHealthChecks(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = undefined;
    }
  }

  private async performHealthChecks(): Promise<void> {
    for (const [name, connection] of this.servers) {
      if (connection.status !== 'connected') {
        continue;
      }

      const startTime = Date.now();

      try {
        const healthy = await connection.client.ping();
        const latency = Date.now() - startTime;

        connection.healthStatus = {
          server: name,
          status: healthy ? 'healthy' : 'unhealthy',
          latency,
          lastCheck: new Date().toISOString(),
        };
        connection.lastHealthCheck = new Date();

        log.debug({ name, latency, healthy }, 'Health check completed');
      } catch (error) {
        connection.healthStatus = {
          server: name,
          status: 'unhealthy',
          latency: Date.now() - startTime,
          lastCheck: new Date().toISOString(),
        };

        log.warn({ name, error }, 'Health check failed');
        this.emit('serverUnhealthy', name, error);
      }
    }
  }

  async checkHealth(name: DataSource): Promise<HealthStatus> {
    const connection = this.servers.get(name);
    if (!connection) {
      return {
        server: name,
        status: 'unhealthy',
        latency: 0,
        lastCheck: new Date().toISOString(),
      };
    }

    if (connection.status !== 'connected') {
      return {
        server: name,
        status: 'unhealthy',
        latency: 0,
        lastCheck: new Date().toISOString(),
      };
    }

    const startTime = Date.now();
    try {
      const healthy = await connection.client.ping();
      return {
        server: name,
        status: healthy ? 'healthy' : 'unhealthy',
        latency: Date.now() - startTime,
        lastCheck: new Date().toISOString(),
      };
    } catch {
      return {
        server: name,
        status: 'unhealthy',
        latency: Date.now() - startTime,
        lastCheck: new Date().toISOString(),
      };
    }
  }

  getHealthStatuses(): Map<DataSource, HealthStatus | undefined> {
    const result = new Map<DataSource, HealthStatus | undefined>();
    for (const [name, connection] of this.servers) {
      result.set(name, connection.healthStatus);
    }
    return result;
  }

  // ==========================================================================
  // STATUS & INFO
  // ==========================================================================

  getServerStatus(name: DataSource): ServerConnection | undefined {
    return this.servers.get(name);
  }

  getAllStatuses(): Map<DataSource, ServerConnection> {
    return new Map(this.servers);
  }

  getConnectedServers(): DataSource[] {
    return Array.from(this.servers.entries())
      .filter(([_, conn]) => conn.status === 'connected')
      .map(([name]) => name);
  }

  isServerConnected(name: DataSource): boolean {
    const connection = this.servers.get(name);
    return connection?.status === 'connected';
  }

  getServerCount(): { total: number; connected: number; error: number } {
    let connected = 0;
    let error = 0;

    for (const connection of this.servers.values()) {
      if (connection.status === 'connected') connected++;
      if (connection.status === 'error') error++;
    }

    return {
      total: this.servers.size,
      connected,
      error,
    };
  }
}

// Export singleton
export const serverManager = new MCPServerManager();

export default serverManager;

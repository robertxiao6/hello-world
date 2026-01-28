#!/usr/bin/env tsx
/**
 * Start all MCP servers for the Legal Research Agent
 */

import 'dotenv/config';
import { spawn, ChildProcess } from 'child_process';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, '..');

interface ServerConfig {
  name: string;
  script: string;
  env?: Record<string, string>;
}

const servers: ServerConfig[] = [
  { name: 'USPTO', script: 'dist/servers/uspto/index.js' },
  { name: 'Lens', script: 'dist/servers/lens/index.js' },
  { name: 'SEC', script: 'dist/servers/sec/index.js' },
  { name: 'CourtListener', script: 'dist/servers/courtlistener/index.js' },
  { name: 'OpenAlex', script: 'dist/servers/openalex/index.js' },
  { name: 'Federal Register', script: 'dist/servers/federal-register/index.js' },
  { name: 'Congress', script: 'dist/servers/congress/index.js' },
  { name: 'Microsoft Graph', script: 'dist/servers/microsoft-graph/index.js' },
  { name: 'Context', script: 'dist/servers/context/index.js' },
];

const processes: ChildProcess[] = [];

function startServer(config: ServerConfig): ChildProcess {
  const scriptPath = join(projectRoot, config.script);

  console.log(`Starting ${config.name} server...`);

  const proc = spawn('node', [scriptPath], {
    cwd: projectRoot,
    env: { ...process.env, ...config.env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  proc.stdout?.on('data', (data) => {
    console.log(`[${config.name}] ${data.toString().trim()}`);
  });

  proc.stderr?.on('data', (data) => {
    console.error(`[${config.name}] ${data.toString().trim()}`);
  });

  proc.on('error', (error) => {
    console.error(`[${config.name}] Error: ${error.message}`);
  });

  proc.on('exit', (code, signal) => {
    console.log(`[${config.name}] Exited with code ${code}, signal ${signal}`);
  });

  return proc;
}

function startAllServers(): void {
  console.log('Starting Legal Research Agent MCP Servers...\n');

  for (const server of servers) {
    const proc = startServer(server);
    processes.push(proc);
  }

  console.log(`\nStarted ${processes.length} servers\n`);
}

function stopAllServers(): void {
  console.log('\nStopping all servers...');

  for (const proc of processes) {
    if (!proc.killed) {
      proc.kill('SIGTERM');
    }
  }

  setTimeout(() => {
    for (const proc of processes) {
      if (!proc.killed) {
        proc.kill('SIGKILL');
      }
    }
    process.exit(0);
  }, 5000);
}

// Handle signals
process.on('SIGINT', stopAllServers);
process.on('SIGTERM', stopAllServers);

// Start servers
startAllServers();

// Keep process alive
process.stdin.resume();

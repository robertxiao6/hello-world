#!/usr/bin/env tsx
/**
 * Health check for Legal Research Agent MCP servers
 */

import 'dotenv/config';
import axios from 'axios';

interface HealthResult {
  server: string;
  status: 'healthy' | 'degraded' | 'unhealthy' | 'unconfigured';
  latency?: number;
  message?: string;
}

const healthChecks: Array<{
  name: string;
  check: () => Promise<HealthResult>;
}> = [
  {
    name: 'USPTO PatentsView API',
    check: async () => {
      const start = Date.now();
      try {
        await axios.get('https://api.patentsview.org/patents/query', {
          params: { q: '{"patent_number":"10000000"}', f: '["patent_number"]' },
          timeout: 10000,
        });
        return {
          server: 'USPTO',
          status: 'healthy',
          latency: Date.now() - start,
        };
      } catch (error) {
        return {
          server: 'USPTO',
          status: 'unhealthy',
          latency: Date.now() - start,
          message: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    },
  },
  {
    name: 'Lens.org API',
    check: async () => {
      const token = process.env.LENS_API_TOKEN;
      if (!token) {
        return { server: 'Lens', status: 'unconfigured', message: 'LENS_API_TOKEN not set' };
      }
      const start = Date.now();
      try {
        await axios.get('https://api.lens.org/patent/search', {
          headers: { Authorization: `Bearer ${token}` },
          params: { query: 'test', size: 1 },
          timeout: 10000,
        });
        return { server: 'Lens', status: 'healthy', latency: Date.now() - start };
      } catch (error) {
        return {
          server: 'Lens',
          status: 'unhealthy',
          latency: Date.now() - start,
          message: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    },
  },
  {
    name: 'SEC EDGAR API',
    check: async () => {
      const start = Date.now();
      try {
        await axios.get('https://data.sec.gov/files/company_tickers.json', {
          headers: { 'User-Agent': process.env.SEC_USER_AGENT || 'HealthCheck/1.0' },
          timeout: 10000,
        });
        return { server: 'SEC', status: 'healthy', latency: Date.now() - start };
      } catch (error) {
        return {
          server: 'SEC',
          status: 'unhealthy',
          latency: Date.now() - start,
          message: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    },
  },
  {
    name: 'CourtListener API',
    check: async () => {
      const start = Date.now();
      try {
        await axios.get('https://www.courtlistener.com/api/rest/v3/courts/', {
          params: { page_size: 1 },
          timeout: 10000,
        });
        return { server: 'CourtListener', status: 'healthy', latency: Date.now() - start };
      } catch (error) {
        return {
          server: 'CourtListener',
          status: 'unhealthy',
          latency: Date.now() - start,
          message: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    },
  },
  {
    name: 'OpenAlex API',
    check: async () => {
      const start = Date.now();
      try {
        await axios.get('https://api.openalex.org/works', {
          params: { per_page: 1, mailto: process.env.OPENALEX_EMAIL || 'test@test.com' },
          timeout: 10000,
        });
        return { server: 'OpenAlex', status: 'healthy', latency: Date.now() - start };
      } catch (error) {
        return {
          server: 'OpenAlex',
          status: 'unhealthy',
          latency: Date.now() - start,
          message: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    },
  },
  {
    name: 'Federal Register API',
    check: async () => {
      const start = Date.now();
      try {
        await axios.get('https://www.federalregister.gov/api/v1/documents.json', {
          params: { per_page: 1 },
          timeout: 10000,
        });
        return { server: 'Federal Register', status: 'healthy', latency: Date.now() - start };
      } catch (error) {
        return {
          server: 'Federal Register',
          status: 'unhealthy',
          latency: Date.now() - start,
          message: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    },
  },
  {
    name: 'Congress.gov API',
    check: async () => {
      const apiKey = process.env.CONGRESS_API_KEY;
      if (!apiKey) {
        return { server: 'Congress', status: 'unconfigured', message: 'CONGRESS_API_KEY not set' };
      }
      const start = Date.now();
      try {
        await axios.get('https://api.congress.gov/v3/bill', {
          params: { api_key: apiKey, limit: 1 },
          timeout: 10000,
        });
        return { server: 'Congress', status: 'healthy', latency: Date.now() - start };
      } catch (error) {
        return {
          server: 'Congress',
          status: 'unhealthy',
          latency: Date.now() - start,
          message: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    },
  },
  {
    name: 'Microsoft Graph API',
    check: async () => {
      const clientId = process.env.AZURE_CLIENT_ID;
      const clientSecret = process.env.AZURE_CLIENT_SECRET;
      const tenantId = process.env.AZURE_TENANT_ID;

      if (!clientId || !clientSecret || !tenantId) {
        return {
          server: 'Microsoft Graph',
          status: 'unconfigured',
          message: 'Azure AD credentials not configured',
        };
      }

      // Just check if the credentials are set, actual auth would require token
      return {
        server: 'Microsoft Graph',
        status: 'healthy',
        message: 'Credentials configured (auth not tested)',
      };
    },
  },
];

async function runHealthChecks(): Promise<void> {
  console.log('Legal Research Agent - Health Check\n');
  console.log('='.repeat(60));

  const results: HealthResult[] = [];

  for (const { name, check } of healthChecks) {
    console.log(`\nChecking ${name}...`);
    const result = await check();
    results.push(result);

    const statusEmoji = {
      healthy: '✅',
      degraded: '⚠️',
      unhealthy: '❌',
      unconfigured: '⚪',
    }[result.status];

    console.log(`${statusEmoji} ${result.server}: ${result.status}`);
    if (result.latency) {
      console.log(`   Latency: ${result.latency}ms`);
    }
    if (result.message) {
      console.log(`   Message: ${result.message}`);
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log('\nSummary:');

  const healthy = results.filter((r) => r.status === 'healthy').length;
  const degraded = results.filter((r) => r.status === 'degraded').length;
  const unhealthy = results.filter((r) => r.status === 'unhealthy').length;
  const unconfigured = results.filter((r) => r.status === 'unconfigured').length;

  console.log(`  ✅ Healthy: ${healthy}`);
  console.log(`  ⚠️  Degraded: ${degraded}`);
  console.log(`  ❌ Unhealthy: ${unhealthy}`);
  console.log(`  ⚪ Unconfigured: ${unconfigured}`);

  const exitCode = unhealthy > 0 ? 1 : 0;
  process.exit(exitCode);
}

runHealthChecks().catch((error) => {
  console.error('Health check failed:', error);
  process.exit(1);
});

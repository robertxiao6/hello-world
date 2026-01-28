/**
 * USPTO API Client - Handles communication with USPTO and PatentsView APIs
 */

import axios, { AxiosInstance, AxiosError } from 'axios';
import pRetry from 'p-retry';
import { logger } from '../../utils/logger.js';
import { rateLimiter } from '../../utils/rateLimiter.js';
import { cache, Cache } from '../../utils/cache.js';
import type {
  Patent,
  PatentApplication,
  ProsecutionHistory,
  PTABProceeding,
  PatentSearchParams,
  PTABSearchParams,
  PriorArtSearchParams,
  Inventor,
  Assignee,
  Claim,
  Classification,
  PatentCitation,
} from '../../types/patents.js';

const log = logger.child({ module: 'USPTOClient' });

export interface USPTOClientConfig {
  apiKey?: string;
  baseUrl?: string;
  patentsViewUrl?: string;
  timeout?: number;
}

export class USPTOClient {
  private client: AxiosInstance;
  private patentsViewClient: AxiosInstance;
  private apiKey?: string;

  constructor(config: USPTOClientConfig = {}) {
    this.apiKey = config.apiKey || process.env.USPTO_API_KEY;

    // Main USPTO API client
    this.client = axios.create({
      baseURL: config.baseUrl || 'https://developer.uspto.gov/ibd-api/v1',
      timeout: config.timeout || 30000,
      headers: {
        'Accept': 'application/json',
        ...(this.apiKey && { 'X-API-KEY': this.apiKey }),
      },
    });

    // PatentsView API client (free, no key required)
    this.patentsViewClient = axios.create({
      baseURL: config.patentsViewUrl || 'https://api.patentsview.org/patents',
      timeout: config.timeout || 30000,
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
    });

    this.setupInterceptors();
  }

  private setupInterceptors(): void {
    // Request interceptor for rate limiting
    this.client.interceptors.request.use(async (config) => {
      await rateLimiter.acquire('uspto');
      return config;
    });

    this.patentsViewClient.interceptors.request.use(async (config) => {
      await rateLimiter.acquire('uspto');
      return config;
    });

    // Response interceptor for logging
    const responseInterceptor = (response: any) => {
      log.debug({
        url: response.config.url,
        status: response.status,
      }, 'API response');
      return response;
    };

    const errorInterceptor = (error: AxiosError) => {
      log.error({
        url: error.config?.url,
        status: error.response?.status,
        message: error.message,
      }, 'API error');
      throw error;
    };

    this.client.interceptors.response.use(responseInterceptor, errorInterceptor);
    this.patentsViewClient.interceptors.response.use(responseInterceptor, errorInterceptor);
  }

  // ==========================================================================
  // PATENT SEARCH
  // ==========================================================================

  async searchPatents(params: PatentSearchParams): Promise<Patent[]> {
    const cacheKey = Cache.generateKey('uspto:search', params);
    const cached = await cache.get<Patent[]>(cacheKey);
    if (cached) return cached;

    const query = this.buildPatentsViewQuery(params);

    const result = await pRetry(
      async () => {
        const response = await this.patentsViewClient.post('/query', {
          q: query,
          f: [
            'patent_number',
            'patent_title',
            'patent_abstract',
            'patent_date',
            'patent_type',
            'inventor_first_name',
            'inventor_last_name',
            'inventor_city',
            'inventor_state',
            'inventor_country',
            'assignee_organization',
            'assignee_type',
            'cpc_section_id',
            'cpc_subsection_id',
            'citedby_patent_number',
          ],
          o: {
            page: 1,
            per_page: params.maxResults || 100,
          },
          s: [{ [this.getSortField(params.sortBy)]: params.sortBy === 'date' ? 'desc' : 'asc' }],
        });

        return response.data;
      },
      { retries: 3 }
    );

    const patents = this.parsePatentsViewResponse(result);
    await cache.set(cacheKey, patents, 3600); // Cache for 1 hour
    return patents;
  }

  async getPatent(patentNumber: string): Promise<Patent | null> {
    const cacheKey = `uspto:patent:${patentNumber}`;
    const cached = await cache.get<Patent>(cacheKey);
    if (cached) return cached;

    const normalized = this.normalizePatentNumber(patentNumber);

    const result = await pRetry(
      async () => {
        const response = await this.patentsViewClient.post('/query', {
          q: { patent_number: normalized },
          f: [
            'patent_number',
            'patent_title',
            'patent_abstract',
            'patent_date',
            'patent_firstnamed_inventor_id',
            'patent_type',
            'inventor_first_name',
            'inventor_last_name',
            'inventor_city',
            'inventor_state',
            'inventor_country',
            'assignee_organization',
            'assignee_type',
            'assignee_city',
            'assignee_state',
            'assignee_country',
            'cpc_section_id',
            'cpc_subsection_id',
            'cpc_group_id',
            'cpc_subgroup_id',
            'citedby_patent_number',
            'cited_patent_number',
          ],
          o: { page: 1, per_page: 1 },
        });

        return response.data;
      },
      { retries: 3 }
    );

    if (!result.patents || result.patents.length === 0) {
      return null;
    }

    const patent = this.parsePatentDetail(result.patents[0]);
    await cache.set(cacheKey, patent, 86400); // Cache for 24 hours
    return patent;
  }

  async getPatentClaims(patentNumber: string): Promise<Claim[]> {
    const cacheKey = `uspto:claims:${patentNumber}`;
    const cached = await cache.get<Claim[]>(cacheKey);
    if (cached) return cached;

    const normalized = this.normalizePatentNumber(patentNumber);

    const result = await pRetry(
      async () => {
        const response = await this.patentsViewClient.post('/query', {
          q: { patent_number: normalized },
          f: ['claim_text', 'claim_number', 'claim_dependent'],
          o: { page: 1, per_page: 100 },
        });
        return response.data;
      },
      { retries: 3 }
    );

    const claims: Claim[] = [];
    if (result.patents?.[0]?.claims) {
      for (const claim of result.patents[0].claims) {
        claims.push({
          number: claim.claim_number,
          text: claim.claim_text || '',
          type: claim.claim_dependent ? 'dependent' : 'independent',
          dependsOn: claim.claim_dependent ? [claim.claim_dependent] : undefined,
        });
      }
    }

    await cache.set(cacheKey, claims, 86400);
    return claims;
  }

  // ==========================================================================
  // PROSECUTION HISTORY
  // ==========================================================================

  async getProsecutionHistory(applicationNumber: string): Promise<ProsecutionHistory | null> {
    const cacheKey = `uspto:prosecution:${applicationNumber}`;
    const cached = await cache.get<ProsecutionHistory>(cacheKey);
    if (cached) return cached;

    const normalized = this.normalizeApplicationNumber(applicationNumber);

    try {
      // Use Patent Examination Data System (PEDS) API
      const result = await pRetry(
        async () => {
          const response = await this.client.get(`/application/publications`, {
            params: {
              applicationNumberText: normalized,
              rows: 100,
            },
          });
          return response.data;
        },
        { retries: 3 }
      );

      if (!result.results || result.results.length === 0) {
        return null;
      }

      const history = this.parseProsecutionHistory(result.results[0], normalized);
      await cache.set(cacheKey, history, 3600);
      return history;
    } catch (error) {
      log.error({ applicationNumber, error }, 'Failed to get prosecution history');
      return null;
    }
  }

  async getOfficeActions(applicationNumber: string): Promise<any[]> {
    const history = await this.getProsecutionHistory(applicationNumber);
    return history?.officeActions || [];
  }

  // ==========================================================================
  // PTAB
  // ==========================================================================

  async searchPTAB(params: PTABSearchParams): Promise<PTABProceeding[]> {
    const cacheKey = Cache.generateKey('uspto:ptab', params);
    const cached = await cache.get<PTABProceeding[]>(cacheKey);
    if (cached) return cached;

    try {
      const result = await pRetry(
        async () => {
          // PTAB API endpoint
          const response = await axios.get('https://developer.uspto.gov/ptab-api/proceedings', {
            params: {
              proceedingNumber: params.query,
              patentNumber: params.patentNumber,
              petitionerPartyName: params.petitioner,
              patentOwnerName: params.patentOwner,
              proceedingTypeCategory: params.proceedingType !== 'all' ? params.proceedingType : undefined,
              proceedingStatusCategory: params.status !== 'all' ? params.status : undefined,
              recordTotalQuantity: params.maxResults || 50,
            },
            headers: {
              'Accept': 'application/json',
            },
          });
          return response.data;
        },
        { retries: 3 }
      );

      const proceedings = this.parsePTABResponse(result);
      await cache.set(cacheKey, proceedings, 3600);
      return proceedings;
    } catch (error) {
      log.error({ params, error }, 'Failed to search PTAB');
      return [];
    }
  }

  async getPTABProceeding(proceedingNumber: string): Promise<PTABProceeding | null> {
    const cacheKey = `uspto:ptab:${proceedingNumber}`;
    const cached = await cache.get<PTABProceeding>(cacheKey);
    if (cached) return cached;

    try {
      const result = await pRetry(
        async () => {
          const response = await axios.get(`https://developer.uspto.gov/ptab-api/proceedings/${proceedingNumber}`, {
            headers: { 'Accept': 'application/json' },
          });
          return response.data;
        },
        { retries: 3 }
      );

      const proceeding = this.parsePTABProceeding(result);
      await cache.set(cacheKey, proceeding, 3600);
      return proceeding;
    } catch (error) {
      log.error({ proceedingNumber, error }, 'Failed to get PTAB proceeding');
      return null;
    }
  }

  // ==========================================================================
  // PRIOR ART
  // ==========================================================================

  async searchPriorArt(params: PriorArtSearchParams): Promise<Patent[]> {
    // Use semantic search on patent database
    const searchParams: PatentSearchParams = {
      query: params.claimText,
      maxResults: params.maxResults || 50,
      sortBy: 'relevance',
    };

    if (params.dateLimit) {
      searchParams.dateRange = { to: params.dateLimit };
    }

    return this.searchPatents(searchParams);
  }

  // ==========================================================================
  // ASSIGNMENTS
  // ==========================================================================

  async searchAssignments(params: {
    patentNumber?: string;
    assignee?: string;
    assignor?: string;
  }): Promise<any[]> {
    const cacheKey = Cache.generateKey('uspto:assignments', params);
    const cached = await cache.get<any[]>(cacheKey);
    if (cached) return cached;

    try {
      const result = await pRetry(
        async () => {
          const response = await axios.get('https://assignment-api.uspto.gov/patent/lookup', {
            params: {
              filter: params.patentNumber || params.assignee || params.assignor,
            },
          });
          return response.data;
        },
        { retries: 3 }
      );

      await cache.set(cacheKey, result, 3600);
      return result;
    } catch (error) {
      log.error({ params, error }, 'Failed to search assignments');
      return [];
    }
  }

  // ==========================================================================
  // CLASSIFICATIONS
  // ==========================================================================

  async searchCPC(query: string): Promise<Classification[]> {
    const cacheKey = `uspto:cpc:${query}`;
    const cached = await cache.get<Classification[]>(cacheKey);
    if (cached) return cached;

    try {
      // CPC classification lookup
      const classifications: Classification[] = [];
      // This would integrate with CPC classification API
      // For now return mock structure
      await cache.set(cacheKey, classifications, 86400);
      return classifications;
    } catch (error) {
      log.error({ query, error }, 'Failed to search CPC');
      return [];
    }
  }

  // ==========================================================================
  // HELPERS
  // ==========================================================================

  private buildPatentsViewQuery(params: PatentSearchParams): object {
    const conditions: object[] = [];

    if (params.query) {
      conditions.push({
        _or: [
          { _text_any: { patent_title: params.query } },
          { _text_any: { patent_abstract: params.query } },
        ],
      });
    }

    if (params.assignee) {
      conditions.push({ _text_any: { assignee_organization: params.assignee } });
    }

    if (params.inventor) {
      conditions.push({
        _or: [
          { _text_any: { inventor_first_name: params.inventor } },
          { _text_any: { inventor_last_name: params.inventor } },
        ],
      });
    }

    if (params.classification) {
      conditions.push({ cpc_group_id: params.classification });
    }

    if (params.dateRange?.from || params.dateRange?.to) {
      const dateCondition: any = {};
      if (params.dateRange.from) {
        dateCondition._gte = { patent_date: params.dateRange.from };
      }
      if (params.dateRange.to) {
        dateCondition._lte = { patent_date: params.dateRange.to };
      }
      conditions.push(dateCondition);
    }

    return conditions.length > 0 ? { _and: conditions } : { _gte: { patent_date: '1900-01-01' } };
  }

  private getSortField(sortBy?: string): string {
    switch (sortBy) {
      case 'date':
        return 'patent_date';
      case 'citations':
        return 'citedby_patent_count';
      default:
        return 'score';
    }
  }

  private parsePatentsViewResponse(data: any): Patent[] {
    if (!data.patents) return [];

    return data.patents.map((p: any) => this.parsePatentDetail(p));
  }

  private parsePatentDetail(p: any): Patent {
    const inventors: Inventor[] = [];
    if (p.inventors) {
      for (const inv of p.inventors) {
        inventors.push({
          name: `${inv.inventor_first_name || ''} ${inv.inventor_last_name || ''}`.trim(),
          firstName: inv.inventor_first_name,
          lastName: inv.inventor_last_name,
          city: inv.inventor_city,
          state: inv.inventor_state,
          country: inv.inventor_country,
        });
      }
    }

    const assignees: Assignee[] = [];
    if (p.assignees) {
      for (const asg of p.assignees) {
        assignees.push({
          name: asg.assignee_organization || '',
          type: this.mapAssigneeType(asg.assignee_type),
          city: asg.assignee_city,
          state: asg.assignee_state,
          country: asg.assignee_country,
        });
      }
    }

    const classifications: Classification[] = [];
    if (p.cpcs) {
      for (const cpc of p.cpcs) {
        classifications.push({
          system: 'CPC',
          code: `${cpc.cpc_section_id}${cpc.cpc_subsection_id}${cpc.cpc_group_id || ''}`,
          primary: cpc.cpc_sequence === '0',
        });
      }
    }

    const citations: PatentCitation[] = [];
    if (p.cited_patents) {
      for (const cite of p.cited_patents) {
        citations.push({
          type: 'patent',
          citedPatentNumber: cite.cited_patent_number,
        });
      }
    }

    return {
      patentNumber: p.patent_number,
      title: p.patent_title || '',
      abstract: p.patent_abstract,
      filingDate: p.patent_date,
      grantDate: p.patent_date,
      inventors,
      assignees,
      claims: [],
      classifications,
      citations,
      status: 'active',
      url: `https://patents.google.com/patent/US${p.patent_number}`,
    };
  }

  private mapAssigneeType(type: string): Assignee['type'] {
    const typeMap: Record<string, Assignee['type']> = {
      '1': 'company',
      '2': 'individual',
      '3': 'government',
      '4': 'university',
    };
    return typeMap[type] || 'company';
  }

  private parseProsecutionHistory(data: any, applicationNumber: string): ProsecutionHistory {
    return {
      applicationNumber,
      events: data.transactionHistory?.map((t: any) => ({
        date: t.transactionDate,
        code: t.transactionCode,
        description: t.transactionDescription,
      })) || [],
      officeActions: [],
      responses: [],
    };
  }

  private parsePTABResponse(data: any): PTABProceeding[] {
    if (!data.results) return [];

    return data.results.map((p: any) => this.parsePTABProceeding(p));
  }

  private parsePTABProceeding(p: any): PTABProceeding {
    return {
      proceedingNumber: p.proceedingNumber || '',
      type: p.proceedingTypeCategory as any || 'IPR',
      patentNumber: p.patentNumber || '',
      petitioner: p.petitionerPartyName || '',
      patentOwner: p.patentOwnerName || '',
      filingDate: p.accordedFilingDate || '',
      institutionDate: p.institutionDecisionDate,
      status: this.mapPTABStatus(p.proceedingStatusCategory),
      decisions: [],
      documents: [],
    };
  }

  private mapPTABStatus(status: string): PTABProceeding['status'] {
    const statusMap: Record<string, PTABProceeding['status']> = {
      'Pending': 'pending',
      'Instituted': 'instituted',
      'Settled': 'settled',
      'Terminated': 'terminated',
      'FWD Entered': 'final_written_decision',
    };
    return statusMap[status] || 'pending';
  }

  private normalizePatentNumber(num: string): string {
    return num.replace(/[^0-9]/g, '');
  }

  private normalizeApplicationNumber(num: string): string {
    return num.replace(/[^0-9]/g, '');
  }
}

export default USPTOClient;

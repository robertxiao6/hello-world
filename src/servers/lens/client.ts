/**
 * Lens.org API Client - Global patent search across 697K+ patents
 */

import axios, { AxiosInstance } from 'axios';
import pRetry from 'p-retry';
import { logger } from '../../utils/logger.js';
import { rateLimiter } from '../../utils/rateLimiter.js';
import { cache, Cache } from '../../utils/cache.js';
import type {
  LensPatent,
  PatentFamily,
  LensCitation,
  PatentJurisdiction,
} from '../../types/patents.js';

const log = logger.child({ module: 'LensClient' });

export interface LensClientConfig {
  apiToken?: string;
  baseUrl?: string;
  timeout?: number;
}

export interface LensSearchParams {
  query?: string;
  title?: string;
  abstract?: string;
  claims?: string;
  applicant?: string;
  inventor?: string;
  owner?: string;
  classification?: string;
  jurisdiction?: PatentJurisdiction[];
  dateRange?: {
    from?: string;
    to?: string;
  };
  dateField?: 'filing' | 'publication' | 'grant';
  legalStatus?: string;
  hasFullText?: boolean;
  maxResults?: number;
  offset?: number;
  sortBy?: 'relevance' | 'date_published' | 'date_filed' | 'citations';
  sortOrder?: 'asc' | 'desc';
}

export interface LensSearchResponse {
  total: number;
  results: LensPatent[];
  aggregations?: Record<string, any>;
}

export class LensClient {
  private client: AxiosInstance;
  private apiToken?: string;

  constructor(config: LensClientConfig = {}) {
    this.apiToken = config.apiToken || process.env.LENS_API_TOKEN;

    this.client = axios.create({
      baseURL: config.baseUrl || 'https://api.lens.org',
      timeout: config.timeout || 60000,
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        ...(this.apiToken && { 'Authorization': `Bearer ${this.apiToken}` }),
      },
    });

    // Rate limiting
    this.client.interceptors.request.use(async (config) => {
      await rateLimiter.acquire('lens');
      return config;
    });
  }

  // ==========================================================================
  // PATENT SEARCH
  // ==========================================================================

  async searchPatents(params: LensSearchParams): Promise<LensSearchResponse> {
    const cacheKey = Cache.generateKey('lens:search', params);
    const cached = await cache.get<LensSearchResponse>(cacheKey);
    if (cached) return cached;

    const query = this.buildQuery(params);

    const result = await pRetry(
      async () => {
        const response = await this.client.post('/patent/search', {
          query,
          size: params.maxResults || 100,
          from: params.offset || 0,
          sort: this.buildSort(params),
          include: [
            'lens_id',
            'jurisdiction',
            'doc_number',
            'kind',
            'title',
            'abstract',
            'claims',
            'filing_date',
            'publication_date',
            'grant_date',
            'applicants',
            'inventors',
            'owners',
            'classifications_cpc',
            'classifications_ipc',
            'cited_by',
            'references_cited',
            'families',
            'legal_status',
          ],
        });

        return response.data;
      },
      { retries: 3 }
    );

    const response = this.parseSearchResponse(result);
    await cache.set(cacheKey, response, 3600);
    return response;
  }

  async getPatent(lensId: string): Promise<LensPatent | null> {
    const cacheKey = `lens:patent:${lensId}`;
    const cached = await cache.get<LensPatent>(cacheKey);
    if (cached) return cached;

    try {
      const result = await pRetry(
        async () => {
          const response = await this.client.get(`/patent/${lensId}`);
          return response.data;
        },
        { retries: 3 }
      );

      const patent = this.parsePatent(result);
      await cache.set(cacheKey, patent, 86400);
      return patent;
    } catch (error) {
      log.error({ lensId, error }, 'Failed to get patent');
      return null;
    }
  }

  async getPatentByNumber(
    jurisdiction: PatentJurisdiction,
    docNumber: string,
    kind?: string
  ): Promise<LensPatent | null> {
    const results = await this.searchPatents({
      query: `jurisdiction:${jurisdiction} AND doc_number:${docNumber}${kind ? ` AND kind:${kind}` : ''}`,
      maxResults: 1,
    });

    return results.results[0] || null;
  }

  // ==========================================================================
  // PATENT FAMILIES
  // ==========================================================================

  async getPatentFamily(lensId: string): Promise<PatentFamily | null> {
    const cacheKey = `lens:family:${lensId}`;
    const cached = await cache.get<PatentFamily>(cacheKey);
    if (cached) return cached;

    try {
      const patent = await this.getPatent(lensId);
      if (!patent?.family) return null;

      // Get all family members
      const familyResults = await this.searchPatents({
        query: `family_id:${patent.family.familyId}`,
        maxResults: 500,
      });

      const family: PatentFamily = {
        familyId: patent.family.familyId,
        simpleFamily: familyResults.results
          .filter((p) => p.family?.familyId === patent.family?.familyId)
          .map((p) => p.lensId),
        extendedFamily: familyResults.results.map((p) => p.lensId),
        familySize: familyResults.total,
      };

      await cache.set(cacheKey, family, 86400);
      return family;
    } catch (error) {
      log.error({ lensId, error }, 'Failed to get patent family');
      return null;
    }
  }

  async searchPatentFamilies(params: LensSearchParams): Promise<{
    families: PatentFamily[];
    total: number;
  }> {
    const searchResults = await this.searchPatents({
      ...params,
      maxResults: params.maxResults || 50,
    });

    // Group by family
    const familyMap = new Map<string, PatentFamily>();

    for (const patent of searchResults.results) {
      if (patent.family?.familyId && !familyMap.has(patent.family.familyId)) {
        familyMap.set(patent.family.familyId, patent.family);
      }
    }

    return {
      families: Array.from(familyMap.values()),
      total: familyMap.size,
    };
  }

  // ==========================================================================
  // CITATIONS
  // ==========================================================================

  async getCitations(
    lensId: string,
    direction: 'cited' | 'citing' | 'both' = 'both'
  ): Promise<{ cited: LensCitation[]; citing: LensCitation[] }> {
    const patent = await this.getPatent(lensId);
    if (!patent) {
      return { cited: [], citing: [] };
    }

    return {
      cited: direction !== 'citing' ? patent.citations : [],
      citing: direction !== 'cited' ? patent.citedBy : [],
    };
  }

  async getCitationNetwork(
    lensId: string,
    depth: number = 2
  ): Promise<Map<string, { patent: LensPatent; level: number }>> {
    const network = new Map<string, { patent: LensPatent; level: number }>();
    const visited = new Set<string>();

    async function traverse(this: LensClient, id: string, level: number) {
      if (level > depth || visited.has(id)) return;
      visited.add(id);

      const patent = await this.getPatent(id);
      if (!patent) return;

      network.set(id, { patent, level });

      // Get citing patents at next level
      for (const citation of patent.citedBy.slice(0, 10)) {
        if (citation.lensId) {
          await traverse.call(this, citation.lensId, level + 1);
        }
      }
    }

    await traverse.call(this, lensId, 0);
    return network;
  }

  // ==========================================================================
  // LEGAL STATUS
  // ==========================================================================

  async getLegalStatus(lensId: string): Promise<any> {
    const patent = await this.getPatent(lensId);
    return patent?.legalStatus || null;
  }

  // ==========================================================================
  // ANALYTICS
  // ==========================================================================

  async getPatentAnalytics(params: {
    applicant?: string;
    classification?: string;
    jurisdiction?: PatentJurisdiction[];
    dateRange?: { from?: string; to?: string };
  }): Promise<any> {
    const cacheKey = Cache.generateKey('lens:analytics', params);
    const cached = await cache.get<any>(cacheKey);
    if (cached) return cached;

    const query = this.buildQuery(params);

    const result = await pRetry(
      async () => {
        const response = await this.client.post('/patent/search', {
          query,
          size: 0, // We only want aggregations
          aggregations: {
            by_year: {
              date_histogram: {
                field: 'publication_date',
                calendar_interval: 'year',
              },
            },
            by_jurisdiction: {
              terms: {
                field: 'jurisdiction',
                size: 20,
              },
            },
            by_classification: {
              terms: {
                field: 'classifications_cpc.symbol',
                size: 20,
              },
            },
            by_applicant: {
              terms: {
                field: 'applicants.name',
                size: 20,
              },
            },
          },
        });

        return response.data;
      },
      { retries: 3 }
    );

    await cache.set(cacheKey, result.aggregations, 3600);
    return result.aggregations;
  }

  // ==========================================================================
  // EXPORT
  // ==========================================================================

  async exportResults(
    params: LensSearchParams,
    format: 'json' | 'csv' | 'bibtex' = 'json'
  ): Promise<string> {
    const results = await this.searchPatents(params);

    switch (format) {
      case 'csv':
        return this.toCSV(results.results);
      case 'bibtex':
        return this.toBibTeX(results.results);
      default:
        return JSON.stringify(results.results, null, 2);
    }
  }

  // ==========================================================================
  // HELPERS
  // ==========================================================================

  private buildQuery(params: LensSearchParams): string {
    const conditions: string[] = [];

    if (params.query) {
      conditions.push(`(${params.query})`);
    }

    if (params.title) {
      conditions.push(`title:"${params.title}"`);
    }

    if (params.abstract) {
      conditions.push(`abstract:"${params.abstract}"`);
    }

    if (params.claims) {
      conditions.push(`claims:"${params.claims}"`);
    }

    if (params.applicant) {
      conditions.push(`applicants.name:"${params.applicant}"`);
    }

    if (params.inventor) {
      conditions.push(`inventors.name:"${params.inventor}"`);
    }

    if (params.owner) {
      conditions.push(`owners.name:"${params.owner}"`);
    }

    if (params.classification) {
      conditions.push(`(classifications_cpc.symbol:${params.classification}* OR classifications_ipc.symbol:${params.classification}*)`);
    }

    if (params.jurisdiction && params.jurisdiction.length > 0) {
      conditions.push(`jurisdiction:(${params.jurisdiction.join(' OR ')})`);
    }

    if (params.dateRange) {
      const field = params.dateField || 'publication';
      const dateField = `${field}_date`;
      if (params.dateRange.from) {
        conditions.push(`${dateField}:>=${params.dateRange.from}`);
      }
      if (params.dateRange.to) {
        conditions.push(`${dateField}:<=${params.dateRange.to}`);
      }
    }

    if (params.legalStatus) {
      conditions.push(`legal_status.patent_status:"${params.legalStatus}"`);
    }

    return conditions.length > 0 ? conditions.join(' AND ') : '*';
  }

  private buildSort(params: LensSearchParams): any[] {
    const sortField = {
      relevance: '_score',
      date_published: 'publication_date',
      date_filed: 'filing_date',
      citations: 'cited_by_count',
    }[params.sortBy || 'relevance'];

    return [{ [sortField]: params.sortOrder || 'desc' }];
  }

  private parseSearchResponse(data: any): LensSearchResponse {
    return {
      total: data.total || 0,
      results: (data.data || []).map((p: any) => this.parsePatent(p)),
      aggregations: data.aggregations,
    };
  }

  private parsePatent(p: any): LensPatent {
    return {
      lensId: p.lens_id,
      jurisdiction: p.jurisdiction,
      documentNumber: p.doc_number,
      kind: p.kind,
      title: p.title?.text || p.title || '',
      abstract: p.abstract?.text || p.abstract,
      claims: p.claims?.claims?.map((c: any) => c.text) || [],
      filingDate: p.filing_date,
      publicationDate: p.publication_date,
      grantDate: p.grant_date,
      applicants: (p.applicants || []).map((a: any) => a.name || a),
      inventors: (p.inventors || []).map((i: any) => i.name || i),
      owners: (p.owners || []).map((o: any) => o.name || o),
      classifications: [
        ...(p.classifications_cpc || []).map((c: any) => ({
          system: 'CPC' as const,
          symbol: c.symbol,
          description: c.description,
        })),
        ...(p.classifications_ipc || []).map((c: any) => ({
          system: 'IPC' as const,
          symbol: c.symbol,
          description: c.description,
        })),
      ],
      citations: (p.references_cited?.patents || []).map((c: any) => ({
        lensId: c.lens_id,
        documentNumber: c.doc_number,
        jurisdiction: c.jurisdiction,
        title: c.title,
        type: 'patent' as const,
      })),
      citedBy: (p.cited_by?.patents || []).map((c: any) => ({
        lensId: c.lens_id,
        documentNumber: c.doc_number,
        jurisdiction: c.jurisdiction,
        title: c.title,
        type: 'patent' as const,
      })),
      family: p.families?.simple_family ? {
        familyId: p.families.simple_family.family_id,
        simpleFamily: p.families.simple_family.members || [],
        extendedFamily: p.families.extended_family?.members || [],
        familySize: p.families.simple_family.size || 0,
      } : undefined,
      legalStatus: p.legal_status,
      fullTextUrl: p.full_text_url,
    };
  }

  private toCSV(patents: LensPatent[]): string {
    const headers = [
      'Lens ID',
      'Jurisdiction',
      'Document Number',
      'Title',
      'Filing Date',
      'Publication Date',
      'Applicants',
      'Inventors',
      'Classifications',
    ];

    const rows = patents.map((p) => [
      p.lensId,
      p.jurisdiction,
      p.documentNumber,
      `"${(p.title || '').replace(/"/g, '""')}"`,
      p.filingDate || '',
      p.publicationDate || '',
      `"${p.applicants.join('; ')}"`,
      `"${p.inventors.join('; ')}"`,
      `"${p.classifications.map((c) => c.symbol).join('; ')}"`,
    ]);

    return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  }

  private toBibTeX(patents: LensPatent[]): string {
    return patents.map((p) => `@patent{${p.lensId},
  title = {${p.title}},
  author = {${p.inventors.join(' and ')}},
  assignee = {${p.applicants.join(', ')}},
  number = {${p.jurisdiction}${p.documentNumber}${p.kind || ''}},
  year = {${p.publicationDate?.split('-')[0] || ''}},
  filing_date = {${p.filingDate || ''}},
}`).join('\n\n');
  }
}

export default LensClient;

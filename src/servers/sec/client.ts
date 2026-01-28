/**
 * SEC EDGAR API Client - Real-time SEC filings access
 */

import axios, { AxiosInstance } from 'axios';
import pRetry from 'p-retry';
import { logger } from '../../utils/logger.js';
import { rateLimiter } from '../../utils/rateLimiter.js';
import { cache, Cache } from '../../utils/cache.js';
import type {
  SECFiling,
  SECCompany,
  InsiderTransaction,
  XBRLData,
  CompanyFacts,
  FinancialMetrics,
  SECFilingSearchParams,
  InsiderTransactionSearchParams,
} from '../../types/filings.js';

const log = logger.child({ module: 'SECClient' });

export interface SECClientConfig {
  baseUrl?: string;
  userAgent?: string;
  timeout?: number;
}

export class SECClient {
  private client: AxiosInstance;
  private userAgent: string;

  constructor(config: SECClientConfig = {}) {
    this.userAgent = config.userAgent || process.env.SEC_USER_AGENT || 'LegalResearchAgent/1.0 (contact@example.com)';

    this.client = axios.create({
      baseURL: config.baseUrl || 'https://data.sec.gov',
      timeout: config.timeout || 30000,
      headers: {
        'Accept': 'application/json',
        'User-Agent': this.userAgent,
      },
    });

    // SEC has strict rate limits (10 requests/second)
    this.client.interceptors.request.use(async (config) => {
      await rateLimiter.acquire('sec');
      return config;
    });
  }

  // ==========================================================================
  // COMPANY SEARCH
  // ==========================================================================

  async searchCompany(query: string): Promise<SECCompany[]> {
    const cacheKey = `sec:company:search:${query}`;
    const cached = await cache.get<SECCompany[]>(cacheKey);
    if (cached) return cached;

    try {
      // Use company tickers endpoint
      const result = await pRetry(
        async () => {
          const response = await this.client.get('/files/company_tickers.json');
          return response.data;
        },
        { retries: 3 }
      );

      const lowerQuery = query.toLowerCase();
      const matches: SECCompany[] = [];

      for (const [_, company] of Object.entries(result) as [string, any][]) {
        if (
          company.title?.toLowerCase().includes(lowerQuery) ||
          company.ticker?.toLowerCase().includes(lowerQuery)
        ) {
          matches.push({
            cik: String(company.cik_str).padStart(10, '0'),
            name: company.title,
            tickers: company.ticker ? [company.ticker] : undefined,
          });
        }
        if (matches.length >= 20) break;
      }

      await cache.set(cacheKey, matches, 3600);
      return matches;
    } catch (error) {
      log.error({ query, error }, 'Failed to search company');
      return [];
    }
  }

  async getCompanyByCIK(cik: string): Promise<SECCompany | null> {
    const normalizedCik = cik.replace(/^0+/, '').padStart(10, '0');
    const cacheKey = `sec:company:${normalizedCik}`;
    const cached = await cache.get<SECCompany>(cacheKey);
    if (cached) return cached;

    try {
      const result = await pRetry(
        async () => {
          const response = await this.client.get(`/submissions/CIK${normalizedCik}.json`);
          return response.data;
        },
        { retries: 3 }
      );

      const company: SECCompany = {
        cik: normalizedCik,
        name: result.name,
        tickers: result.tickers,
        exchanges: result.exchanges,
        sic: result.sic,
        sicDescription: result.sicDescription,
        ein: result.ein,
        stateOfIncorporation: result.stateOfIncorporation,
        fiscalYearEnd: result.fiscalYearEnd,
        businessAddress: result.addresses?.business,
        mailingAddress: result.addresses?.mailing,
        formerNames: result.formerNames,
      };

      await cache.set(cacheKey, company, 86400);
      return company;
    } catch (error) {
      log.error({ cik, error }, 'Failed to get company');
      return null;
    }
  }

  async getCompanyByTicker(ticker: string): Promise<SECCompany | null> {
    const companies = await this.searchCompany(ticker);
    const exact = companies.find(
      (c) => c.tickers?.some((t) => t.toLowerCase() === ticker.toLowerCase())
    );
    return exact || companies[0] || null;
  }

  // ==========================================================================
  // FILING SEARCH
  // ==========================================================================

  async searchFilings(params: SECFilingSearchParams): Promise<SECFiling[]> {
    const cacheKey = Cache.generateKey('sec:filings', params);
    const cached = await cache.get<SECFiling[]>(cacheKey);
    if (cached) return cached;

    let cik: string | undefined;

    if (params.cik) {
      cik = params.cik.replace(/^0+/, '').padStart(10, '0');
    } else if (params.ticker) {
      const company = await this.getCompanyByTicker(params.ticker);
      cik = company?.cik;
    } else if (params.companyName) {
      const companies = await this.searchCompany(params.companyName);
      cik = companies[0]?.cik;
    }

    if (!cik) {
      return [];
    }

    try {
      const result = await pRetry(
        async () => {
          const response = await this.client.get(`/submissions/CIK${cik}.json`);
          return response.data;
        },
        { retries: 3 }
      );

      const filings = this.parseFilings(result, cik);

      // Filter by form types
      let filtered = filings;
      if (params.formTypes && params.formTypes.length > 0) {
        filtered = filings.filter((f) =>
          params.formTypes!.some((ft) => f.formType.includes(ft))
        );
      }

      // Filter by date range
      if (params.dateRange?.from) {
        filtered = filtered.filter((f) => f.filingDate >= params.dateRange!.from!);
      }
      if (params.dateRange?.to) {
        filtered = filtered.filter((f) => f.filingDate <= params.dateRange!.to!);
      }

      // Limit results
      filtered = filtered.slice(0, params.maxResults || 100);

      await cache.set(cacheKey, filtered, 1800); // 30 min cache
      return filtered;
    } catch (error) {
      log.error({ params, error }, 'Failed to search filings');
      return [];
    }
  }

  async getFiling(accessionNumber: string): Promise<SECFiling | null> {
    const cacheKey = `sec:filing:${accessionNumber}`;
    const cached = await cache.get<SECFiling>(cacheKey);
    if (cached) return cached;

    // Accession number format: 0000000000-00-000000
    const parts = accessionNumber.split('-');
    if (parts.length !== 3) return null;

    const cik = parts[0].padStart(10, '0');

    try {
      const company = await this.getCompanyByCIK(cik);
      if (!company) return null;

      const filings = await this.searchFilings({ cik });
      const filing = filings.find((f) => f.accessionNumber === accessionNumber);

      if (filing) {
        await cache.set(cacheKey, filing, 86400);
      }

      return filing || null;
    } catch (error) {
      log.error({ accessionNumber, error }, 'Failed to get filing');
      return null;
    }
  }

  // ==========================================================================
  // SPECIFIC FORM TYPES
  // ==========================================================================

  async get10K(cikOrTicker: string, year?: number): Promise<SECFiling | null> {
    const filings = await this.searchFilings({
      cik: cikOrTicker.match(/^\d+$/) ? cikOrTicker : undefined,
      ticker: !cikOrTicker.match(/^\d+$/) ? cikOrTicker : undefined,
      formTypes: ['10-K'],
      maxResults: 10,
    });

    if (year) {
      return filings.find((f) => f.filingDate.startsWith(String(year))) || filings[0] || null;
    }

    return filings[0] || null;
  }

  async get10Q(cikOrTicker: string, quarter?: string): Promise<SECFiling[]> {
    const filings = await this.searchFilings({
      cik: cikOrTicker.match(/^\d+$/) ? cikOrTicker : undefined,
      ticker: !cikOrTicker.match(/^\d+$/) ? cikOrTicker : undefined,
      formTypes: ['10-Q'],
      maxResults: 20,
    });

    if (quarter) {
      return filings.filter((f) => f.reportDate?.includes(quarter));
    }

    return filings;
  }

  async get8K(cikOrTicker: string, maxResults = 20): Promise<SECFiling[]> {
    return this.searchFilings({
      cik: cikOrTicker.match(/^\d+$/) ? cikOrTicker : undefined,
      ticker: !cikOrTicker.match(/^\d+$/) ? cikOrTicker : undefined,
      formTypes: ['8-K'],
      maxResults,
    });
  }

  // ==========================================================================
  // INSIDER TRANSACTIONS
  // ==========================================================================

  async getInsiderTransactions(params: InsiderTransactionSearchParams): Promise<InsiderTransaction[]> {
    const cacheKey = Cache.generateKey('sec:insider', params);
    const cached = await cache.get<InsiderTransaction[]>(cacheKey);
    if (cached) return cached;

    let cik: string | undefined;

    if (params.cik) {
      cik = params.cik.replace(/^0+/, '').padStart(10, '0');
    } else if (params.ticker) {
      const company = await this.getCompanyByTicker(params.ticker);
      cik = company?.cik;
    }

    if (!cik) return [];

    try {
      // Get Form 4 filings
      const filings = await this.searchFilings({
        cik,
        formTypes: ['Form 4', '4'],
        dateRange: params.dateRange,
        maxResults: params.maxResults || 100,
      });

      // Parse insider transactions from filings
      const transactions: InsiderTransaction[] = filings.map((f) => ({
        accessionNumber: f.accessionNumber,
        filingDate: f.filingDate,
        reportingOwner: {
          cik: '',
          name: '',
          isDirector: false,
          isOfficer: false,
          isTenPercentOwner: false,
          isOther: false,
        },
        issuer: {
          cik,
          name: f.companyName,
        },
        transactions: [],
      }));

      await cache.set(cacheKey, transactions, 1800);
      return transactions;
    } catch (error) {
      log.error({ params, error }, 'Failed to get insider transactions');
      return [];
    }
  }

  // ==========================================================================
  // XBRL DATA
  // ==========================================================================

  async getCompanyFacts(cikOrTicker: string): Promise<CompanyFacts | null> {
    let cik: string;

    if (cikOrTicker.match(/^\d+$/)) {
      cik = cikOrTicker.replace(/^0+/, '').padStart(10, '0');
    } else {
      const company = await this.getCompanyByTicker(cikOrTicker);
      if (!company) return null;
      cik = company.cik;
    }

    const cacheKey = `sec:facts:${cik}`;
    const cached = await cache.get<CompanyFacts>(cacheKey);
    if (cached) return cached;

    try {
      const result = await pRetry(
        async () => {
          const response = await this.client.get(`/api/xbrl/companyfacts/CIK${cik}.json`);
          return response.data;
        },
        { retries: 3 }
      );

      const facts: CompanyFacts = {
        cik,
        entityName: result.entityName,
        facts: result.facts,
      };

      await cache.set(cacheKey, facts, 3600);
      return facts;
    } catch (error) {
      log.error({ cik, error }, 'Failed to get company facts');
      return null;
    }
  }

  async extractXBRL(
    cikOrTicker: string,
    concepts: string[]
  ): Promise<XBRLData | null> {
    const facts = await this.getCompanyFacts(cikOrTicker);
    if (!facts) return null;

    const extractedFacts: any[] = [];

    for (const taxonomy of Object.keys(facts.facts)) {
      for (const concept of concepts) {
        const conceptData = facts.facts[taxonomy]?.[concept];
        if (conceptData) {
          for (const [unit, values] of Object.entries(conceptData.units || {})) {
            for (const value of values as any[]) {
              extractedFacts.push({
                taxonomy,
                concept,
                label: conceptData.label,
                value: value.val,
                unit,
                startDate: value.start,
                endDate: value.end,
                filingDate: value.filed,
                form: value.form,
              });
            }
          }
        }
      }
    }

    return {
      accessionNumber: '',
      cik: facts.cik,
      companyName: facts.entityName,
      formType: '',
      filingDate: '',
      facts: extractedFacts,
    };
  }

  async getFinancialMetrics(cikOrTicker: string): Promise<FinancialMetrics | null> {
    const facts = await this.getCompanyFacts(cikOrTicker);
    if (!facts) return null;

    // Extract common financial metrics
    const usGaap = facts.facts['us-gaap'] || {};

    const getLatestValue = (concept: string): number | undefined => {
      const data = usGaap[concept];
      if (!data?.units?.USD) return undefined;
      const values = data.units.USD as any[];
      const annual = values.filter((v) => v.form === '10-K');
      if (annual.length > 0) {
        return annual[annual.length - 1].val;
      }
      return values[values.length - 1]?.val;
    };

    return {
      cik: facts.cik,
      companyName: facts.entityName,
      period: 'Annual',
      formType: '10-K',
      filingDate: '',
      metrics: {
        revenue: getLatestValue('Revenues') || getLatestValue('RevenueFromContractWithCustomerExcludingAssessedTax'),
        netIncome: getLatestValue('NetIncomeLoss'),
        totalAssets: getLatestValue('Assets'),
        totalLiabilities: getLatestValue('Liabilities'),
        totalEquity: getLatestValue('StockholdersEquity'),
        cash: getLatestValue('CashAndCashEquivalentsAtCarryingValue'),
        operatingCashFlow: getLatestValue('NetCashProvidedByUsedInOperatingActivities'),
        eps: getLatestValue('EarningsPerShareBasic'),
        epsDiluted: getLatestValue('EarningsPerShareDiluted'),
      },
    };
  }

  // ==========================================================================
  // FULL-TEXT SEARCH
  // ==========================================================================

  async fullTextSearch(query: string, formTypes?: string[], maxResults = 50): Promise<SECFiling[]> {
    // SEC EDGAR full-text search
    const cacheKey = Cache.generateKey('sec:fulltext', { query, formTypes });
    const cached = await cache.get<SECFiling[]>(cacheKey);
    if (cached) return cached;

    try {
      const result = await pRetry(
        async () => {
          const response = await axios.get('https://efts.sec.gov/LATEST/search-index', {
            params: {
              q: query,
              forms: formTypes?.join(','),
              dateRange: 'custom',
              startdt: '2020-01-01',
              enddt: new Date().toISOString().split('T')[0],
            },
            headers: {
              'User-Agent': this.userAgent,
            },
          });
          return response.data;
        },
        { retries: 3 }
      );

      const filings: SECFiling[] = (result.hits?.hits || [])
        .slice(0, maxResults)
        .map((hit: any) => ({
          accessionNumber: hit._source?.adsh || '',
          cik: hit._source?.ciks?.[0] || '',
          companyName: hit._source?.display_names?.[0] || '',
          formType: hit._source?.form || '',
          filingDate: hit._source?.file_date || '',
          acceptanceDateTime: hit._source?.file_date || '',
          isXBRL: false,
          documents: [],
          url: `https://www.sec.gov/Archives/edgar/data/${hit._source?.ciks?.[0]}/${hit._source?.adsh?.replace(/-/g, '')}`,
        }));

      await cache.set(cacheKey, filings, 1800);
      return filings;
    } catch (error) {
      log.error({ query, error }, 'Full-text search failed');
      return [];
    }
  }

  // ==========================================================================
  // HELPERS
  // ==========================================================================

  private parseFilings(data: any, cik: string): SECFiling[] {
    const recent = data.filings?.recent;
    if (!recent) return [];

    const filings: SECFiling[] = [];

    for (let i = 0; i < (recent.accessionNumber?.length || 0); i++) {
      const accessionNumber = recent.accessionNumber[i];
      const formType = recent.form[i];
      const filingDate = recent.filingDate[i];

      filings.push({
        accessionNumber,
        cik,
        companyName: data.name,
        formType,
        filingDate,
        acceptanceDateTime: recent.acceptanceDateTime?.[i] || filingDate,
        reportDate: recent.reportDate?.[i],
        fileNumber: recent.fileNumber?.[i],
        filmNumber: recent.filmNumber?.[i],
        items: recent.items?.[i]?.split(',').filter(Boolean),
        size: recent.size?.[i],
        isXBRL: recent.isXBRL?.[i] === 1,
        primaryDocument: recent.primaryDocument?.[i],
        primaryDocDescription: recent.primaryDocDescription?.[i],
        documents: [],
        url: `https://www.sec.gov/Archives/edgar/data/${cik.replace(/^0+/, '')}/${accessionNumber.replace(/-/g, '')}`,
      });
    }

    return filings;
  }
}

export default SECClient;

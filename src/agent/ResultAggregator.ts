/**
 * Result Aggregator - Combines and ranks results from multiple MCP servers
 */

import { randomUUID } from 'crypto';
import type {
  AggregatedResult,
  SourceResult,
  SearchResult,
  CrossReference,
  DataSource,
  ResearchContext,
} from '../types/index.js';
import { logger } from '../utils/logger.js';

const log = logger.child({ module: 'ResultAggregator' });

export class ResultAggregator {
  async aggregate(
    sourceResults: Map<DataSource, any>,
    query: string,
    context?: ResearchContext
  ): Promise<AggregatedResult> {
    const startTime = Date.now();
    const results: SourceResult[] = [];
    const allSearchResults: SearchResult[] = [];

    // Process each source's results
    for (const [source, rawResult] of sourceResults) {
      const sourceResult = this.processSourceResult(source, rawResult);
      results.push(sourceResult);
      allSearchResults.push(...sourceResult.results);
    }

    // Deduplicate results
    const deduped = this.deduplicateResults(allSearchResults);

    // Find cross-references
    const crossReferences = this.findCrossReferences(deduped);

    // Rank results
    const ranked = this.rankResults(deduped, query, context);

    // Generate summary if we have results
    const summary = ranked.length > 0
      ? this.generateSummary(ranked, results)
      : undefined;

    const aggregated: AggregatedResult = {
      id: randomUUID(),
      query,
      timestamp: new Date().toISOString(),
      results,
      summary,
      crossReferences,
      totalResults: ranked.length,
      processingTime: Date.now() - startTime,
    };

    log.info({
      query,
      sources: results.length,
      totalResults: ranked.length,
      crossReferences: crossReferences.length,
    }, 'Results aggregated');

    return aggregated;
  }

  private processSourceResult(source: DataSource, rawResult: any): SourceResult {
    const startTime = Date.now();

    if (!rawResult || rawResult.error) {
      return {
        source,
        success: false,
        results: [],
        error: rawResult?.error || 'No results',
        metadata: {
          totalAvailable: 0,
          returned: 0,
          processingTime: Date.now() - startTime,
        },
      };
    }

    // Parse results based on source format
    const parsedResults = this.parseResults(source, rawResult);

    return {
      source,
      success: true,
      results: parsedResults,
      metadata: {
        totalAvailable: rawResult.total || parsedResults.length,
        returned: parsedResults.length,
        processingTime: Date.now() - startTime,
      },
    };
  }

  private parseResults(source: DataSource, rawResult: any): SearchResult[] {
    const results: SearchResult[] = [];

    // Handle MCP tool result format
    const data = rawResult?.result?.content?.[0]?.text
      ? JSON.parse(rawResult.result.content[0].text)
      : rawResult;

    // Extract results array based on source
    const items = this.extractItems(source, data);

    for (const item of items) {
      const result = this.mapToSearchResult(source, item);
      if (result) {
        results.push(result);
      }
    }

    return results;
  }

  private extractItems(source: DataSource, data: any): any[] {
    if (!data) return [];

    // Common patterns for different sources
    if (Array.isArray(data)) return data;
    if (data.results) return data.results;
    if (data.patents) return data.patents;
    if (data.filings) return data.filings;
    if (data.value) return data.value;
    if (data.data) return Array.isArray(data.data) ? data.data : [data.data];

    return [];
  }

  private mapToSearchResult(source: DataSource, item: any): SearchResult | null {
    if (!item) return null;

    const baseResult: Partial<SearchResult> = {
      source,
      metadata: {},
    };

    switch (source) {
      case 'uspto':
        return {
          ...baseResult,
          id: item.patentNumber || item.patent_number || '',
          type: 'patent',
          title: item.title || item.patent_title || '',
          snippet: item.abstract || item.patent_abstract,
          date: item.grantDate || item.patent_date,
          url: item.url || `https://patents.google.com/patent/US${item.patentNumber}`,
          metadata: {
            inventors: item.inventors,
            assignees: item.assignees,
            classifications: item.classifications,
          },
        } as SearchResult;

      case 'lens':
        return {
          ...baseResult,
          id: item.lensId || item.lens_id || '',
          type: 'patent',
          title: item.title || '',
          snippet: item.abstract,
          date: item.publicationDate || item.publication_date,
          url: `https://www.lens.org/lens/patent/${item.lensId}`,
          metadata: {
            jurisdiction: item.jurisdiction,
            applicants: item.applicants,
            family: item.family,
          },
        } as SearchResult;

      case 'sec':
        return {
          ...baseResult,
          id: item.accessionNumber || item.accession_number || '',
          type: 'sec_filing',
          title: `${item.formType || item.form} - ${item.companyName || item.company}`,
          snippet: item.primaryDocDescription,
          date: item.filingDate || item.filing_date,
          url: item.url,
          metadata: {
            cik: item.cik,
            formType: item.formType,
          },
        } as SearchResult;

      case 'courtlistener':
        return {
          ...baseResult,
          id: item.id || '',
          type: item.type === 'opinion' ? 'court_opinion' : 'court_case',
          title: item.caseName || item.case_name || '',
          snippet: item.snippet || item.summary,
          date: item.dateFiled || item.date_filed,
          url: `https://www.courtlistener.com${item.absolute_url || ''}`,
          metadata: {
            court: item.court,
            docketNumber: item.docketNumber,
          },
        } as SearchResult;

      case 'openalex':
        return {
          ...baseResult,
          id: item.id || '',
          type: 'academic_paper',
          title: item.title || item.display_name || '',
          snippet: item.abstract,
          date: item.publication_date || item.publicationDate,
          url: item.doi ? `https://doi.org/${item.doi}` : undefined,
          relevanceScore: item.relevance_score,
          metadata: {
            authors: item.authorships?.map((a: any) => a.author?.display_name),
            citedByCount: item.cited_by_count,
            openAccess: item.open_access?.is_oa,
          },
        } as SearchResult;

      case 'federal_register':
        return {
          ...baseResult,
          id: item.documentNumber || item.document_number || '',
          type: item.type === 'PRESDOCU' ? 'executive_order' : 'regulation',
          title: item.title || '',
          snippet: item.abstract,
          date: item.publicationDate || item.publication_date,
          url: item.htmlUrl || item.html_url,
          metadata: {
            agencies: item.agencies,
            documentType: item.type,
          },
        } as SearchResult;

      case 'congress':
        return {
          ...baseResult,
          id: `${item.type || 'bill'}-${item.number}`,
          type: 'bill',
          title: item.title || '',
          snippet: item.latestAction?.text,
          date: item.introducedDate || item.updateDate,
          url: item.url,
          metadata: {
            congress: item.congress,
            sponsors: item.sponsors,
          },
        } as SearchResult;

      case 'microsoft_graph':
        const msgType = item['@odata.type'] || '';
        return {
          ...baseResult,
          id: item.id || '',
          type: msgType.includes('message') ? 'email' :
                msgType.includes('event') ? 'meeting' :
                msgType.includes('driveItem') ? 'document' :
                msgType.includes('chatMessage') ? 'teams_message' : 'document',
          title: item.subject || item.name || item.displayName || '',
          snippet: item.bodyPreview || item.summary,
          date: item.receivedDateTime || item.createdDateTime,
          url: item.webLink || item.webUrl,
          metadata: {
            from: item.from,
            to: item.toRecipients,
          },
        } as SearchResult;

      default:
        return {
          ...baseResult,
          id: item.id || randomUUID(),
          type: 'patent',
          title: item.title || item.name || '',
          snippet: item.description || item.summary,
          date: item.date,
          metadata: item,
        } as SearchResult;
    }
  }

  private deduplicateResults(results: SearchResult[]): SearchResult[] {
    const seen = new Map<string, SearchResult>();

    for (const result of results) {
      const key = this.getDeduplicationKey(result);
      const existing = seen.get(key);

      if (!existing) {
        seen.set(key, result);
      } else {
        // Merge metadata from duplicate
        existing.metadata = { ...existing.metadata, ...result.metadata };
      }
    }

    return Array.from(seen.values());
  }

  private getDeduplicationKey(result: SearchResult): string {
    // Use different keys based on result type
    switch (result.type) {
      case 'patent':
      case 'patent_application':
        // Normalize patent numbers
        const patentNum = result.id.replace(/[^0-9]/g, '');
        return `patent:${patentNum}`;

      case 'academic_paper':
        // Use DOI if available
        if (result.metadata?.doi) {
          return `doi:${result.metadata.doi}`;
        }
        return `paper:${result.title.toLowerCase().slice(0, 50)}`;

      default:
        return `${result.type}:${result.id}`;
    }
  }

  private findCrossReferences(results: SearchResult[]): CrossReference[] {
    const crossRefs: CrossReference[] = [];

    // Find patents that cite academic papers
    const patents = results.filter((r) => r.type === 'patent');
    const papers = results.filter((r) => r.type === 'academic_paper');

    // Find companies mentioned in both SEC filings and court cases
    const filings = results.filter((r) => r.type === 'sec_filing');
    const cases = results.filter((r) => r.type === 'court_case');

    // Simple cross-reference by company name
    for (const filing of filings) {
      for (const caseResult of cases) {
        const companyName = filing.metadata?.companyName?.toLowerCase();
        const caseName = caseResult.title.toLowerCase();

        if (companyName && caseName.includes(companyName.split(' ')[0])) {
          crossRefs.push({
            sourceA: {
              source: 'sec',
              id: filing.id,
              type: 'sec_filing',
            },
            sourceB: {
              source: 'courtlistener',
              id: caseResult.id,
              type: 'court_case',
            },
            relationship: 'company_involved',
            confidence: 0.7,
          });
        }
      }
    }

    return crossRefs;
  }

  private rankResults(
    results: SearchResult[],
    query: string,
    context?: ResearchContext
  ): SearchResult[] {
    // Calculate relevance scores
    const scored = results.map((result) => {
      let score = result.relevanceScore || 0.5;

      // Boost for title match
      if (result.title.toLowerCase().includes(query.toLowerCase())) {
        score += 0.3;
      }

      // Boost for recent results
      if (result.date) {
        const age = Date.now() - new Date(result.date).getTime();
        const ageYears = age / (365 * 24 * 60 * 60 * 1000);
        score += Math.max(0, 0.2 - ageYears * 0.02);
      }

      // Boost based on context focus
      if (context?.focus?.type) {
        const typeMatch: Record<string, string[]> = {
          patent: ['patent', 'patent_application', 'ptab_decision'],
          litigation: ['court_case', 'court_opinion'],
          regulatory: ['regulation', 'executive_order'],
          academic: ['academic_paper'],
          corporate: ['sec_filing'],
        };
        if (typeMatch[context.focus.type]?.includes(result.type)) {
          score += 0.2;
        }
      }

      return { ...result, relevanceScore: Math.min(1, score) };
    });

    // Sort by score
    return scored.sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0));
  }

  private generateSummary(results: SearchResult[], sourceResults: SourceResult[]): string {
    const typeCount = new Map<string, number>();
    for (const result of results) {
      typeCount.set(result.type, (typeCount.get(result.type) || 0) + 1);
    }

    const successfulSources = sourceResults.filter((s) => s.success).map((s) => s.source);

    const parts = [
      `Found ${results.length} results from ${successfulSources.length} sources.`,
    ];

    const typeSummary = Array.from(typeCount.entries())
      .map(([type, count]) => `${count} ${type.replace('_', ' ')}${count > 1 ? 's' : ''}`)
      .join(', ');

    if (typeSummary) {
      parts.push(`Results include: ${typeSummary}.`);
    }

    return parts.join(' ');
  }
}

export default ResultAggregator;

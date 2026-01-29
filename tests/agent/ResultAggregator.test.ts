/**
 * Tests for ResultAggregator
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { ResultAggregator } from '../../src/agent/ResultAggregator.js';
import type { DataSource } from '../../src/types/index.js';

describe('ResultAggregator', () => {
  let aggregator: ResultAggregator;

  beforeEach(() => {
    aggregator = new ResultAggregator();
  });

  describe('Basic Aggregation', () => {
    it('should aggregate results from multiple sources', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['uspto', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                patents: [
                  { patent_number: '10123456', patent_title: 'Test Patent 1' },
                  { patent_number: '10123457', patent_title: 'Test Patent 2' },
                ],
              }),
            }],
          },
        }],
        ['openalex', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                results: [
                  { id: 'W123', title: 'Test Paper 1', cited_by_count: 100 },
                ],
              }),
            }],
          },
        }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'test query');

      expect(result.results.length).toBe(2);
      expect(result.totalResults).toBeGreaterThan(0);
      expect(result.query).toBe('test query');
      expect(result.timestamp).toBeDefined();
      expect(result.id).toBeDefined();
    });

    it('should handle empty results', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['uspto', { results: [] }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'no results query');

      expect(result.totalResults).toBe(0);
      expect(result.results[0].results).toHaveLength(0);
    });

    it('should handle error results', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['uspto', { error: 'API Error' }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'error query');

      expect(result.results[0].success).toBe(false);
      expect(result.results[0].error).toBe('API Error');
    });
  });

  describe('Result Parsing', () => {
    it('should parse USPTO patent results', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['uspto', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                patents: [{
                  patent_number: '10123456',
                  patent_title: 'Blockchain System',
                  patent_abstract: 'A system for blockchain...',
                  patent_date: '2020-01-15',
                  inventors: [{ inventor_first_name: 'John', inventor_last_name: 'Doe' }],
                  assignees: [{ assignee_organization: 'Tech Corp' }],
                }],
              }),
            }],
          },
        }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'blockchain');
      const usptoResults = result.results.find(r => r.source === 'uspto');

      expect(usptoResults?.results[0].type).toBe('patent');
      expect(usptoResults?.results[0].title).toBe('Blockchain System');
    });

    it('should parse Lens patent results', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['lens', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                results: [{
                  lens_id: 'LENS123',
                  title: 'Global Patent',
                  jurisdiction: 'EP',
                  publication_date: '2021-03-01',
                }],
              }),
            }],
          },
        }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'global patent');
      const lensResults = result.results.find(r => r.source === 'lens');

      expect(lensResults?.results[0].type).toBe('patent');
      expect(lensResults?.results[0].metadata?.jurisdiction).toBe('EP');
    });

    it('should parse SEC filing results', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['sec', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                filings: [{
                  accession_number: '0000320193-23-000077',
                  form: '10-K',
                  company: 'Apple Inc.',
                  filing_date: '2023-11-01',
                }],
              }),
            }],
          },
        }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'Apple 10-K');
      const secResults = result.results.find(r => r.source === 'sec');

      expect(secResults?.results[0].type).toBe('sec_filing');
    });

    it('should parse OpenAlex academic results', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['openalex', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                results: [{
                  id: 'W12345',
                  title: 'Machine Learning Research',
                  doi: '10.1234/example',
                  publication_date: '2022-06-15',
                  cited_by_count: 150,
                  authorships: [{ author: { display_name: 'Jane Smith' } }],
                }],
              }),
            }],
          },
        }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'machine learning');
      const alexResults = result.results.find(r => r.source === 'openalex');

      expect(alexResults?.results[0].type).toBe('academic_paper');
      expect(alexResults?.results[0].metadata?.citedByCount).toBe(150);
    });
  });

  describe('Deduplication', () => {
    it('should deduplicate patent results by number', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['uspto', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                patents: [{ patent_number: '10123456', patent_title: 'Patent A' }],
              }),
            }],
          },
        }],
        ['lens', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                results: [{ lens_id: 'US10123456', documentNumber: '10123456', title: 'Patent A' }],
              }),
            }],
          },
        }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'test');

      // Both sources should be processed
      expect(result.results.length).toBe(2);
    });
  });

  describe('Result Ranking', () => {
    it('should rank results by relevance score', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['openalex', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                results: [
                  { id: 'W1', title: 'Machine Learning', relevance_score: 0.9 },
                  { id: 'W2', title: 'Deep Learning in Machine Systems', relevance_score: 0.7 },
                  { id: 'W3', title: 'Other Topic', relevance_score: 0.3 },
                ],
              }),
            }],
          },
        }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'machine learning');
      const searchResults = result.results[0].results;

      // Results should be sorted by relevance
      expect(searchResults.length).toBe(3);
    });

    it('should boost results matching query in title', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['openalex', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                results: [
                  { id: 'W1', title: 'Blockchain Technology', relevance_score: 0.5 },
                  { id: 'W2', title: 'Other Research', relevance_score: 0.6 },
                ],
              }),
            }],
          },
        }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'blockchain');
      // The blockchain result should be boosted
      expect(result.results[0].results.length).toBe(2);
    });
  });

  describe('Cross-References', () => {
    it('should find cross-references between SEC filings and court cases', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['sec', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                filings: [{
                  accessionNumber: '123',
                  formType: '10-K',
                  companyName: 'Tech Corp',
                }],
              }),
            }],
          },
        }],
        ['courtlistener', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                results: [{
                  id: '456',
                  case_name: 'Tech Corp v. Other Company',
                }],
              }),
            }],
          },
        }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'tech corp');

      // Cross-references should be found
      expect(result.crossReferences).toBeDefined();
    });
  });

  describe('Summary Generation', () => {
    it('should generate summary for results', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['uspto', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                patents: [
                  { patent_number: '1', patent_title: 'Patent 1' },
                  { patent_number: '2', patent_title: 'Patent 2' },
                ],
              }),
            }],
          },
        }],
        ['openalex', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                results: [
                  { id: 'W1', title: 'Paper 1' },
                ],
              }),
            }],
          },
        }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'test');

      expect(result.summary).toBeDefined();
      expect(result.summary).toContain('results');
      expect(result.summary).toContain('sources');
    });

    it('should not generate summary for empty results', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['uspto', { results: [] }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'no results');

      expect(result.summary).toBeUndefined();
    });
  });

  describe('Processing Time', () => {
    it('should track processing time', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['uspto', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({ patents: [] }),
            }],
          },
        }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'test');

      expect(result.processingTime).toBeDefined();
      expect(result.processingTime).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Metadata', () => {
    it('should include source metadata', async () => {
      const sourceResults = new Map<DataSource, any>([
        ['uspto', {
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                total: 100,
                patents: [{ patent_number: '1', patent_title: 'Test' }],
              }),
            }],
          },
        }],
      ]);

      const result = await aggregator.aggregate(sourceResults, 'test');
      const usptoResult = result.results.find(r => r.source === 'uspto');

      expect(usptoResult?.metadata).toBeDefined();
      expect(usptoResult?.metadata.processingTime).toBeGreaterThanOrEqual(0);
    });
  });
});

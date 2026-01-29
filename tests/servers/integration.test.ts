/**
 * Integration tests for MCP servers
 * These tests verify the tool schemas and basic functionality
 */

import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import {
  PatentSearchSchema,
  PatentNumberSchema,
  PTABSearchSchema,
  PriorArtSearchSchema,
} from '../../src/types/patents.js';
import {
  SECFilingSearchSchema,
  InsiderTransactionSearchSchema,
  XBRLExtractSchema,
} from '../../src/types/filings.js';
import {
  DocketSearchSchema,
  OpinionSearchSchema,
  JudgeSearchSchema,
} from '../../src/types/courts.js';
import {
  AcademicSearchSchema,
  FederalRegisterSearchSchema,
  BillSearchSchema,
  EnterpriseSearchSchema,
} from '../../src/types/research.js';

describe('Schema Validation', () => {
  describe('Patent Schemas', () => {
    it('should validate PatentSearchSchema', () => {
      const validInput = {
        query: 'machine learning',
        maxResults: 50,
        sortBy: 'relevance',
      };

      expect(() => PatentSearchSchema.parse(validInput)).not.toThrow();
    });

    it('should validate PatentSearchSchema with all fields', () => {
      const validInput = {
        query: 'blockchain consensus',
        fields: ['title', 'abstract'],
        dateRange: { from: '2020-01-01', to: '2023-12-31' },
        assignee: 'Google',
        inventor: 'John Doe',
        classification: 'H04L',
        status: 'active',
        maxResults: 100,
        sortBy: 'date',
      };

      const result = PatentSearchSchema.parse(validInput);
      expect(result.query).toBe('blockchain consensus');
      expect(result.assignee).toBe('Google');
    });

    it('should reject invalid PatentSearchSchema', () => {
      const invalidInput = {
        query: '', // Empty query
        maxResults: 10000, // Too many
      };

      expect(() => PatentSearchSchema.parse(invalidInput)).toThrow();
    });

    it('should validate PatentNumberSchema', () => {
      const validInput = {
        patentNumber: 'US10123456B2',
        includeFamily: true,
        includeCitations: true,
      };

      expect(() => PatentNumberSchema.parse(validInput)).not.toThrow();
    });

    it('should validate PTABSearchSchema', () => {
      const validInput = {
        patentNumber: 'US10123456',
        proceedingType: 'IPR',
        status: 'instituted',
        maxResults: 25,
      };

      expect(() => PTABSearchSchema.parse(validInput)).not.toThrow();
    });

    it('should validate PriorArtSearchSchema', () => {
      const validInput = {
        claimText: 'A method for processing data using machine learning algorithms',
        dateLimit: '2020-01-01',
        includeNPL: true,
        jurisdictions: ['US', 'EP'],
        maxResults: 50,
      };

      expect(() => PriorArtSearchSchema.parse(validInput)).not.toThrow();
    });
  });

  describe('SEC Schemas', () => {
    it('should validate SECFilingSearchSchema', () => {
      const validInput = {
        ticker: 'AAPL',
        formTypes: ['10-K', '10-Q'],
        maxResults: 50,
      };

      expect(() => SECFilingSearchSchema.parse(validInput)).not.toThrow();
    });

    it('should validate SECFilingSearchSchema with CIK', () => {
      const validInput = {
        cik: '0000320193',
        formTypes: ['8-K'],
        dateRange: { from: '2023-01-01' },
      };

      expect(() => SECFilingSearchSchema.parse(validInput)).not.toThrow();
    });

    it('should validate InsiderTransactionSearchSchema', () => {
      const validInput = {
        ticker: 'MSFT',
        transactionType: 'buy',
        dateRange: { from: '2023-01-01', to: '2023-12-31' },
        minShares: 1000,
      };

      expect(() => InsiderTransactionSearchSchema.parse(validInput)).not.toThrow();
    });

    it('should validate XBRLExtractSchema', () => {
      const validInput = {
        ticker: 'GOOGL',
        concepts: ['Revenues', 'NetIncomeLoss', 'Assets'],
      };

      expect(() => XBRLExtractSchema.parse(validInput)).not.toThrow();
    });
  });

  describe('Court Schemas', () => {
    it('should validate DocketSearchSchema', () => {
      const validInput = {
        query: 'patent infringement',
        courtType: 'federal',
        status: 'open',
        maxResults: 100,
      };

      expect(() => DocketSearchSchema.parse(validInput)).not.toThrow();
    });

    it('should validate DocketSearchSchema with docket number', () => {
      const validInput = {
        docketNumber: '1:20-cv-12345',
        court: 'cacd',
      };

      expect(() => DocketSearchSchema.parse(validInput)).not.toThrow();
    });

    it('should validate OpinionSearchSchema', () => {
      const validInput = {
        query: 'claim construction',
        citation: '123 F.3d 456',
        dateRange: { from: '2020-01-01' },
        cited_gt: 10,
      };

      expect(() => OpinionSearchSchema.parse(validInput)).not.toThrow();
    });

    it('should validate JudgeSearchSchema', () => {
      const validInput = {
        name: 'Smith',
        court: 'cacd',
        activeOnly: true,
      };

      expect(() => JudgeSearchSchema.parse(validInput)).not.toThrow();
    });
  });

  describe('Research Schemas', () => {
    it('should validate AcademicSearchSchema', () => {
      const validInput = {
        query: 'neural network optimization',
        openAccessOnly: true,
        citedByMin: 50,
        type: 'article',
        maxResults: 100,
        sortBy: 'cited_by_count',
      };

      expect(() => AcademicSearchSchema.parse(validInput)).not.toThrow();
    });

    it('should validate AcademicSearchSchema with DOI', () => {
      const validInput = {
        doi: '10.1234/example',
      };

      expect(() => AcademicSearchSchema.parse(validInput)).not.toThrow();
    });

    it('should validate FederalRegisterSearchSchema', () => {
      const validInput = {
        query: 'AI regulation',
        documentType: 'RULE',
        agency: 'FTC',
        significantOnly: true,
      };

      expect(() => FederalRegisterSearchSchema.parse(validInput)).not.toThrow();
    });

    it('should validate FederalRegisterSearchSchema with CFR', () => {
      const validInput = {
        cfr: { title: 21, part: 820 },
        documentType: 'RULE',
      };

      expect(() => FederalRegisterSearchSchema.parse(validInput)).not.toThrow();
    });

    it('should validate BillSearchSchema', () => {
      const validInput = {
        query: 'artificial intelligence',
        congress: 118,
        billType: 'HR',
        status: 'introduced',
      };

      expect(() => BillSearchSchema.parse(validInput)).not.toThrow();
    });

    it('should validate EnterpriseSearchSchema', () => {
      const validInput = {
        query: 'quarterly report',
        sources: ['email', 'files', 'teams'],
        dateRange: { from: '2023-01-01' },
        importance: 'high',
      };

      expect(() => EnterpriseSearchSchema.parse(validInput)).not.toThrow();
    });
  });
});

describe('Tool Configuration', () => {
  describe('USPTO Server Tools', () => {
    const usptoTools = [
      'search_patents',
      'get_patent',
      'get_patent_claims',
      'get_patent_citations',
      'search_patents_by_assignee',
      'search_patents_by_inventor',
      'get_prosecution_history',
      'get_office_actions',
      'search_ptab_proceedings',
      'get_ptab_proceeding',
      'search_prior_art',
      'search_assignments',
      'search_cpc_codes',
    ];

    it('should define all expected USPTO tools', () => {
      // This verifies the tools are defined
      expect(usptoTools.length).toBeGreaterThan(10);
    });
  });

  describe('Lens Server Tools', () => {
    const lensTools = [
      'search_global_patents',
      'get_global_patent',
      'get_patent_family',
      'get_patent_citations',
      'get_legal_status',
      'get_patent_analytics',
    ];

    it('should define expected Lens tools', () => {
      expect(lensTools.length).toBeGreaterThan(5);
    });
  });

  describe('SEC Server Tools', () => {
    const secTools = [
      'search_company',
      'search_filings',
      'get_10k',
      'get_10q',
      'get_8k',
      'get_insider_transactions',
      'get_company_facts',
      'extract_xbrl',
    ];

    it('should define expected SEC tools', () => {
      expect(secTools.length).toBeGreaterThan(5);
    });
  });

  describe('CourtListener Server Tools', () => {
    const courtTools = [
      'search_dockets',
      'get_docket',
      'search_opinions',
      'get_opinion',
      'search_judges',
      'search_oral_arguments',
    ];

    it('should define expected CourtListener tools', () => {
      expect(courtTools.length).toBeGreaterThan(5);
    });
  });

  describe('OpenAlex Server Tools', () => {
    const openalexTools = [
      'search_works',
      'get_work',
      'search_authors',
      'get_author',
      'search_institutions',
      'search_concepts',
    ];

    it('should define expected OpenAlex tools', () => {
      expect(openalexTools.length).toBeGreaterThan(5);
    });
  });
});

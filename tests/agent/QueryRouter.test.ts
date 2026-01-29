/**
 * Tests for QueryRouter
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { QueryRouter } from '../../src/agent/QueryRouter.js';
import type { ResearchContext } from '../../src/types/index.js';

describe('QueryRouter', () => {
  let router: QueryRouter;

  beforeEach(() => {
    router = new QueryRouter();
  });

  describe('Patent Queries', () => {
    it('should route patent keyword queries to USPTO and Lens', async () => {
      const sources = await router.route('patent infringement analysis');
      expect(sources).toContain('uspto');
    });

    it('should route patent number queries to USPTO', async () => {
      const sources = await router.route('US10123456B2 claims');
      expect(sources).toContain('uspto');
    });

    it('should route PTAB queries to USPTO', async () => {
      const sources = await router.route('IPR2020-00001 petition');
      expect(sources).toContain('uspto');
    });

    it('should route prior art queries to USPTO', async () => {
      const sources = await router.route('prior art search for machine learning');
      expect(sources).toContain('uspto');
    });

    it('should route prosecution queries to USPTO', async () => {
      const sources = await router.route('prosecution history patent application');
      expect(sources).toContain('uspto');
    });
  });

  describe('Global Patent Queries', () => {
    it('should route EP patent queries to Lens', async () => {
      const sources = await router.route('EP1234567 patent family');
      expect(sources).toContain('lens');
    });

    it('should route WO/PCT queries to Lens', async () => {
      const sources = await router.route('WO2020123456 international filing');
      expect(sources).toContain('lens');
    });

    it('should route CN patent queries to Lens', async () => {
      const sources = await router.route('CN112345678A claims');
      expect(sources).toContain('lens');
    });

    it('should route JP patent queries to Lens', async () => {
      const sources = await router.route('JP2020123456 translation');
      expect(sources).toContain('lens');
    });

    it('should route global patent searches to Lens', async () => {
      const sources = await router.route('global patent family search');
      expect(sources).toContain('lens');
    });
  });

  describe('SEC/Financial Queries', () => {
    it('should route 10-K queries to SEC', async () => {
      const sources = await router.route('Apple 10-K annual report');
      expect(sources).toContain('sec');
    });

    it('should route 10-Q queries to SEC', async () => {
      const sources = await router.route('quarterly 10-Q filing');
      expect(sources).toContain('sec');
    });

    it('should route 8-K queries to SEC', async () => {
      const sources = await router.route('8-K material event disclosure');
      expect(sources).toContain('sec');
    });

    it('should route ticker symbol queries to SEC', async () => {
      const sources = await router.route('AAPL stock SEC filing');
      expect(sources).toContain('sec');
    });

    it('should route EDGAR queries to SEC', async () => {
      const sources = await router.route('EDGAR search for company filings');
      expect(sources).toContain('sec');
    });

    it('should route insider transaction queries to SEC', async () => {
      const sources = await router.route('insider trading transactions');
      expect(sources).toContain('sec');
    });

    it('should route XBRL queries to SEC', async () => {
      const sources = await router.route('XBRL financial data extraction');
      expect(sources).toContain('sec');
    });
  });

  describe('Court/Litigation Queries', () => {
    it('should route case queries to CourtListener', async () => {
      const sources = await router.route('patent infringement lawsuit');
      expect(sources).toContain('courtlistener');
    });

    it('should route docket number queries to CourtListener', async () => {
      const sources = await router.route('1:20-cv-12345 docket');
      expect(sources).toContain('courtlistener');
    });

    it('should route citation queries to CourtListener', async () => {
      const sources = await router.route('123 F.3d 456 opinion');
      expect(sources).toContain('courtlistener');
    });

    it('should route judge queries to CourtListener', async () => {
      const sources = await router.route('Judge Smith rulings');
      expect(sources).toContain('courtlistener');
    });

    it('should route PACER queries to CourtListener', async () => {
      const sources = await router.route('PACER document search');
      expect(sources).toContain('courtlistener');
    });
  });

  describe('Academic Queries', () => {
    it('should route paper queries to OpenAlex', async () => {
      const sources = await router.route('research paper on neural networks');
      expect(sources).toContain('openalex');
    });

    it('should route DOI queries to OpenAlex', async () => {
      const sources = await router.route('10.1234/example.doi');
      expect(sources).toContain('openalex');
    });

    it('should route journal queries to OpenAlex', async () => {
      const sources = await router.route('journal article machine learning');
      expect(sources).toContain('openalex');
    });

    it('should route author queries to OpenAlex', async () => {
      const sources = await router.route('author publications AI research');
      expect(sources).toContain('openalex');
    });

    it('should route citation queries to OpenAlex', async () => {
      const sources = await router.route('citation analysis academic paper');
      expect(sources).toContain('openalex');
    });
  });

  describe('Regulatory Queries', () => {
    it('should route CFR queries to Federal Register', async () => {
      const sources = await router.route('21 CFR 820 medical devices');
      expect(sources).toContain('federal_register');
    });

    it('should route executive order queries to Federal Register', async () => {
      const sources = await router.route('executive order AI regulation');
      expect(sources).toContain('federal_register');
    });

    it('should route rulemaking queries to Federal Register', async () => {
      const sources = await router.route('proposed rulemaking comment period');
      expect(sources).toContain('federal_register');
    });

    it('should route agency queries to Federal Register', async () => {
      const sources = await router.route('FDA agency action');
      expect(sources).toContain('federal_register');
    });
  });

  describe('Legislative Queries', () => {
    it('should route bill queries to Congress', async () => {
      const sources = await router.route('H.R. 1234 bill status');
      expect(sources).toContain('congress');
    });

    it('should route Senate bill queries to Congress', async () => {
      const sources = await router.route('S. 567 legislation');
      expect(sources).toContain('congress');
    });

    it('should route committee queries to Congress', async () => {
      const sources = await router.route('Senate Judiciary Committee hearing');
      expect(sources).toContain('congress');
    });

    it('should route vote queries to Congress', async () => {
      const sources = await router.route('roll call vote record');
      expect(sources).toContain('congress');
    });
  });

  describe('Enterprise Queries', () => {
    it('should route email queries to Microsoft Graph', async () => {
      const sources = await router.route('search email from john@company.com');
      expect(sources).toContain('microsoft_graph');
    });

    it('should route Teams queries to Microsoft Graph', async () => {
      const sources = await router.route('teams message about project');
      expect(sources).toContain('microsoft_graph');
    });

    it('should route SharePoint queries to Microsoft Graph', async () => {
      const sources = await router.route('sharepoint document search');
      expect(sources).toContain('microsoft_graph');
    });

    it('should route calendar queries to Microsoft Graph', async () => {
      const sources = await router.route('meeting calendar tomorrow');
      expect(sources).toContain('microsoft_graph');
    });
  });

  describe('Context-Aware Routing', () => {
    it('should always include context server', async () => {
      const sources = await router.route('any query');
      expect(sources).toContain('context');
    });

    it('should boost patent sources for patent focus', async () => {
      const context: ResearchContext = {
        sessionId: 'test',
        focus: { type: 'patent' },
      };
      const sources = await router.route('technology search', context);
      expect(sources.indexOf('uspto')).toBeLessThan(sources.indexOf('sec') || Infinity);
    });

    it('should boost litigation sources for litigation focus', async () => {
      const context: ResearchContext = {
        sessionId: 'test',
        focus: { type: 'litigation' },
      };
      const sources = await router.route('company dispute', context);
      expect(sources).toContain('courtlistener');
    });

    it('should boost regulatory sources for regulatory focus', async () => {
      const context: ResearchContext = {
        sessionId: 'test',
        focus: { type: 'regulatory' },
      };
      const sources = await router.route('compliance requirements', context);
      expect(sources).toContain('federal_register');
    });
  });

  describe('Default Routing', () => {
    it('should return default sources for generic queries', async () => {
      const sources = await router.route('general information request');
      expect(sources.length).toBeGreaterThan(0);
      expect(sources).toContain('context');
    });
  });

  describe('Custom Rules', () => {
    it('should allow adding custom rules', async () => {
      router.addRule({
        keywords: ['custom', 'special'],
        patterns: [/CUSTOM\d+/],
        sources: ['uspto'],
        priority: 15,
      });

      const sources = await router.route('custom special query CUSTOM123');
      expect(sources).toContain('uspto');
    });
  });
});

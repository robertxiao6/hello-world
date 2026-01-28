/**
 * Query Router - Intelligently routes queries to appropriate MCP servers
 */

import type { DataSource, ResearchContext, ResearchFocus } from '../types/index.js';
import { logger } from '../utils/logger.js';

const log = logger.child({ module: 'QueryRouter' });

interface RoutingRule {
  keywords: string[];
  patterns: RegExp[];
  sources: DataSource[];
  priority: number;
}

export class QueryRouter {
  private rules: RoutingRule[] = [
    // Patent-related queries
    {
      keywords: ['patent', 'invention', 'claim', 'prior art', 'novelty', 'obviousness', 'USPTO', 'PTAB', 'IPR', 'prosecution'],
      patterns: [/US\d{6,}/, /patent\s*#?\d+/, /\d+\/\d+,\d+/, /CPC\s*[A-H]\d+/i],
      sources: ['uspto', 'lens'],
      priority: 10,
    },
    // Global patent queries
    {
      keywords: ['EP', 'WO', 'PCT', 'CN', 'JP', 'global patent', 'international', 'family', 'foreign filing'],
      patterns: [/EP\d+/, /WO\d+/, /CN\d+/, /JP\d+/],
      sources: ['lens'],
      priority: 9,
    },
    // SEC/Financial queries
    {
      keywords: ['SEC', '10-K', '10-Q', '8-K', 'filing', 'EDGAR', 'proxy', 'insider', 'XBRL', 'financial', 'earnings', 'revenue'],
      patterns: [/\b[A-Z]{1,5}\b.*stock/, /ticker\s*:?\s*[A-Z]{1,5}/i, /CIK\s*\d+/i],
      sources: ['sec'],
      priority: 10,
    },
    // Court/Litigation queries
    {
      keywords: ['case', 'lawsuit', 'litigation', 'court', 'docket', 'opinion', 'ruling', 'judge', 'defendant', 'plaintiff', 'PACER'],
      patterns: [/\d+:\d+-cv-\d+/, /\d+\s+F\.\d+d?\s+\d+/, /v\.\s+/i],
      sources: ['courtlistener'],
      priority: 10,
    },
    // Academic/Research queries
    {
      keywords: ['paper', 'research', 'study', 'publication', 'journal', 'author', 'citation', 'academic', 'DOI', 'ORCID'],
      patterns: [/10\.\d{4,}\//, /doi:/, /ORCID/i],
      sources: ['openalex'],
      priority: 10,
    },
    // Regulatory queries
    {
      keywords: ['regulation', 'rule', 'CFR', 'Federal Register', 'agency', 'rulemaking', 'comment period', 'executive order'],
      patterns: [/\d+\s+CFR\s+\d+/, /FR\s+\d+/, /EO\s*\d+/i],
      sources: ['federal_register'],
      priority: 10,
    },
    // Legislative queries
    {
      keywords: ['bill', 'congress', 'legislation', 'senator', 'representative', 'committee', 'vote', 'amendment', 'law'],
      patterns: [/H\.?R\.?\s*\d+/, /S\.?\s*\d+/, /\d+th\s+Congress/i],
      sources: ['congress'],
      priority: 10,
    },
    // Enterprise/Internal queries
    {
      keywords: ['email', 'teams', 'meeting', 'sharepoint', 'onedrive', 'internal', 'document', 'presentation', 'calendar'],
      patterns: [/@\w+\.\w+/, /teams?\s+message/i, /sharepoint/i],
      sources: ['microsoft_graph'],
      priority: 8,
    },
  ];

  async route(query: string, context?: ResearchContext): Promise<DataSource[]> {
    const scores = new Map<DataSource, number>();
    const lowerQuery = query.toLowerCase();

    // Score based on rules
    for (const rule of this.rules) {
      let score = 0;

      // Check keywords
      for (const keyword of rule.keywords) {
        if (lowerQuery.includes(keyword.toLowerCase())) {
          score += rule.priority;
        }
      }

      // Check patterns
      for (const pattern of rule.patterns) {
        if (pattern.test(query)) {
          score += rule.priority * 2; // Patterns are stronger signals
        }
      }

      // Add scores to sources
      if (score > 0) {
        for (const source of rule.sources) {
          scores.set(source, (scores.get(source) || 0) + score);
        }
      }
    }

    // Adjust based on context
    if (context?.focus) {
      this.adjustForFocus(scores, context.focus);
    }

    // Sort by score and return top sources
    const sorted = Array.from(scores.entries())
      .filter(([_, score]) => score > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([source]) => source);

    // If no matches, return default sources based on query type
    if (sorted.length === 0) {
      sorted.push('uspto', 'openalex', 'context');
    }

    // Always include context server for research tracking
    if (!sorted.includes('context')) {
      sorted.push('context');
    }

    log.debug({ query, scores: Object.fromEntries(scores), result: sorted }, 'Query routed');

    return sorted;
  }

  private adjustForFocus(scores: Map<DataSource, number>, focus: ResearchFocus): void {
    const focusBoost: Record<string, DataSource[]> = {
      patent: ['uspto', 'lens'],
      litigation: ['courtlistener', 'uspto'],
      regulatory: ['federal_register', 'congress'],
      academic: ['openalex'],
      corporate: ['sec', 'microsoft_graph'],
      general: [],
    };

    const boostSources = focusBoost[focus.type] || [];
    for (const source of boostSources) {
      scores.set(source, (scores.get(source) || 0) + 5);
    }
  }

  addRule(rule: RoutingRule): void {
    this.rules.push(rule);
    this.rules.sort((a, b) => b.priority - a.priority);
  }

  removeRule(keywords: string[]): void {
    this.rules = this.rules.filter(
      (r) => !keywords.every((k) => r.keywords.includes(k))
    );
  }
}

export default QueryRouter;

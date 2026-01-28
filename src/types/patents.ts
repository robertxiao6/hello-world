/**
 * Patent-related Type Definitions
 */

import { z } from 'zod';

// =============================================================================
// USPTO TYPES
// =============================================================================

export interface Patent {
  patentNumber: string;
  applicationNumber?: string;
  title: string;
  abstract?: string;
  filingDate: string;
  grantDate?: string;
  expirationDate?: string;
  inventors: Inventor[];
  assignees: Assignee[];
  claims: Claim[];
  classifications: Classification[];
  citations: PatentCitation[];
  status: PatentStatus;
  url?: string;
}

export interface PatentApplication {
  applicationNumber: string;
  title: string;
  abstract?: string;
  filingDate: string;
  publicationDate?: string;
  inventors: Inventor[];
  assignees: Assignee[];
  claims: Claim[];
  classifications: Classification[];
  status: ApplicationStatus;
  prosecutionHistory?: ProsecutionEvent[];
}

export interface Inventor {
  name: string;
  firstName?: string;
  lastName?: string;
  city?: string;
  state?: string;
  country?: string;
}

export interface Assignee {
  name: string;
  type: 'individual' | 'company' | 'government' | 'university';
  city?: string;
  state?: string;
  country?: string;
}

export interface Claim {
  number: number;
  text: string;
  type: 'independent' | 'dependent';
  dependsOn?: number[];
}

export interface Classification {
  system: 'CPC' | 'IPC' | 'USPC';
  code: string;
  description?: string;
  primary?: boolean;
}

export interface PatentCitation {
  type: 'patent' | 'non_patent';
  citedPatentNumber?: string;
  citedDocumentTitle?: string;
  citedBy?: boolean;
  category?: string;
}

export type PatentStatus =
  | 'active'
  | 'expired'
  | 'lapsed'
  | 'abandoned'
  | 'pending';

export type ApplicationStatus =
  | 'pending'
  | 'published'
  | 'allowed'
  | 'abandoned'
  | 'patented';

// =============================================================================
// PROSECUTION HISTORY
// =============================================================================

export interface ProsecutionHistory {
  applicationNumber: string;
  events: ProsecutionEvent[];
  officeActions: OfficeAction[];
  responses: ApplicantResponse[];
}

export interface ProsecutionEvent {
  date: string;
  code: string;
  description: string;
  documentUrl?: string;
}

export interface OfficeAction {
  date: string;
  type: 'non_final' | 'final' | 'advisory' | 'notice_of_allowance' | 'restriction';
  rejections?: Rejection[];
  objections?: string[];
  documentUrl?: string;
}

export interface Rejection {
  claims: number[];
  basis: '101' | '102' | '103' | '112';
  references?: string[];
  rationale?: string;
}

export interface ApplicantResponse {
  date: string;
  type: 'response' | 'amendment' | 'rce' | 'appeal';
  claimsAmended?: number[];
  claimsCanceled?: number[];
  claimsAdded?: number[];
  arguments?: string;
  documentUrl?: string;
}

// =============================================================================
// PTAB TYPES
// =============================================================================

export interface PTABProceeding {
  proceedingNumber: string;
  type: PTABProceedingType;
  patentNumber: string;
  petitioner: string;
  patentOwner: string;
  filingDate: string;
  institutionDate?: string;
  status: PTABStatus;
  decisions: PTABDecision[];
  documents: PTABDocument[];
}

export type PTABProceedingType =
  | 'IPR'   // Inter Partes Review
  | 'PGR'   // Post Grant Review
  | 'CBM'   // Covered Business Method
  | 'DER';  // Derivation Proceeding

export type PTABStatus =
  | 'pending'
  | 'instituted'
  | 'settled'
  | 'terminated'
  | 'final_written_decision';

export interface PTABDecision {
  date: string;
  type: 'institution' | 'final_written_decision' | 'termination' | 'rehearing';
  outcome?: string;
  claimsInvalidated?: number[];
  claimsSurvived?: number[];
  documentUrl?: string;
}

export interface PTABDocument {
  date: string;
  title: string;
  type: string;
  filedBy: 'petitioner' | 'patent_owner' | 'board';
  url?: string;
}

// =============================================================================
// LENS GLOBAL PATENT TYPES
// =============================================================================

export interface LensPatent {
  lensId: string;
  jurisdiction: PatentJurisdiction;
  documentNumber: string;
  kind: string;
  title: string;
  abstract?: string;
  claims?: string[];
  filingDate?: string;
  publicationDate?: string;
  grantDate?: string;
  applicants: string[];
  inventors: string[];
  owners: string[];
  classifications: LensClassification[];
  citations: LensCitation[];
  citedBy: LensCitation[];
  family?: PatentFamily;
  legalStatus?: LegalStatus;
  fullTextUrl?: string;
}

export type PatentJurisdiction =
  | 'US'   // United States
  | 'EP'   // European Patent Office
  | 'WO'   // WIPO (PCT)
  | 'CN'   // China
  | 'JP'   // Japan
  | 'KR'   // Korea
  | 'DE'   // Germany
  | 'GB'   // United Kingdom
  | 'FR'   // France
  | 'AU'   // Australia
  | 'CA'   // Canada
  | 'IN'   // India
  | string; // Other jurisdictions

export interface LensClassification {
  system: 'CPC' | 'IPC';
  symbol: string;
  description?: string;
}

export interface LensCitation {
  lensId?: string;
  documentNumber?: string;
  jurisdiction?: string;
  title?: string;
  type: 'patent' | 'npl';
  nplCitation?: {
    text: string;
    doi?: string;
    pmid?: string;
  };
}

export interface PatentFamily {
  familyId: string;
  simpleFamily: string[];
  extendedFamily: string[];
  familySize: number;
}

export interface LegalStatus {
  status: string;
  statusDate?: string;
  anticipated?: boolean;
  events?: LegalEvent[];
}

export interface LegalEvent {
  date: string;
  code: string;
  description: string;
}

// =============================================================================
// PATENT SEARCH SCHEMAS (ZOD)
// =============================================================================

export const PatentSearchSchema = z.object({
  query: z.string().min(1).describe('Search query text'),
  fields: z.array(z.enum(['title', 'abstract', 'claims', 'description', 'all']))
    .optional()
    .default(['all']),
  dateRange: z.object({
    from: z.string().optional(),
    to: z.string().optional(),
  }).optional(),
  assignee: z.string().optional(),
  inventor: z.string().optional(),
  classification: z.string().optional(),
  status: z.enum(['all', 'active', 'expired', 'pending']).optional().default('all'),
  maxResults: z.number().min(1).max(1000).optional().default(100),
  sortBy: z.enum(['relevance', 'date', 'citations']).optional().default('relevance'),
});

export const PatentNumberSchema = z.object({
  patentNumber: z.string().min(1).describe('Patent number (e.g., US10123456B2)'),
  includeFamily: z.boolean().optional().default(false),
  includeCitations: z.boolean().optional().default(true),
  includeProsecution: z.boolean().optional().default(false),
});

export const PTABSearchSchema = z.object({
  query: z.string().optional(),
  patentNumber: z.string().optional(),
  petitioner: z.string().optional(),
  patentOwner: z.string().optional(),
  proceedingType: z.enum(['IPR', 'PGR', 'CBM', 'DER', 'all']).optional().default('all'),
  status: z.enum(['pending', 'instituted', 'final', 'all']).optional().default('all'),
  dateRange: z.object({
    from: z.string().optional(),
    to: z.string().optional(),
  }).optional(),
  maxResults: z.number().min(1).max(500).optional().default(50),
});

export const PriorArtSearchSchema = z.object({
  claimText: z.string().min(10).describe('Claim text or invention description'),
  patentNumber: z.string().optional().describe('Reference patent number'),
  dateLimit: z.string().optional().describe('Prior art must be before this date'),
  includeNPL: z.boolean().optional().default(true).describe('Include non-patent literature'),
  jurisdictions: z.array(z.string()).optional().default(['US']),
  maxResults: z.number().min(1).max(200).optional().default(50),
});

export type PatentSearchParams = z.infer<typeof PatentSearchSchema>;
export type PatentNumberParams = z.infer<typeof PatentNumberSchema>;
export type PTABSearchParams = z.infer<typeof PTABSearchSchema>;
export type PriorArtSearchParams = z.infer<typeof PriorArtSearchSchema>;

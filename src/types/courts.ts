/**
 * Court and Legal Case Types
 */

import { z } from 'zod';

// =============================================================================
// COURTLISTENER TYPES
// =============================================================================

export interface CourtCase {
  id: string;
  docketNumber: string;
  caseName: string;
  court: Court;
  dateArgued?: string;
  dateReargued?: string;
  dateReargumentDenied?: string;
  dateFiledin?: string;
  dateTerminated?: string;
  status?: CaseStatus;
  parties: Party[];
  attorneys: Attorney[];
  judges: Judge[];
  opinions?: Opinion[];
  docketEntries?: DocketEntry[];
  relatedCases?: string[];
  tags?: string[];
  nature_of_suit?: string;
  cause?: string;
  jury_demand?: string;
  jurisdiction_type?: string;
}

export interface Court {
  id: string;
  shortName: string;
  fullName: string;
  type: CourtType;
  jurisdiction: string;
  circuit?: string;
  url?: string;
}

export type CourtType =
  | 'F'    // Federal Appellate
  | 'FD'   // Federal District
  | 'FB'   // Federal Bankruptcy
  | 'FBP'  // Federal Bankruptcy Panel
  | 'FS'   // Federal Special
  | 'S'    // State Supreme
  | 'SA'   // State Appellate
  | 'ST'   // State Trial
  | 'SS'   // State Special
  | 'SAG'  // State Attorney General
  | 'C'    // Committee
  | 'I'    // International
  | 'T'    // Testing
  | string;

export type CaseStatus =
  | 'open'
  | 'closed'
  | 'pending'
  | 'stayed'
  | 'transferred'
  | 'consolidated'
  | 'appealed';

export interface Party {
  name: string;
  type: 'plaintiff' | 'defendant' | 'appellant' | 'appellee' | 'petitioner' | 'respondent' | 'intervenor' | 'other';
  extraInfo?: string;
  attorneys?: Attorney[];
}

export interface Attorney {
  name: string;
  firmName?: string;
  contact?: {
    phone?: string;
    email?: string;
    address?: string;
  };
  role?: string;
}

export interface Judge {
  id?: string;
  name: string;
  nameFirst?: string;
  nameMiddle?: string;
  nameLast?: string;
  nameSuffix?: string;
  position?: string;
  appointedBy?: string;
  dateStart?: string;
  dateGranularityStart?: string;
}

// =============================================================================
// OPINIONS
// =============================================================================

export interface Opinion {
  id: string;
  caseId: string;
  caseName: string;
  court: Court;
  datePublished?: string;
  dateFiled?: string;
  type: OpinionType;
  author?: Judge;
  joinedBy?: Judge[];
  status: OpinionStatus;
  citations?: Citation[];
  citedBy?: Citation[];
  plainText?: string;
  htmlContent?: string;
  pdfUrl?: string;
  localPath?: string;
}

export type OpinionType =
  | 'lead'           // Lead opinion
  | 'concurrence'    // Concurring opinion
  | 'dissent'        // Dissenting opinion
  | 'combined'       // Combined opinion
  | 'rehearing'      // Rehearing opinion
  | 'on_the_merits'  // On the merits
  | 'on_motion'      // On motion
  | 'other';

export type OpinionStatus =
  | 'published'
  | 'unpublished'
  | 'errata'
  | 'separate'
  | 'in_chambers'
  | 'relating_to'
  | 'unknown';

export interface Citation {
  volume: number;
  reporter: string;
  page: number;
  type: 'federal' | 'state' | 'specialty' | 'scotus_early' | 'lexis' | 'westlaw' | 'neutral';
  fullCitation?: string;
}

// =============================================================================
// DOCKET ENTRIES
// =============================================================================

export interface DocketEntry {
  id: string;
  entryNumber: number;
  dateEntered: string;
  dateFiled?: string;
  description: string;
  documents?: DocketDocument[];
  tags?: string[];
}

export interface DocketDocument {
  id: string;
  documentNumber: number;
  attachmentNumber?: number;
  description: string;
  pageCount?: number;
  fileSize?: number;
  filepath?: string;
  isAvailable: boolean;
  isFreeOnPacer: boolean;
  plainTextUrl?: string;
  pdfUrl?: string;
}

// =============================================================================
// ORAL ARGUMENTS
// =============================================================================

export interface OralArgument {
  id: string;
  caseId: string;
  caseName: string;
  court: Court;
  dateArgued: string;
  docket_number: string;
  duration?: number;
  judges?: Judge[];
  audioUrl?: string;
  transcript?: string;
}

// =============================================================================
// RECAP ARCHIVE
// =============================================================================

export interface RECAPDocument {
  id: string;
  courtId: string;
  caseId: string;
  docketEntryId: string;
  documentNumber: number;
  attachmentNumber?: number;
  description: string;
  uploadDate: string;
  pageCount?: number;
  fileSize?: number;
  plainTextUrl?: string;
  pdfUrl?: string;
  thumbnailUrl?: string;
  ocr_status?: 'needed' | 'complete' | 'failed';
  is_available: boolean;
}

// =============================================================================
// PATENT LITIGATION (SPECIALIZED)
// =============================================================================

export interface PatentLitigation extends CourtCase {
  patents: PatentInCase[];
  accused_products?: string[];
  claim_construction?: ClaimConstruction;
  damages_sought?: string;
  settlement?: Settlement;
}

export interface PatentInCase {
  patentNumber: string;
  assertedClaims: number[];
  status: 'asserted' | 'dropped' | 'invalidated' | 'not_infringed';
}

export interface ClaimConstruction {
  date?: string;
  terms: ConstructedTerm[];
  documentUrl?: string;
}

export interface ConstructedTerm {
  term: string;
  plaintiffConstruction?: string;
  defendantConstruction?: string;
  courtConstruction?: string;
}

export interface Settlement {
  date: string;
  type: 'confidential' | 'public' | 'consent_judgment' | 'license';
  terms?: string;
}

// =============================================================================
// COURT SEARCH SCHEMAS (ZOD)
// =============================================================================

export const DocketSearchSchema = z.object({
  query: z.string().optional().describe('Full-text search query'),
  caseName: z.string().optional().describe('Case name'),
  docketNumber: z.string().optional().describe('Docket number'),
  court: z.string().optional().describe('Court ID or name'),
  courtType: z.enum(['federal', 'state', 'bankruptcy', 'all']).optional().default('all'),
  dateRange: z.object({
    from: z.string().optional(),
    to: z.string().optional(),
  }).optional(),
  party: z.string().optional().describe('Party name'),
  attorney: z.string().optional().describe('Attorney name'),
  judge: z.string().optional().describe('Judge name'),
  natureOfSuit: z.string().optional().describe('Nature of suit code'),
  status: z.enum(['open', 'closed', 'all']).optional().default('all'),
  maxResults: z.number().min(1).max(500).optional().default(100),
});

export const OpinionSearchSchema = z.object({
  query: z.string().optional().describe('Full-text search in opinion text'),
  caseName: z.string().optional().describe('Case name'),
  citation: z.string().optional().describe('Citation (e.g., 123 F.3d 456)'),
  court: z.string().optional().describe('Court ID or name'),
  judge: z.string().optional().describe('Judge name'),
  dateRange: z.object({
    from: z.string().optional(),
    to: z.string().optional(),
  }).optional(),
  cited_gt: z.number().optional().describe('Minimum citation count'),
  status: z.enum(['published', 'unpublished', 'all']).optional().default('all'),
  maxResults: z.number().min(1).max(500).optional().default(100),
});

export const JudgeSearchSchema = z.object({
  name: z.string().optional().describe('Judge name'),
  court: z.string().optional().describe('Court'),
  appointedBy: z.string().optional().describe('Appointing president'),
  position: z.string().optional().describe('Position'),
  activeOnly: z.boolean().optional().default(true),
});

export const PatentCaseSearchSchema = z.object({
  patentNumber: z.string().optional().describe('Patent number'),
  party: z.string().optional().describe('Party name'),
  court: z.string().optional().describe('Court'),
  dateRange: z.object({
    from: z.string().optional(),
    to: z.string().optional(),
  }).optional(),
  status: z.enum(['pending', 'closed', 'all']).optional().default('all'),
  maxResults: z.number().min(1).max(200).optional().default(50),
});

export type DocketSearchParams = z.infer<typeof DocketSearchSchema>;
export type OpinionSearchParams = z.infer<typeof OpinionSearchSchema>;
export type JudgeSearchParams = z.infer<typeof JudgeSearchSchema>;
export type PatentCaseSearchParams = z.infer<typeof PatentCaseSearchSchema>;

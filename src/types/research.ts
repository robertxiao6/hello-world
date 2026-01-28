/**
 * Research Types - Academic, Regulatory, Legislative, and Enterprise
 */

import { z } from 'zod';

// =============================================================================
// OPENALEX ACADEMIC TYPES
// =============================================================================

export interface AcademicWork {
  id: string;
  doi?: string;
  title: string;
  displayName: string;
  publicationYear?: number;
  publicationDate?: string;
  type: WorkType;
  openAccess?: OpenAccessStatus;
  authorships: Authorship[];
  citedByCount: number;
  biblio?: Biblio;
  isRetracted: boolean;
  isParatext: boolean;
  concepts: Concept[];
  mesh?: MeSHTerm[];
  locations: Location[];
  bestOaLocation?: Location;
  alternateHostLocations?: Location[];
  referencedWorks: string[];
  relatedWorks: string[];
  abstract?: string;
  abstractInvertedIndex?: Record<string, number[]>;
  citedByApiUrl?: string;
  updatedDate?: string;
}

export type WorkType =
  | 'article'
  | 'book-chapter'
  | 'dissertation'
  | 'book'
  | 'dataset'
  | 'paratext'
  | 'other'
  | 'reference-entry'
  | 'report'
  | 'peer-review'
  | 'standard'
  | 'editorial'
  | 'erratum'
  | 'grant'
  | 'letter'
  | string;

export interface OpenAccessStatus {
  isOa: boolean;
  oaStatus: 'gold' | 'green' | 'hybrid' | 'bronze' | 'closed';
  oaUrl?: string;
  anyRepositoryHasFulltext: boolean;
}

export interface Authorship {
  authorPosition: 'first' | 'middle' | 'last';
  author: Author;
  institutions: Institution[];
  rawAffiliationString?: string;
  isCorresponding: boolean;
}

export interface Author {
  id: string;
  orcid?: string;
  displayName: string;
  displayNameAlternatives?: string[];
  worksCount: number;
  citedByCount: number;
  lastKnownInstitution?: Institution;
}

export interface Institution {
  id: string;
  displayName: string;
  ror?: string;
  countryCode?: string;
  type?: string;
  lineage?: string[];
}

export interface Biblio {
  volume?: string;
  issue?: string;
  firstPage?: string;
  lastPage?: string;
}

export interface Concept {
  id: string;
  wikidata?: string;
  displayName: string;
  level: number;
  score: number;
}

export interface MeSHTerm {
  descriptorUi: string;
  descriptorName: string;
  qualifierUi?: string;
  qualifierName?: string;
  isMajorTopic: boolean;
}

export interface Location {
  isOa: boolean;
  landingPageUrl?: string;
  pdfUrl?: string;
  source?: Source;
  license?: string;
  version?: 'publishedVersion' | 'acceptedVersion' | 'submittedVersion';
  isAccepted: boolean;
  isPublished: boolean;
}

export interface Source {
  id: string;
  displayName: string;
  issn?: string[];
  issnL?: string;
  isOa: boolean;
  isInDoaj: boolean;
  hostOrganization?: string;
  hostOrganizationName?: string;
  hostOrganizationLineage?: string[];
  type: 'journal' | 'repository' | 'conference' | 'ebook platform' | 'book series' | string;
}

export interface Funder {
  id: string;
  displayName: string;
  countryCode?: string;
  description?: string;
  homepageUrl?: string;
  grantsCount: number;
  worksCount: number;
}

// =============================================================================
// FEDERAL REGISTER TYPES
// =============================================================================

export interface FederalRegisterDocument {
  documentNumber: string;
  type: FederalRegisterDocType;
  title: string;
  abstract?: string;
  action?: string;
  agencies: Agency[];
  dates?: string;
  effectiveOn?: string;
  commentsCloseOn?: string;
  publicationDate: string;
  significantDocument: boolean;
  citation?: string;
  startPage?: number;
  endPage?: number;
  pageLength?: number;
  cfr_references?: CFRReference[];
  topics?: string[];
  regulation_id_numbers?: string[];
  president?: President;
  htmlUrl: string;
  pdfUrl?: string;
  publicInspectionPdfUrl?: string;
  rawTextUrl?: string;
  bodyHtml?: string;
  fullTextXmlUrl?: string;
}

export type FederalRegisterDocType =
  | 'RULE'           // Final rules
  | 'PRORULE'        // Proposed rules
  | 'NOTICE'         // Notices
  | 'PRESDOCU'       // Presidential documents
  | 'CORRECT'        // Corrections
  | 'UNKNOWN';

export interface Agency {
  id: number;
  name: string;
  shortName?: string;
  parentId?: number;
  url?: string;
  slug?: string;
}

export interface CFRReference {
  title: number;
  part: number;
  chapter?: string;
}

export interface President {
  name: string;
  identifier: string;
}

export interface ExecutiveOrder {
  documentNumber: string;
  executiveOrderNumber?: number;
  title: string;
  signingDate?: string;
  publicationDate: string;
  president: President;
  abstract?: string;
  topics?: string[];
  htmlUrl: string;
  pdfUrl?: string;
}

export interface Regulation {
  regulationId: string;
  title: string;
  abstract?: string;
  agency: Agency;
  docketId?: string;
  rin?: string;
  stage: RegulationStage;
  priority?: string;
  relatedDocuments: FederalRegisterDocument[];
  timeline: RegulationEvent[];
}

export type RegulationStage =
  | 'prerule'
  | 'proposed'
  | 'final'
  | 'completed'
  | 'withdrawn';

export interface RegulationEvent {
  date: string;
  action: string;
  documentNumber?: string;
}

// =============================================================================
// CONGRESS.GOV TYPES
// =============================================================================

export interface Bill {
  congress: number;
  type: BillType;
  number: number;
  title: string;
  originChamber: 'House' | 'Senate';
  originChamberCode: 'H' | 'S';
  introducedDate: string;
  updateDate: string;
  updateDateIncludingText?: string;
  constitutionalAuthorityStatementText?: string;
  sponsors: Legislator[];
  cosponsors?: Legislator[];
  latestAction?: BillAction;
  actions?: BillAction[];
  summaries?: BillSummary[];
  committees?: Committee[];
  relatedBills?: RelatedBill[];
  subjects?: Subject[];
  policyArea?: string;
  laws?: Law[];
  textVersions?: TextVersion[];
  cboCostEstimates?: CBOEstimate[];
  url: string;
}

export type BillType =
  | 'HR'    // House bill
  | 'S'     // Senate bill
  | 'HJRES' // House joint resolution
  | 'SJRES' // Senate joint resolution
  | 'HCONRES' // House concurrent resolution
  | 'SCONRES' // Senate concurrent resolution
  | 'HRES'  // House simple resolution
  | 'SRES'; // Senate simple resolution

export interface Legislator {
  bioguideId: string;
  fullName: string;
  firstName?: string;
  lastName?: string;
  party?: string;
  state?: string;
  district?: number;
  isByRequest?: boolean;
  sponsorshipDate?: string;
  sponsorshipWithdrawnDate?: string;
}

export interface BillAction {
  actionDate: string;
  text: string;
  type?: string;
  actionCode?: string;
  sourceSystem?: {
    code: number;
    name: string;
  };
  committees?: Committee[];
  recordedVotes?: RecordedVote[];
}

export interface BillSummary {
  versionCode: string;
  actionDate: string;
  actionDesc: string;
  text: string;
  updateDate: string;
}

export interface Committee {
  systemCode: string;
  name: string;
  chamber: 'House' | 'Senate' | 'Joint';
  type: 'Standing' | 'Select' | 'Joint' | 'Special' | 'Other';
  subcommittees?: Committee[];
  activities?: CommitteeActivity[];
}

export interface CommitteeActivity {
  name: string;
  date: string;
}

export interface RelatedBill {
  congress: number;
  type: BillType;
  number: number;
  title: string;
  relationshipDetails: {
    type: string;
    identifiedBy: string;
  }[];
}

export interface Subject {
  name: string;
  updateDate?: string;
}

export interface Law {
  type: 'Public' | 'Private';
  number: string;
}

export interface TextVersion {
  date: string;
  type: string;
  formats: {
    type: string;
    url: string;
  }[];
}

export interface CBOEstimate {
  pubDate: string;
  title: string;
  url: string;
}

export interface RecordedVote {
  rollNumber: number;
  chamber: string;
  congress: number;
  date: string;
  sessionNumber: number;
  url: string;
}

export interface Amendment {
  congress: number;
  type: string;
  number: number;
  chamber: 'House' | 'Senate';
  amendedBill?: {
    congress: number;
    type: BillType;
    number: number;
  };
  sponsor?: Legislator;
  description?: string;
  purpose?: string;
  latestAction?: BillAction;
  actions?: BillAction[];
}

// =============================================================================
// MICROSOFT GRAPH / ENTERPRISE TYPES
// =============================================================================

export interface EnterpriseDocument {
  id: string;
  name: string;
  type: EnterpriseDocType;
  createdDateTime: string;
  lastModifiedDateTime: string;
  createdBy?: GraphUser;
  lastModifiedBy?: GraphUser;
  webUrl?: string;
  downloadUrl?: string;
  size?: number;
  parentReference?: {
    driveId?: string;
    driveType?: string;
    id?: string;
    path?: string;
  };
  file?: {
    mimeType: string;
    hashes?: {
      quickXorHash?: string;
      sha1Hash?: string;
      sha256Hash?: string;
    };
  };
  folder?: {
    childCount: number;
  };
  searchSnippet?: string;
  relevanceScore?: number;
}

export type EnterpriseDocType =
  | 'file'
  | 'folder'
  | 'email'
  | 'event'
  | 'message'
  | 'chat'
  | 'list'
  | 'listItem'
  | 'site'
  | 'driveItem';

export interface GraphUser {
  id: string;
  displayName: string;
  email?: string;
  userPrincipalName?: string;
}

export interface Email {
  id: string;
  subject: string;
  bodyPreview: string;
  body?: {
    contentType: 'text' | 'html';
    content: string;
  };
  from: EmailAddress;
  toRecipients: EmailAddress[];
  ccRecipients?: EmailAddress[];
  bccRecipients?: EmailAddress[];
  receivedDateTime: string;
  sentDateTime: string;
  hasAttachments: boolean;
  attachments?: EmailAttachment[];
  importance: 'low' | 'normal' | 'high';
  isRead: boolean;
  isDraft: boolean;
  conversationId?: string;
  conversationIndex?: string;
  webLink?: string;
  categories?: string[];
  flag?: {
    flagStatus: 'notFlagged' | 'complete' | 'flagged';
  };
}

export interface EmailAddress {
  emailAddress: {
    name?: string;
    address: string;
  };
}

export interface EmailAttachment {
  id: string;
  name: string;
  contentType: string;
  size: number;
  isInline: boolean;
  lastModifiedDateTime?: string;
}

export interface CalendarEvent {
  id: string;
  subject: string;
  bodyPreview?: string;
  body?: {
    contentType: 'text' | 'html';
    content: string;
  };
  start: {
    dateTime: string;
    timeZone: string;
  };
  end: {
    dateTime: string;
    timeZone: string;
  };
  location?: {
    displayName: string;
    locationType?: string;
    address?: {
      street?: string;
      city?: string;
      state?: string;
      countryOrRegion?: string;
      postalCode?: string;
    };
  };
  organizer: EmailAddress;
  attendees?: Attendee[];
  isAllDay: boolean;
  isCancelled: boolean;
  isOnlineMeeting: boolean;
  onlineMeetingUrl?: string;
  onlineMeeting?: {
    joinUrl: string;
  };
  recurrence?: {
    pattern: {
      type: string;
      interval: number;
      daysOfWeek?: string[];
    };
    range: {
      type: string;
      startDate: string;
      endDate?: string;
    };
  };
  categories?: string[];
  webLink?: string;
}

export interface Attendee {
  emailAddress: {
    name?: string;
    address: string;
  };
  type: 'required' | 'optional' | 'resource';
  status?: {
    response: 'none' | 'organizer' | 'tentativelyAccepted' | 'accepted' | 'declined' | 'notResponded';
    time?: string;
  };
}

export interface TeamsMessage {
  id: string;
  createdDateTime: string;
  lastModifiedDateTime?: string;
  messageType: 'message' | 'chatEventMessage' | 'unknownFutureValue';
  body: {
    contentType: 'text' | 'html';
    content: string;
  };
  from?: {
    user?: GraphUser;
    application?: {
      id: string;
      displayName: string;
    };
  };
  channelIdentity?: {
    teamId: string;
    channelId: string;
  };
  chatId?: string;
  importance: 'normal' | 'high' | 'urgent';
  reactions?: MessageReaction[];
  attachments?: TeamsAttachment[];
  mentions?: Mention[];
  webUrl?: string;
}

export interface MessageReaction {
  reactionType: string;
  createdDateTime: string;
  user: GraphUser;
}

export interface TeamsAttachment {
  id: string;
  contentType: string;
  contentUrl?: string;
  name?: string;
  thumbnailUrl?: string;
}

export interface Mention {
  id: number;
  mentionText: string;
  mentioned: {
    user?: GraphUser;
    conversation?: {
      id: string;
      displayName: string;
    };
  };
}

// =============================================================================
// RESEARCH SEARCH SCHEMAS (ZOD)
// =============================================================================

export const AcademicSearchSchema = z.object({
  query: z.string().optional().describe('Search query'),
  title: z.string().optional().describe('Title search'),
  author: z.string().optional().describe('Author name'),
  institution: z.string().optional().describe('Institution name'),
  doi: z.string().optional().describe('DOI'),
  concept: z.string().optional().describe('Concept/topic'),
  publishedYear: z.number().optional().describe('Publication year'),
  dateRange: z.object({
    from: z.string().optional(),
    to: z.string().optional(),
  }).optional(),
  openAccessOnly: z.boolean().optional().default(false),
  citedByMin: z.number().optional().describe('Minimum citations'),
  type: z.enum(['article', 'book', 'dissertation', 'all']).optional().default('all'),
  maxResults: z.number().min(1).max(200).optional().default(50),
  sortBy: z.enum(['relevance', 'cited_by_count', 'publication_date']).optional().default('relevance'),
});

export const FederalRegisterSearchSchema = z.object({
  query: z.string().optional().describe('Full-text search'),
  documentType: z.enum(['RULE', 'PRORULE', 'NOTICE', 'PRESDOCU', 'all']).optional().default('all'),
  agency: z.string().optional().describe('Agency name or ID'),
  cfr: z.object({
    title: z.number().optional(),
    part: z.number().optional(),
  }).optional(),
  dateRange: z.object({
    from: z.string().optional(),
    to: z.string().optional(),
  }).optional(),
  significantOnly: z.boolean().optional().default(false),
  maxResults: z.number().min(1).max(500).optional().default(100),
});

export const BillSearchSchema = z.object({
  query: z.string().optional().describe('Full-text search'),
  congress: z.number().optional().describe('Congress number (e.g., 118)'),
  billType: z.enum(['HR', 'S', 'HJRES', 'SJRES', 'HCONRES', 'SCONRES', 'HRES', 'SRES', 'all']).optional().default('all'),
  sponsor: z.string().optional().describe('Sponsor name or bioguide ID'),
  committee: z.string().optional().describe('Committee name'),
  subject: z.string().optional().describe('Subject/policy area'),
  status: z.enum(['introduced', 'passed_house', 'passed_senate', 'became_law', 'all']).optional().default('all'),
  dateRange: z.object({
    from: z.string().optional(),
    to: z.string().optional(),
  }).optional(),
  maxResults: z.number().min(1).max(250).optional().default(50),
});

export const EnterpriseSearchSchema = z.object({
  query: z.string().min(1).describe('Search query'),
  sources: z.array(z.enum(['email', 'files', 'teams', 'calendar', 'sharepoint', 'all']))
    .optional()
    .default(['all']),
  from: z.string().optional().describe('From email/user'),
  to: z.string().optional().describe('To email/user'),
  dateRange: z.object({
    from: z.string().optional(),
    to: z.string().optional(),
  }).optional(),
  hasAttachment: z.boolean().optional(),
  importance: z.enum(['low', 'normal', 'high', 'all']).optional().default('all'),
  folder: z.string().optional().describe('Folder path'),
  site: z.string().optional().describe('SharePoint site'),
  team: z.string().optional().describe('Teams team name'),
  channel: z.string().optional().describe('Teams channel'),
  maxResults: z.number().min(1).max(500).optional().default(100),
});

export type AcademicSearchParams = z.infer<typeof AcademicSearchSchema>;
export type FederalRegisterSearchParams = z.infer<typeof FederalRegisterSearchSchema>;
export type BillSearchParams = z.infer<typeof BillSearchSchema>;
export type EnterpriseSearchParams = z.infer<typeof EnterpriseSearchSchema>;

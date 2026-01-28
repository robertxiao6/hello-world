/**
 * SEC Filings and Financial Document Types
 */

import { z } from 'zod';

// =============================================================================
// SEC FILING TYPES
// =============================================================================

export interface SECFiling {
  accessionNumber: string;
  cik: string;
  companyName: string;
  formType: SECFormType;
  filingDate: string;
  acceptanceDateTime: string;
  reportDate?: string;
  fileNumber?: string;
  filmNumber?: string;
  items?: string[];
  size?: number;
  isXBRL: boolean;
  primaryDocument?: string;
  primaryDocDescription?: string;
  documents: SECDocument[];
  url: string;
}

export type SECFormType =
  | '10-K'        // Annual report
  | '10-K/A'      // Amended annual report
  | '10-Q'        // Quarterly report
  | '10-Q/A'      // Amended quarterly report
  | '8-K'         // Current report
  | '8-K/A'       // Amended current report
  | '20-F'        // Annual report (foreign)
  | '6-K'         // Current report (foreign)
  | 'S-1'         // Registration statement
  | 'S-3'         // Registration statement
  | 'S-4'         // Registration (M&A)
  | 'DEF 14A'     // Proxy statement
  | 'DEFA14A'     // Additional proxy materials
  | 'SC 13D'      // Beneficial ownership (>5%)
  | 'SC 13G'      // Beneficial ownership (passive)
  | '13F-HR'      // Institutional holdings
  | 'Form 3'      // Insider initial
  | 'Form 4'      // Insider change
  | 'Form 5'      // Insider annual
  | '144'         // Proposed sale of securities
  | string;       // Other form types

export interface SECDocument {
  sequence: string;
  description: string;
  documentUrl: string;
  type: string;
  size?: number;
}

// =============================================================================
// COMPANY INFORMATION
// =============================================================================

export interface SECCompany {
  cik: string;
  name: string;
  tickers?: string[];
  exchanges?: string[];
  sic?: string;
  sicDescription?: string;
  ein?: string;
  stateOfIncorporation?: string;
  fiscalYearEnd?: string;
  businessAddress?: Address;
  mailingAddress?: Address;
  formerNames?: FormerName[];
}

export interface Address {
  street1?: string;
  street2?: string;
  city?: string;
  stateOrCountry?: string;
  zipCode?: string;
  phone?: string;
}

export interface FormerName {
  name: string;
  dateChanged: string;
}

// =============================================================================
// INSIDER TRANSACTIONS
// =============================================================================

export interface InsiderTransaction {
  accessionNumber: string;
  filingDate: string;
  reportingOwner: ReportingOwner;
  issuer: {
    cik: string;
    name: string;
    ticker?: string;
  };
  transactions: Transaction[];
  footnotes?: string[];
}

export interface ReportingOwner {
  cik: string;
  name: string;
  isDirector: boolean;
  isOfficer: boolean;
  isTenPercentOwner: boolean;
  isOther: boolean;
  officerTitle?: string;
}

export interface Transaction {
  securityTitle: string;
  transactionDate: string;
  transactionCode: TransactionCode;
  equitySwapInvolved: boolean;
  shares?: number;
  pricePerShare?: number;
  acquiredDisposed: 'A' | 'D';
  sharesOwnedFollowing: number;
  directIndirect: 'D' | 'I';
  nature?: string;
}

export type TransactionCode =
  | 'P'   // Purchase
  | 'S'   // Sale
  | 'A'   // Award
  | 'D'   // Disposition to issuer
  | 'F'   // Tax withholding
  | 'I'   // Discretionary transaction
  | 'M'   // Exercise of derivative
  | 'C'   // Conversion
  | 'E'   // Expiration
  | 'H'   // Expiration (short)
  | 'O'   // Exercise OOO
  | 'X'   // Exercise ITM
  | 'G'   // Gift
  | 'L'   // Small acquisition
  | 'W'   // Acquisition by will
  | 'Z'   // Deposit/withdrawal from trust
  | 'J'   // Other
  | 'K'   // Equity swap
  | 'U'   // Disposition pursuant to tender;

// =============================================================================
// XBRL DATA
// =============================================================================

export interface XBRLData {
  accessionNumber: string;
  cik: string;
  companyName: string;
  formType: string;
  filingDate: string;
  facts: XBRLFact[];
}

export interface XBRLFact {
  taxonomy: string;
  concept: string;
  label: string;
  value: string | number;
  unit?: string;
  decimals?: number;
  startDate?: string;
  endDate?: string;
  instant?: string;
  segment?: XBRLSegment;
}

export interface XBRLSegment {
  dimension: string;
  member: string;
}

export interface CompanyFacts {
  cik: string;
  entityName: string;
  facts: {
    [taxonomy: string]: {
      [concept: string]: {
        label: string;
        description: string;
        units: {
          [unit: string]: XBRLUnitValue[];
        };
      };
    };
  };
}

export interface XBRLUnitValue {
  start?: string;
  end?: string;
  val: number;
  accn: string;
  fy: number;
  fp: string;
  form: string;
  filed: string;
  frame?: string;
}

// =============================================================================
// FINANCIAL METRICS
// =============================================================================

export interface FinancialMetrics {
  cik: string;
  companyName: string;
  period: string;
  formType: string;
  filingDate: string;
  metrics: {
    // Income Statement
    revenue?: number;
    costOfRevenue?: number;
    grossProfit?: number;
    operatingExpenses?: number;
    operatingIncome?: number;
    netIncome?: number;
    eps?: number;
    epsDiluted?: number;

    // Balance Sheet
    totalAssets?: number;
    totalLiabilities?: number;
    totalEquity?: number;
    cash?: number;
    currentAssets?: number;
    currentLiabilities?: number;
    longTermDebt?: number;

    // Cash Flow
    operatingCashFlow?: number;
    investingCashFlow?: number;
    financingCashFlow?: number;
    freeCashFlow?: number;
    capex?: number;

    // Ratios
    currentRatio?: number;
    quickRatio?: number;
    debtToEquity?: number;
    returnOnEquity?: number;
    returnOnAssets?: number;
    grossMargin?: number;
    operatingMargin?: number;
    netMargin?: number;
  };
}

// =============================================================================
// SEC SEARCH SCHEMAS (ZOD)
// =============================================================================

export const SECFilingSearchSchema = z.object({
  query: z.string().optional().describe('Full-text search query'),
  cik: z.string().optional().describe('Company CIK number'),
  ticker: z.string().optional().describe('Stock ticker symbol'),
  companyName: z.string().optional().describe('Company name'),
  formTypes: z.array(z.string()).optional().describe('Form types to include'),
  dateRange: z.object({
    from: z.string().optional(),
    to: z.string().optional(),
  }).optional(),
  maxResults: z.number().min(1).max(1000).optional().default(100),
});

export const InsiderTransactionSearchSchema = z.object({
  cik: z.string().optional().describe('Company or person CIK'),
  ticker: z.string().optional().describe('Stock ticker'),
  ownerName: z.string().optional().describe('Insider name'),
  transactionType: z.enum(['buy', 'sell', 'all']).optional().default('all'),
  dateRange: z.object({
    from: z.string().optional(),
    to: z.string().optional(),
  }).optional(),
  minShares: z.number().optional(),
  minValue: z.number().optional(),
  maxResults: z.number().min(1).max(500).optional().default(100),
});

export const XBRLExtractSchema = z.object({
  cik: z.string().optional().describe('Company CIK'),
  ticker: z.string().optional().describe('Stock ticker'),
  accessionNumber: z.string().optional().describe('Filing accession number'),
  concepts: z.array(z.string()).optional().describe('XBRL concepts to extract'),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

export const CompanyFactsSchema = z.object({
  cik: z.string().optional().describe('Company CIK'),
  ticker: z.string().optional().describe('Stock ticker'),
  taxonomy: z.enum(['us-gaap', 'dei', 'srt', 'all']).optional().default('us-gaap'),
  concepts: z.array(z.string()).optional().describe('Specific concepts to retrieve'),
});

export type SECFilingSearchParams = z.infer<typeof SECFilingSearchSchema>;
export type InsiderTransactionSearchParams = z.infer<typeof InsiderTransactionSearchSchema>;
export type XBRLExtractParams = z.infer<typeof XBRLExtractSchema>;
export type CompanyFactsParams = z.infer<typeof CompanyFactsSchema>;

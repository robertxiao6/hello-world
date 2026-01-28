/**
 * Validators - Input validation utilities
 */

import { z } from 'zod';

// =============================================================================
// COMMON VALIDATORS
// =============================================================================

export const dateSchema = z.string().refine(
  (val) => {
    const date = new Date(val);
    return !isNaN(date.getTime());
  },
  { message: 'Invalid date format' }
);

export const dateRangeSchema = z.object({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
}).refine(
  (data) => {
    if (data.from && data.to) {
      return new Date(data.from) <= new Date(data.to);
    }
    return true;
  },
  { message: 'From date must be before or equal to to date' }
);

// Patent number formats
export const usPatentNumberSchema = z.string().refine(
  (val) => {
    // US patent formats: US1234567, 1234567, US1234567B2, etc.
    const patterns = [
      /^US?\d{6,8}[A-Z]\d?$/i,  // US patent with kind code
      /^US?\d{6,8}$/i,           // US patent without kind code
      /^RE\d{5,6}$/i,            // Reissue patent
      /^D\d{6,7}$/i,             // Design patent
      /^PP\d{5,6}$/i,            // Plant patent
    ];
    return patterns.some((p) => p.test(val.replace(/[,\s]/g, '')));
  },
  { message: 'Invalid US patent number format' }
);

export const applicationNumberSchema = z.string().refine(
  (val) => {
    // Application number formats: 14/123,456 or 14123456
    const normalized = val.replace(/[/,\s]/g, '');
    return /^\d{8,14}$/.test(normalized);
  },
  { message: 'Invalid application number format' }
);

// SEC identifiers
export const cikSchema = z.string().refine(
  (val) => {
    // CIK is a 10-digit number (with leading zeros)
    const normalized = val.replace(/^0+/, '');
    return /^\d{1,10}$/.test(normalized);
  },
  { message: 'Invalid CIK format' }
);

export const tickerSchema = z.string().refine(
  (val) => {
    // Stock ticker: 1-5 uppercase letters
    return /^[A-Z]{1,5}$/i.test(val);
  },
  { message: 'Invalid ticker symbol' }
);

export const accessionNumberSchema = z.string().refine(
  (val) => {
    // SEC accession number: 0000000000-00-000000
    return /^\d{10}-\d{2}-\d{6}$/.test(val);
  },
  { message: 'Invalid accession number format' }
);

// Court identifiers
export const docketNumberSchema = z.string().refine(
  (val) => {
    // Various docket formats: 1:20-cv-12345, 20-12345, etc.
    return /^[\d:a-z-]+$/i.test(val) && val.length >= 5;
  },
  { message: 'Invalid docket number format' }
);

export const citationSchema = z.string().refine(
  (val) => {
    // Legal citation formats: 123 F.3d 456, 123 S.Ct. 456, etc.
    return /^\d+\s+[\w.]+\s+\d+/.test(val);
  },
  { message: 'Invalid legal citation format' }
);

// Academic identifiers
export const doiSchema = z.string().refine(
  (val) => {
    // DOI format: 10.xxxx/xxxxx
    return /^10\.\d{4,}\/[^\s]+$/.test(val);
  },
  { message: 'Invalid DOI format' }
);

export const orcidSchema = z.string().refine(
  (val) => {
    // ORCID format: 0000-0000-0000-0000
    return /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(val);
  },
  { message: 'Invalid ORCID format' }
);

// Congress identifiers
export const billNumberSchema = z.object({
  congress: z.number().min(1).max(200),
  type: z.enum(['HR', 'S', 'HJRES', 'SJRES', 'HCONRES', 'SCONRES', 'HRES', 'SRES']),
  number: z.number().min(1),
});

export const bioguideIdSchema = z.string().refine(
  (val) => {
    // Bioguide ID format: A000001
    return /^[A-Z]\d{6}$/.test(val);
  },
  { message: 'Invalid Bioguide ID format' }
);

// =============================================================================
// VALIDATION HELPERS
// =============================================================================

export function validatePatentNumber(input: string): { valid: boolean; normalized?: string; error?: string } {
  try {
    usPatentNumberSchema.parse(input);
    const normalized = input.toUpperCase().replace(/[,\s]/g, '');
    return { valid: true, normalized };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { valid: false, error: error.errors[0].message };
    }
    return { valid: false, error: 'Validation failed' };
  }
}

export function validateCIK(input: string): { valid: boolean; normalized?: string; error?: string } {
  try {
    cikSchema.parse(input);
    // Normalize to 10-digit with leading zeros
    const normalized = input.replace(/^0+/, '').padStart(10, '0');
    return { valid: true, normalized };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { valid: false, error: error.errors[0].message };
    }
    return { valid: false, error: 'Validation failed' };
  }
}

export function validateDOI(input: string): { valid: boolean; normalized?: string; error?: string } {
  try {
    // Remove common DOI prefixes
    let normalized = input
      .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
      .replace(/^doi:/i, '');

    doiSchema.parse(normalized);
    return { valid: true, normalized };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { valid: false, error: error.errors[0].message };
    }
    return { valid: false, error: 'Validation failed' };
  }
}

export function validateDateRange(from?: string, to?: string): { valid: boolean; error?: string } {
  try {
    dateRangeSchema.parse({ from, to });
    return { valid: true };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { valid: false, error: error.errors[0].message };
    }
    return { valid: false, error: 'Validation failed' };
  }
}

// =============================================================================
// TYPE GUARDS
// =============================================================================

export function isValidPatentNumber(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return usPatentNumberSchema.safeParse(value).success;
}

export function isValidCIK(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return cikSchema.safeParse(value).success;
}

export function isValidTicker(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return tickerSchema.safeParse(value).success;
}

export function isValidDOI(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const normalized = (value as string)
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:/i, '');
  return doiSchema.safeParse(normalized).success;
}

// =============================================================================
// NORMALIZATION UTILITIES
// =============================================================================

export function normalizePatentNumber(input: string): string {
  // Remove spaces, commas, and normalize to uppercase
  let normalized = input.toUpperCase().replace(/[,\s]/g, '');

  // Add US prefix if not present and looks like a US patent
  if (/^\d{6,8}[A-Z]?\d?$/.test(normalized)) {
    normalized = `US${normalized}`;
  }

  return normalized;
}

export function normalizeCIK(input: string): string {
  // Remove leading zeros and re-pad to 10 digits
  return input.replace(/^0+/, '').padStart(10, '0');
}

export function normalizeDOI(input: string): string {
  return input
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:/i, '')
    .trim();
}

export function normalizeApplicationNumber(input: string): string {
  // Convert to standard format: 14/123,456
  const digits = input.replace(/\D/g, '');
  if (digits.length >= 8) {
    return `${digits.slice(0, 2)}/${digits.slice(2, 5)},${digits.slice(5)}`;
  }
  return input;
}

// =============================================================================
// SANITIZATION
// =============================================================================

export function sanitizeSearchQuery(query: string): string {
  // Remove potentially dangerous characters while preserving search operators
  return query
    .replace(/[<>]/g, '') // Remove HTML-like tags
    .replace(/[\x00-\x1F\x7F]/g, '') // Remove control characters
    .trim()
    .slice(0, 1000); // Limit length
}

export function sanitizeForRegex(input: string): string {
  // Escape special regex characters
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export default {
  validatePatentNumber,
  validateCIK,
  validateDOI,
  validateDateRange,
  normalizePatentNumber,
  normalizeCIK,
  normalizeDOI,
  sanitizeSearchQuery,
};

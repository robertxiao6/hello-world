/**
 * Tests for validators utility
 */

import { describe, it, expect } from 'vitest';
import {
  validatePatentNumber,
  validateCIK,
  validateDOI,
  validateDateRange,
  normalizePatentNumber,
  normalizeCIK,
  normalizeDOI,
  normalizeApplicationNumber,
  sanitizeSearchQuery,
  isValidPatentNumber,
  isValidCIK,
  isValidTicker,
  isValidDOI,
} from '../../src/utils/validators.js';

describe('Validators', () => {
  describe('Patent Number Validation', () => {
    it('should validate standard US patent numbers', () => {
      expect(validatePatentNumber('US10123456B2').valid).toBe(true);
      expect(validatePatentNumber('10123456').valid).toBe(true);
      expect(validatePatentNumber('US10123456').valid).toBe(true);
    });

    it('should validate reissue patents', () => {
      expect(validatePatentNumber('RE12345').valid).toBe(true);
      expect(validatePatentNumber('RE123456').valid).toBe(true);
    });

    it('should validate design patents', () => {
      expect(validatePatentNumber('D123456').valid).toBe(true);
      expect(validatePatentNumber('D1234567').valid).toBe(true);
    });

    it('should validate plant patents', () => {
      expect(validatePatentNumber('PP12345').valid).toBe(true);
      expect(validatePatentNumber('PP123456').valid).toBe(true);
    });

    it('should reject invalid patent numbers', () => {
      expect(validatePatentNumber('invalid').valid).toBe(false);
      expect(validatePatentNumber('123').valid).toBe(false);
      expect(validatePatentNumber('').valid).toBe(false);
    });

    it('should normalize patent numbers correctly', () => {
      expect(normalizePatentNumber('10,123,456')).toBe('US10123456');
      expect(normalizePatentNumber('us10123456b2')).toBe('US10123456B2');
      expect(normalizePatentNumber('10 123 456')).toBe('US10123456');
    });
  });

  describe('CIK Validation', () => {
    it('should validate CIK numbers', () => {
      expect(validateCIK('1234567890').valid).toBe(true);
      expect(validateCIK('123456').valid).toBe(true);
      expect(validateCIK('0000320193').valid).toBe(true);
    });

    it('should reject invalid CIK numbers', () => {
      expect(validateCIK('invalid').valid).toBe(false);
      expect(validateCIK('12345678901').valid).toBe(false); // Too long
    });

    it('should normalize CIK to 10 digits', () => {
      expect(normalizeCIK('320193')).toBe('0000320193');
      expect(normalizeCIK('0000320193')).toBe('0000320193');
      expect(normalizeCIK('00320193')).toBe('0000320193');
    });
  });

  describe('DOI Validation', () => {
    it('should validate DOI formats', () => {
      expect(validateDOI('10.1234/example.doi').valid).toBe(true);
      expect(validateDOI('10.12345/test-123').valid).toBe(true);
    });

    it('should handle DOI URLs', () => {
      const result = validateDOI('https://doi.org/10.1234/example');
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe('10.1234/example');
    });

    it('should handle doi: prefix', () => {
      const result = validateDOI('doi:10.1234/example');
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe('10.1234/example');
    });

    it('should reject invalid DOIs', () => {
      expect(validateDOI('invalid').valid).toBe(false);
      expect(validateDOI('11.1234/test').valid).toBe(false); // Wrong prefix
    });

    it('should normalize DOIs correctly', () => {
      expect(normalizeDOI('https://doi.org/10.1234/test')).toBe('10.1234/test');
      expect(normalizeDOI('doi:10.1234/test')).toBe('10.1234/test');
      expect(normalizeDOI('10.1234/test')).toBe('10.1234/test');
    });
  });

  describe('Date Range Validation', () => {
    it('should validate valid date ranges', () => {
      expect(validateDateRange('2020-01-01', '2023-12-31').valid).toBe(true);
      expect(validateDateRange('2020-01-01').valid).toBe(true);
      expect(validateDateRange(undefined, '2023-12-31').valid).toBe(true);
    });

    it('should reject invalid date ranges', () => {
      expect(validateDateRange('2023-12-31', '2020-01-01').valid).toBe(false);
    });

    it('should handle undefined dates', () => {
      expect(validateDateRange().valid).toBe(true);
    });
  });

  describe('Type Guards', () => {
    it('isValidPatentNumber should work correctly', () => {
      expect(isValidPatentNumber('US10123456B2')).toBe(true);
      expect(isValidPatentNumber('invalid')).toBe(false);
      expect(isValidPatentNumber(123)).toBe(false);
      expect(isValidPatentNumber(null)).toBe(false);
    });

    it('isValidCIK should work correctly', () => {
      expect(isValidCIK('320193')).toBe(true);
      expect(isValidCIK('invalid')).toBe(false);
      expect(isValidCIK(123)).toBe(false);
    });

    it('isValidTicker should work correctly', () => {
      expect(isValidTicker('AAPL')).toBe(true);
      expect(isValidTicker('MSFT')).toBe(true);
      expect(isValidTicker('aapl')).toBe(true);
      expect(isValidTicker('TOOLONG')).toBe(false);
      expect(isValidTicker('123')).toBe(false);
    });

    it('isValidDOI should work correctly', () => {
      expect(isValidDOI('10.1234/test')).toBe(true);
      expect(isValidDOI('https://doi.org/10.1234/test')).toBe(true);
      expect(isValidDOI('invalid')).toBe(false);
    });
  });

  describe('Application Number Normalization', () => {
    it('should normalize application numbers', () => {
      expect(normalizeApplicationNumber('14123456')).toBe('14/123,456');
      expect(normalizeApplicationNumber('14/123,456')).toBe('14/123,456');
      expect(normalizeApplicationNumber('14-123-456')).toBe('14/123,456');
    });
  });

  describe('Search Query Sanitization', () => {
    it('should remove dangerous characters', () => {
      expect(sanitizeSearchQuery('<script>alert(1)</script>')).toBe('scriptalert(1)/script');
      expect(sanitizeSearchQuery('normal query')).toBe('normal query');
    });

    it('should preserve search operators', () => {
      expect(sanitizeSearchQuery('patent AND blockchain')).toBe('patent AND blockchain');
      expect(sanitizeSearchQuery('"exact phrase"')).toBe('"exact phrase"');
    });

    it('should truncate long queries', () => {
      const longQuery = 'a'.repeat(1500);
      expect(sanitizeSearchQuery(longQuery).length).toBe(1000);
    });

    it('should trim whitespace', () => {
      expect(sanitizeSearchQuery('  query  ')).toBe('query');
    });
  });
});

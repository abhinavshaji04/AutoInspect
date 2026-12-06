import { describe, expect, it } from 'vitest';
import { escapeCsvCell } from '../utils/csvExport';

describe('escapeCsvCell', () => {
  it('returns empty string for null and undefined', () => {
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
  });

  it('escapes commas, quotes, and newlines safely', () => {
    expect(escapeCsvCell('Toyota, Corolla')).toBe('"Toyota, Corolla"');
    expect(escapeCsvCell('Front "Left" Tyre')).toBe('"Front ""Left"" Tyre"');
    expect(escapeCsvCell('Line 1\nLine 2')).toBe('"Line 1\nLine 2"');
  });

  it('leaves plain strings unchanged', () => {
    expect(escapeCsvCell('AI-20261206-ABCD')).toBe('AI-20261206-ABCD');
  });
});


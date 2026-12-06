import { describe, expect, it } from 'vitest';
import { DEFAULT_SCORING_CONFIG, INSPECTION_CHECKLIST_TEMPLATE } from '../constants/inspectionTemplate';
import type { ChecklistItemStatus, InspectionItem } from '../types/models';
import { calculateVehicleHealthScore, ROADWORTHINESS_DISCLAIMER } from '../utils/healthScoring';

function buildItems(statusOverride?: (key: string) => ChecklistItemStatus): InspectionItem[] {
  return INSPECTION_CHECKLIST_TEMPLATE.map((tpl, idx) => ({
    id: `item_${idx}`,
    inspectionId: 'insp_1',
    key: tpl.key,
    label: tpl.label,
    category: tpl.category,
    impactDomain: tpl.impactDomain,
    weight: tpl.weight,
    status: statusOverride ? statusOverride(tpl.key) : 'GOOD',
    remarks: '',
    defectDescription: '',
    photoIds: [],
    updatedAt: '2026-01-01T00:00:00Z',
  }));
}

describe('calculateVehicleHealthScore', () => {
  it('returns 100 and EXCELLENT when all 50 items are GOOD', () => {
    const items = buildItems(() => 'GOOD');
    const result = calculateVehicleHealthScore(items, DEFAULT_SCORING_CONFIG);

    expect(result.overallScore).toBe(100);
    expect(result.grade).toBe('EXCELLENT');
    expect(result.isComplete).toBe(true);
    expect(result.completedItems).toBe(50);
    expect(result.hasUnresolvedSafetyCritical).toBe(false);
    expect(result.gradeCappedBySafety).toBe(false);
    expect(result.disclaimer).toBe(ROADWORTHINESS_DISCLAIMER);
  });

  it('marks inspection incomplete when any item is PENDING', () => {
    const items = buildItems((key) => (key === 'ext_tyres' ? 'PENDING' : 'GOOD'));
    const result = calculateVehicleHealthScore(items, DEFAULT_SCORING_CONFIG);

    expect(result.isComplete).toBe(false);
    expect(result.completedItems).toBe(49);
    expect(result.totalItems).toBe(50);
  });

  it('never classifies vehicle as EXCELLENT if a safety-critical item is CRITICAL', () => {
    // Only 1 safety-critical item (ext_wipers) is CRITICAL; weighted score might otherwise be >= 90
    const items = buildItems((key) => (key === 'ext_wipers' ? 'CRITICAL' : 'GOOD'));
    const result = calculateVehicleHealthScore(items, DEFAULT_SCORING_CONFIG);

    expect(result.hasUnresolvedSafetyCritical).toBe(true);
    expect(result.safetyCriticalDefects).toBe(1);
    expect(result.grade).not.toBe('EXCELLENT');
    expect(result.overallScore).toBeLessThan(90);
    expect(result.gradeCappedBySafety).toBe(true);
  });

  it('classifies severely degraded vehicles as POOR', () => {
    const items = buildItems((key) => (key.startsWith('eng_') || key.startsWith('brk_') ? 'CRITICAL' : 'NEEDS_ATTENTION'));
    const result = calculateVehicleHealthScore(items, DEFAULT_SCORING_CONFIG);

    expect(result.overallScore).toBeLessThan(50);
    expect(result.grade).toBe('POOR');
  });

  it('produces category breakdowns for all 7 categories', () => {
    const items = buildItems(() => 'GOOD');
    const result = calculateVehicleHealthScore(items, DEFAULT_SCORING_CONFIG);

    expect(result.categoryBreakdown).toHaveLength(7);
    expect(result.categoryBreakdown.every((c) => c.percentage === 100)).toBe(true);
  });
});


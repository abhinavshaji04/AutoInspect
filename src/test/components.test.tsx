import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from '../components/common/StatusBadge';
import { HealthScoreCard } from '../components/inspections/HealthScoreCard';
import { INSPECTION_CHECKLIST_TEMPLATE } from '../constants/inspectionTemplate';
import { calculateVehicleHealthScore } from '../utils/healthScoring';

describe('UI Components', () => {
  it('renders StatusBadge with readable label', () => {
    render(<StatusBadge value="NEEDS_ATTENTION" />);
    expect(screen.getByText('NEEDS ATTENTION')).toBeInTheDocument();
  });

  it('renders critical safety warning and disclaimer inside HealthScoreCard', () => {
    const items = INSPECTION_CHECKLIST_TEMPLATE.map((tpl, idx) => ({
      id: `i_${idx}`,
      inspectionId: 'insp_test',
      key: tpl.key,
      label: tpl.label,
      category: tpl.category,
      impactDomain: tpl.impactDomain,
      weight: tpl.weight,
      status: tpl.key === 'saf_airbags' ? ('CRITICAL' as const) : ('GOOD' as const),
      remarks: '',
      defectDescription: '',
      photoIds: [],
      updatedAt: '2026-01-01',
    }));

    const scoreResult = calculateVehicleHealthScore(items);
    render(<HealthScoreCard scoreResult={scoreResult} />);

    expect(screen.getByText(/CRITICAL SAFETY WARNING/i)).toBeInTheDocument();
    expect(screen.getByText(/NOT a statutory roadworthiness certificate/i)).toBeInTheDocument();
  });
});


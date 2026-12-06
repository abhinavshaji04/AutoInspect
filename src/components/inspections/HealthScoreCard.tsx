import React from 'react';
import { AlertTriangle, Info, ShieldAlert } from 'lucide-react';
import type { HealthScoreResult } from '../../types/models';
import { StatusBadge } from '../common/StatusBadge';

export const HealthScoreCard: React.FC<{ scoreResult: HealthScoreResult }> = ({ scoreResult }) => {
  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div className="card-header">
        <div>
          <h2 className="card-title">Intelligent Vehicle Health Score</h2>
          <p className="card-subtitle">
            Weighted across Safety-Critical, Mechanical, and Cosmetic domains ({scoreResult.completedItems}/{scoreResult.totalItems} items checked)
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: '1.8rem', fontWeight: 700 }}>{scoreResult.overallScore}%</span>
          <StatusBadge value={scoreResult.grade} />
        </div>
      </div>

      {scoreResult.hasUnresolvedSafetyCritical && (
        <div className="alert alert-danger" style={{ marginBottom: 14 }}>
          <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>CRITICAL SAFETY WARNING:</strong> {scoreResult.safetyCriticalDefects} safety-critical issue(s)
            detected.{' '}
            {scoreResult.gradeCappedBySafety &&
              'Condition classification is capped below Excellent due to unresolved critical safety defects.'}
          </div>
        </div>
      )}

      {!scoreResult.isComplete && (
        <div className="alert alert-warning" style={{ marginBottom: 14 }}>
          <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            {scoreResult.totalItems - scoreResult.completedItems} checklist item(s) remain Pending. All items must
            be evaluated before final submission.
          </span>
        </div>
      )}

      <div className="grid-3" style={{ marginBottom: 16 }}>
        <div style={{ padding: 12, borderRadius: 8, background: 'var(--bg-surface-subtle)', border: '1px solid var(--border-color)' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Safety-Critical Issues</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, color: scoreResult.safetyCriticalDefects > 0 ? 'var(--danger-text)' : undefined }}>
            {scoreResult.safetyCriticalDefects}
          </div>
        </div>
        <div style={{ padding: 12, borderRadius: 8, background: 'var(--bg-surface-subtle)', border: '1px solid var(--border-color)' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Mechanical Issues</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>{scoreResult.mechanicalDefects}</div>
        </div>
        <div style={{ padding: 12, borderRadius: 8, background: 'var(--bg-surface-subtle)', border: '1px solid var(--border-color)' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Cosmetic Issues</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>{scoreResult.cosmeticDefects}</div>
        </div>
      </div>

      {/* Category Breakdown */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {scoreResult.categoryBreakdown.map((cat) => (
          <div key={cat.category}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 4 }}>
              <span style={{ fontWeight: 600 }}>{cat.label}</span>
              <span style={{ color: 'var(--text-secondary)' }}>
                {cat.maxScore > 0 ? `${cat.percentage}%` : 'Pending'} (Good: {cat.goodCount}, Attn: {cat.needsAttentionCount}, Crit: {cat.criticalCount})
              </span>
            </div>
            <div style={{ height: 7, borderRadius: 9999, background: 'var(--bg-surface-hover)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${cat.percentage}%`,
                  height: '100%',
                  background:
                    cat.criticalCount > 0
                      ? '#dc2626'
                      : cat.percentage >= 85
                        ? '#16a34a'
                        : cat.percentage >= 65
                          ? '#2563eb'
                          : '#d97706',
                  transition: 'width 200ms ease',
                }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="alert alert-info" style={{ marginTop: 16 }}>
        <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <span style={{ fontSize: '0.78rem' }}>{scoreResult.disclaimer}</span>
      </div>
    </div>
  );
};


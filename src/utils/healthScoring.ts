import {
  DEFAULT_SCORING_CONFIG,
  INSPECTION_CATEGORY_LABELS,
  INSPECTION_CATEGORY_ORDER,
} from '../constants/inspectionTemplate';
import type {
  CategoryScoreBreakdown,
  HealthGrade,
  HealthScoreResult,
  InspectionCategory,
  InspectionItem,
  ScoringWeightsConfig,
} from '../types/models';

export const ROADWORTHINESS_DISCLAIMER =
  'AutoInspect Health Score reflects technical condition observed during this physical inspection only. It is NOT a statutory roadworthiness certificate, government fitness pass, or legal warranty.';

function getDomainWeight(domain: InspectionItem['impactDomain'], config: ScoringWeightsConfig): number {
  switch (domain) {
    case 'SAFETY_CRITICAL':
      return config.safetyCriticalWeight;
    case 'MECHANICAL':
      return config.mechanicalWeight;
    case 'COSMETIC':
      return config.cosmeticWeight;
  }
}

export function classifyGrade(score: number, config: ScoringWeightsConfig): HealthGrade {
  if (score >= config.excellentThreshold) return 'EXCELLENT';
  if (score >= config.goodThreshold) return 'GOOD';
  if (score >= config.averageThreshold) return 'AVERAGE';
  return 'POOR';
}

export function calculateVehicleHealthScore(
  items: InspectionItem[],
  config: ScoringWeightsConfig = DEFAULT_SCORING_CONFIG
): HealthScoreResult {
  const categoryStats = new Map<
    InspectionCategory,
    {
      earned: number;
      possible: number;
      goodCount: number;
      needsAttentionCount: number;
      criticalCount: number;
      pendingCount: number;
    }
  >();

  for (const cat of INSPECTION_CATEGORY_ORDER) {
    categoryStats.set(cat, {
      earned: 0,
      possible: 0,
      goodCount: 0,
      needsAttentionCount: 0,
      criticalCount: 0,
      pendingCount: 0,
    });
  }

  let totalEarned = 0;
  let totalPossible = 0;
  let safetyCriticalDefects = 0;
  let mechanicalDefects = 0;
  let cosmeticDefects = 0;
  let hasUnresolvedSafetyCritical = false;
  let completedItems = 0;

  for (const item of items) {
    const cat = categoryStats.get(item.category);
    const domainMultiplier = getDomainWeight(item.impactDomain, config);
    const effectiveWeight = item.weight * domainMultiplier;

    if (item.status === 'PENDING') {
      if (cat) cat.pendingCount += 1;
      continue;
    }

    completedItems += 1;
    totalPossible += effectiveWeight;
    if (cat) cat.possible += effectiveWeight;

    let statusMultiplier = 1;
    if (item.status === 'GOOD') {
      statusMultiplier = 1;
      if (cat) cat.goodCount += 1;
    } else if (item.status === 'NEEDS_ATTENTION') {
      statusMultiplier = config.needsAttentionMultiplier;
      if (cat) cat.needsAttentionCount += 1;
      if (item.impactDomain === 'SAFETY_CRITICAL') safetyCriticalDefects += 1;
      else if (item.impactDomain === 'MECHANICAL') mechanicalDefects += 1;
      else cosmeticDefects += 1;
    } else if (item.status === 'CRITICAL') {
      statusMultiplier = config.criticalMultiplier;
      if (cat) cat.criticalCount += 1;
      if (item.impactDomain === 'SAFETY_CRITICAL') {
        safetyCriticalDefects += 1;
        hasUnresolvedSafetyCritical = true;
      } else if (item.impactDomain === 'MECHANICAL') {
        mechanicalDefects += 1;
      } else {
        cosmeticDefects += 1;
      }
    }

    const earned = effectiveWeight * statusMultiplier;
    totalEarned += earned;
    if (cat) cat.earned += earned;
  }

  const rawScore = totalPossible > 0 ? Math.round((totalEarned / totalPossible) * 100) : 0;
  let overallScore = Math.max(0, Math.min(100, rawScore));
  let grade = classifyGrade(overallScore, config);
  let gradeCappedBySafety = false;

  // Enforce non-negotiable rule:
  // A vehicle must NEVER receive an Excellent classification if it has unresolved critical safety defects.
  if (hasUnresolvedSafetyCritical && config.capGradeOnCriticalSafetyDefect) {
    if (grade === 'EXCELLENT') {
      grade = 'GOOD';
      gradeCappedBySafety = true;
    }
    if (overallScore >= config.excellentThreshold) {
      overallScore = config.excellentThreshold - 1;
      gradeCappedBySafety = true;
    }
  }

  const categoryBreakdown: CategoryScoreBreakdown[] = INSPECTION_CATEGORY_ORDER.map((category) => {
    const stat = categoryStats.get(category)!;
    const pct = stat.possible > 0 ? Math.round((stat.earned / stat.possible) * 100) : 0;
    return {
      category,
      label: INSPECTION_CATEGORY_LABELS[category],
      score: Number(stat.earned.toFixed(2)),
      maxScore: Number(stat.possible.toFixed(2)),
      percentage: pct,
      goodCount: stat.goodCount,
      needsAttentionCount: stat.needsAttentionCount,
      criticalCount: stat.criticalCount,
      pendingCount: stat.pendingCount,
    };
  });

  const totalItems = items.length;
  return {
    overallScore,
    grade,
    safetyCriticalDefects,
    mechanicalDefects,
    cosmeticDefects,
    hasUnresolvedSafetyCritical,
    gradeCappedBySafety,
    completedItems,
    totalItems,
    isComplete: totalItems > 0 && completedItems === totalItems,
    categoryBreakdown,
    disclaimer: ROADWORTHINESS_DISCLAIMER,
  };
}


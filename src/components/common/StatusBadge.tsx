import React from 'react';

const STATUS_VARIANTS: Record<string, string> = {
  // Positive / Complete
  EXCELLENT: 'badge-success',
  GOOD: 'badge-info',
  APPROVED: 'badge-success',
  COMPLETED: 'badge-success',
  RESOLVED: 'badge-success',
  VERIFIED: 'badge-success',
  ACTIVE: 'badge-success',
  READY_FOR_SALE: 'badge-success',

  // Warning / In Progress
  AVERAGE: 'badge-warning',
  NEEDS_ATTENTION: 'badge-warning',
  IN_PROGRESS: 'badge-warning',
  IN_INSPECTION: 'badge-info',
  IN_REPAIR: 'badge-warning',
  SUBMITTED: 'badge-info',
  SCHEDULED: 'badge-info',
  ASSIGNED: 'badge-info',
  MEDIUM: 'badge-warning',
  HIGH: 'badge-warning',

  // Critical / Negative
  POOR: 'badge-danger',
  CRITICAL: 'badge-danger',
  REJECTED: 'badge-danger',
  URGENT: 'badge-danger',
  OPEN: 'badge-danger',
  INACTIVE: 'badge-neutral',
  CANCELLED: 'badge-neutral',
  SOLD: 'badge-neutral',
  PENDING: 'badge-neutral',
  LOW: 'badge-neutral',

  // Appointment statuses
  pending: 'badge-warning',
  confirmed: 'badge-success',
  rejected: 'badge-danger',
  cancelled: 'badge-neutral',
  completed: 'badge-success',
  rescheduled: 'badge-info',
};

export const StatusBadge: React.FC<{ value: string; label?: string }> = ({ value, label }) => {
  const variant = STATUS_VARIANTS[value] || 'badge-neutral';
  const text = label || value.replace(/_/g, ' ').toUpperCase();
  return <span className={`badge ${variant}`}>{text}</span>;
};


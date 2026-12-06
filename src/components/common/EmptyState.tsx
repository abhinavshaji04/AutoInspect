import React from 'react';
import { Inbox } from 'lucide-react';

interface EmptyStateProps {
  title: string;
  description: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ title, description, icon, action }) => (
  <div className="state-box">
    <div className="state-icon">{icon ?? <Inbox size={24} />}</div>
    <h3 style={{ fontSize: '1rem' }}>{title}</h3>
    <p style={{ color: 'var(--text-muted)', maxWidth: 440, fontSize: '0.88rem' }}>{description}</p>
    {action && <div style={{ marginTop: 8 }}>{action}</div>}
  </div>
);


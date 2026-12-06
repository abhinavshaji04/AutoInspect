import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Failed to load data',
  message,
  onRetry,
}) => (
  <div className="state-box error" role="alert">
    <div className="state-icon">
      <AlertCircle size={24} />
    </div>
    <h3 style={{ fontSize: '1rem', color: 'var(--danger-text)' }}>{title}</h3>
    <p style={{ color: 'var(--danger-text)', maxWidth: 520, fontSize: '0.88rem' }}>{message}</p>
    {onRetry && (
      <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry} style={{ marginTop: 8 }}>
        <RefreshCw size={15} />
        Retry
      </button>
    )}
  </div>
);


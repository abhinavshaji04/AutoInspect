import React from 'react';
import { Loader2 } from 'lucide-react';

export const LoadingSpinner: React.FC<{ label?: string; fullPage?: boolean }> = ({
  label = 'Loading...',
  fullPage = false,
}) => (
  <div
    style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      padding: fullPage ? '80px 20px' : '40px 20px',
      minHeight: fullPage ? '60vh' : undefined,
      color: 'var(--text-muted)',
    }}
  >
    <Loader2 size={28} style={{ animation: 'spin 1s linear infinite', color: 'var(--blue-600)' }} />
    <span style={{ fontSize: '0.88rem' }}>{label}</span>
    <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
  </div>
);


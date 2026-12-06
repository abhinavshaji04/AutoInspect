import React from 'react';
import { X } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useToast();
  if (toasts.length === 0) return null;

  return (
    <div className="toast-container" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.type}`}>
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{toast.title}</div>
            {toast.description && (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                {toast.description}
              </div>
            )}
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ padding: 4 }}
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
};


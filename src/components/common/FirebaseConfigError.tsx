import React from 'react';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { missingFirebaseEnvVars } from '../../config/firebase';

export const FirebaseConfigError: React.FC = () => {
  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 580 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div className="sidebar-brand-icon" style={{ width: 42, height: 42 }}>
            <ShieldCheck size={22} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.3rem' }}>AutoInspect — Firebase Configuration Required</h1>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              Real backend connection required (no mock database fallback)
            </p>
          </div>
        </div>

        <div className="alert alert-warning" style={{ marginBottom: 18 }}>
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Missing Firebase environment variables:</strong>
            <div style={{ marginTop: 6, fontFamily: 'monospace', fontSize: '0.82rem' }}>
              {missingFirebaseEnvVars.join(', ')}
            </div>
          </div>
        </div>

        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 14 }}>
          AutoInspect strictly connects to a real Firebase project for Authentication, Cloud Firestore, Cloud
          Storage, and Cloud Functions. Copy <code>.env.example</code> to <code>.env</code> and supply your
          Firebase Web SDK credentials, then restart the Vite dev server.
        </p>

        <pre
          style={{
            background: 'var(--bg-surface-subtle)',
            border: '1px solid var(--border-color)',
            borderRadius: 8,
            padding: 14,
            fontSize: '0.8rem',
            overflowX: 'auto',
            color: 'var(--text-primary)',
          }}
        >
{`VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...`}
        </pre>
      </div>
    </div>
  );
};


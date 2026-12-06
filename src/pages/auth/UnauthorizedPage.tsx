import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';

export const UnauthorizedPage: React.FC = () => (
  <div className="state-box" style={{ maxWidth: 520, margin: '60px auto' }}>
    <div className="state-icon" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>
      <ShieldAlert size={26} />
    </div>
    <h2>Access Restricted</h2>
    <p style={{ color: 'var(--text-secondary)' }}>
      Your current role or permission profile does not grant access to this module. Contact your Administrator
      or Owner if you believe this is an error.
    </p>
    <Link to="/dashboard" className="btn btn-primary" style={{ textDecoration: 'none', marginTop: 8 }}>
      Return to Dashboard
    </Link>
  </div>
);


import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useCloudFunctions } from '../../config/firebase';
import { useAuth } from '../../contexts/AuthContext';
import {
  bootstrapInitialOwner,
  checkOwnerBootstrapFromFirestore,
  checkOwnerBootstrapStatus,
  loginWithEmail,
} from '../../services/authService';
import { getFriendlyErrorMessage } from '../../utils/errorHandling';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';

export const OwnerSetupPage: React.FC = () => {
  const navigate = useNavigate();
  const { refreshProfile } = useAuth();
  const [checking, setChecking] = useState(true);
  const [alreadyInitialized, setAlreadyInitialized] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const check = async () => {
      try {
        const initialized = await checkOwnerBootstrapStatus();
        if (mounted) setAlreadyInitialized(initialized);
      } catch {
        try {
          const initialized = await checkOwnerBootstrapFromFirestore();
          if (mounted) setAlreadyInitialized(initialized);
        } catch {
          if (mounted) setAlreadyInitialized(false);
        }
      } finally {
        if (mounted) setChecking(false);
      }
    };
    void check();
    return () => {
      mounted = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await bootstrapInitialOwner({
        email: email.trim(),
        password,
        displayName: displayName.trim(),
        phone: phone.trim(),
        setupToken: setupToken.trim() || undefined,
      });
      if (useCloudFunctions) {
        await loginWithEmail(email, password);
      } else {
        await refreshProfile();
      }
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Failed to initialize Owner account.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <LoadingSpinner label="Verifying platform bootstrap status..." />
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 490 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
          <div className="sidebar-brand-icon" style={{ width: 42, height: 42 }}>
            <ShieldCheck size={22} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.25rem' }}>Controlled Owner Setup</h1>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              One-time server-enforced administrative initialization
            </p>
          </div>
        </div>

        {alreadyInitialized ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="alert alert-warning">
              <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Owner Already Initialized</strong>
                <div style={{ marginTop: 4 }}>
                  A platform Owner account already exists. Ordinary users cannot register as Owner. Please sign
                  in or ask your Owner/Administrator to provision your employee account.
                </div>
              </div>
            </div>
            <Link to="/login" className="btn btn-primary" style={{ textDecoration: 'none' }}>
              Go to Sign In
            </Link>
          </div>
        ) : (
          <>
            <div className="alert alert-info" style={{ marginBottom: 16 }}>
              <Lock size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                {useCloudFunctions
                  ? 'This setup executes through the bootstrapOwner Cloud Function and permanently locks after the first Owner is created.'
                  : 'This one-time setup is enforced by Firestore Security Rules (settings/systemBootstrap) and permanently locks after the first Owner is created.'}
              </span>
            </div>

            {error && (
              <div className="alert alert-danger" style={{ marginBottom: 14 }}>
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-field">
                <label className="form-label">Owner Full Name *</label>
                <input
                  type="text"
                  className="form-input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Work Email *</label>
                <input
                  type="email"
                  className="form-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label">Phone Number</label>
                <input
                  type="tel"
                  className="form-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">Password (min 8 chars) *</label>
                  <input
                    type="password"
                    className="form-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={8}
                    required
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Confirm Password *</label>
                  <input
                    type="password"
                    className="form-input"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    minLength={8}
                    required
                  />
                </div>
              </div>
              {useCloudFunctions && (
                <div className="form-field">
                  <label className="form-label">Setup Token (if configured on Cloud Functions)</label>
                  <input
                    type="password"
                    className="form-input"
                    value={setupToken}
                    onChange={(e) => setSetupToken(e.target.value)}
                    placeholder="Optional BOOTSTRAP_SETUP_TOKEN"
                  />
                </div>
              )}
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Initializing Owner...' : 'Initialize Platform Owner'}
              </button>
            </form>

            <div style={{ marginTop: 16, textAlign: 'center' }}>
              <Link to="/login" style={{ fontSize: '0.85rem' }}>
                Already initialized? Sign in
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
};


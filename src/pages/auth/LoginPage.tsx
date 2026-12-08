import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  checkOwnerBootstrapFromFirestore,
  checkOwnerBootstrapStatus,
  loginWithEmail,
} from '../../services/authService';
import { getFriendlyErrorMessage } from '../../utils/errorHandling';

export const LoginPage: React.FC = () => {
  const { firebaseUser, profile, authError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { from?: { pathname: string }; authError?: string } | null;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(state?.authError ?? authError ?? null);
  const [ownerInitialized, setOwnerInitialized] = useState<boolean | null>(null);

  useEffect(() => {
    if (authError) setError(authError);
  }, [authError]);

  useEffect(() => {
    if (firebaseUser && profile) {
      navigate(state?.from?.pathname || '/dashboard', { replace: true });
    }
  }, [firebaseUser, profile, navigate, state]);

  useEffect(() => {
    let mounted = true;
    const check = async () => {
      try {
        const initialized = await checkOwnerBootstrapStatus();
        if (mounted) setOwnerInitialized(initialized);
      } catch {
        // Fallback read to settings/systemBootstrap if callable isn't deployed yet
        try {
          const initialized = await checkOwnerBootstrapFromFirestore();
          if (mounted) setOwnerInitialized(initialized);
        } catch {
          if (mounted) setOwnerInitialized(null);
        }
      }
    };
    void check();
    return () => {
      mounted = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Please enter your email address and password.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await loginWithEmail(email, password);
      navigate(state?.from?.pathname || '/dashboard', { replace: true });
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Failed to sign in.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <div className="sidebar-brand-icon" style={{ width: 42, height: 42 }}>
            <ShieldCheck size={22} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.35rem' }}>AutoInspect</h1>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Automotive Inspection &amp; Fleet Platform
            </p>
          </div>
        </div>

        <h2 style={{ fontSize: '1.1rem', marginBottom: 6 }}>Sign in to your account</h2>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 20 }}>
          Use your organization-provisioned Firebase credentials.
        </p>

        {error && (
          <div className="alert alert-danger" style={{ marginBottom: 16 }}>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="form-field">
            <label className="form-label" htmlFor="login-email">
              Work Email
            </label>
            <div style={{ position: 'relative' }}>
              <Mail
                size={16}
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                id="login-email"
                type="email"
                className="form-input"
                style={{ paddingLeft: 36 }}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@dealership.com"
                autoComplete="email"
                required
              />
            </div>
          </div>

          <div className="form-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="form-label" htmlFor="login-password">
                Password
              </label>
              <Link to="/forgot-password" style={{ fontSize: '0.8rem' }}>
                Forgot password?
              </Link>
            </div>
            <div style={{ position: 'relative' }}>
              <Lock
                size={16}
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                className="form-input"
                style={{ paddingLeft: 36, paddingRight: 38 }}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                style={{
                  position: 'absolute',
                  right: 8,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: 4,
                }}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button type="submit" className="btn btn-primary" disabled={submitting} style={{ width: '100%', padding: '11px' }}>
            {submitting ? 'Authenticating...' : 'Sign In'}
          </button>
        </form>

        {ownerInitialized === false && (
          <div
            className="alert alert-info"
            style={{ marginTop: 20, flexDirection: 'column', gap: 6 }}
          >
            <strong>Initial Setup Required</strong>
            <span>No platform Owner has been initialized yet.</span>
            <Link to="/setup-owner" style={{ fontWeight: 600 }}>
              Launch Controlled Owner Setup →
            </Link>
          </div>
        )}

        <div
          style={{
            marginTop: 20,
            paddingTop: 14,
            borderTop: '1px solid var(--border-color)',
            textAlign: 'center',
            fontSize: '0.84rem',
            color: 'var(--text-secondary)',
          }}
        >
          Customer looking for a vehicle inspection?{' '}
          <Link to="/book-appointment" style={{ fontWeight: 600 }}>
            Book an Appointment →
          </Link>
        </div>
      </div>
    </div>
  );
};


import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Mail, ShieldCheck } from 'lucide-react';
import { sendResetPassword } from '../../services/authService';
import { getFriendlyErrorMessage } from '../../utils/errorHandling';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await sendResetPassword(email);
      setSent(true);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Failed to send password reset email.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <div className="sidebar-brand-icon" style={{ width: 40, height: 40 }}>
            <ShieldCheck size={20} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.25rem' }}>Reset Password</h1>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>AutoInspect Account Recovery</p>
          </div>
        </div>

        {sent ? (
          <div className="alert alert-success" style={{ marginBottom: 16 }}>
            <span>
              If a Firebase account exists for <strong>{email}</strong>, a password reset link has been sent.
            </span>
          </div>
        ) : (
          <>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginBottom: 18 }}>
              Enter your registered work email and Firebase Authentication will send you a secure reset link.
            </p>
            {error && (
              <div className="alert alert-danger" style={{ marginBottom: 14 }}>
                <span>{error}</span>
              </div>
            )}
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="form-field">
                <label className="form-label" htmlFor="reset-email">
                  Email Address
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
                    id="reset-email"
                    type="email"
                    className="form-input"
                    style={{ paddingLeft: 36 }}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@dealership.com"
                    required
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Sending link...' : 'Send Reset Link'}
              </button>
            </form>
          </>
        )}

        <div style={{ marginTop: 20 }}>
          <Link to="/login" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.86rem' }}>
            <ArrowLeft size={15} />
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
};


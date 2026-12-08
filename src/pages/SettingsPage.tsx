import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck2, Save, Upload } from 'lucide-react';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { useAsyncData } from '../hooks/useAsyncData';
import { uploadCompanyLogo } from '../services/photoService';
import { getCompanySettings, saveCompanySettings } from '../services/settingsService';
import type { CompanySettings } from '../types/models';
import { getFriendlyErrorMessage } from '../utils/errorHandling';

export const SettingsPage: React.FC = () => {
  const { profile, refreshSettings } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();

  const { data: loadedSettings, loading, error, reload } = useAsyncData(() => getCompanySettings(), []);
  const [form, setForm] = useState<CompanySettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  useEffect(() => {
    if (loadedSettings) setForm(loadedSettings);
  }, [loadedSettings]);

  if (loading || !form) return <LoadingSpinner label="Loading platform settings..." fullPage />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const url = await uploadCompanyLogo(file);
      setForm((prev) => (prev ? { ...prev, logoUrl: url } : prev));
      showToast('success', 'Logo uploaded', 'Save settings to apply logo across reports and sidebar.');
    } catch (err) {
      showToast('error', 'Logo upload failed', getFriendlyErrorMessage(err));
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !form) return;
    setSaving(true);
    try {
      await saveCompanySettings(form, profile);
      await refreshSettings();
      showToast('success', 'Settings saved', 'Company profile, scoring weights, and preferences updated.');
    } catch (err) {
      showToast('error', 'Save failed', getFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Platform Settings</h1>
          <p className="page-subtitle">
            Configure company branding, scoring weights, inspection workflow policies, notifications, and data retention
          </p>
        </div>
        <div className="page-actions">
          <Link to="/booking-settings" className="btn btn-secondary" style={{ textDecoration: 'none' }}>
            <CalendarCheck2 size={16} />
            Booking Settings
          </Link>
          <button type="submit" form="settings-form" className="btn btn-primary" disabled={saving}>
            <Save size={16} />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>

      <form id="settings-form" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Company Profile & Branding */}
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 14 }}>Company Profile &amp; Report Branding</h2>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">Company Name</label>
              <input
                className="form-input"
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label">Tagline / Subtitle</label>
              <input
                className="form-input"
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label className="form-label">Contact Phone</label>
              <input
                className="form-input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label className="form-label">Contact Email</label>
              <input
                type="email"
                className="form-input"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label className="form-label">Currency Code (ISO)</label>
              <input
                className="form-input"
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                maxLength={5}
              />
            </div>
            <div className="form-field">
              <label className="form-label">Company Logo</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {form.logoUrl && (
                  <img
                    src={form.logoUrl}
                    alt="Company logo"
                    style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--border-color)' }}
                  />
                )}
                <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                  <Upload size={14} />
                  {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={handleLogoUpload} />
                </label>
              </div>
            </div>
            <div className="form-field full">
              <label className="form-label">PDF Report Legal &amp; Roadworthiness Disclaimer</label>
              <textarea
                className="form-textarea"
                rows={2}
                value={form.reportFooterDisclaimer}
                onChange={(e) => setForm({ ...form, reportFooterDisclaimer: e.target.value })}
              />
            </div>
          </div>
        </div>

        {/* Health Scoring Configuration */}
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 14 }}>Intelligent Health Scoring Configuration</h2>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">Safety-Critical Weight Multiplier</label>
              <input
                type="number"
                step="0.1"
                min={0.5}
                className="form-input"
                value={form.scoringConfig.safetyCriticalWeight}
                onChange={(e) =>
                  setForm({
                    ...form,
                    scoringConfig: { ...form.scoringConfig, safetyCriticalWeight: Number(e.target.value) },
                  })
                }
              />
            </div>
            <div className="form-field">
              <label className="form-label">Mechanical Weight Multiplier</label>
              <input
                type="number"
                step="0.1"
                min={0.5}
                className="form-input"
                value={form.scoringConfig.mechanicalWeight}
                onChange={(e) =>
                  setForm({
                    ...form,
                    scoringConfig: { ...form.scoringConfig, mechanicalWeight: Number(e.target.value) },
                  })
                }
              />
            </div>
            <div className="form-field">
              <label className="form-label">Cosmetic Weight Multiplier</label>
              <input
                type="number"
                step="0.1"
                min={0.1}
                className="form-input"
                value={form.scoringConfig.cosmeticWeight}
                onChange={(e) =>
                  setForm({
                    ...form,
                    scoringConfig: { ...form.scoringConfig, cosmeticWeight: Number(e.target.value) },
                  })
                }
              />
            </div>
            <div className="form-field">
              <label className="form-label">Excellent Grade Minimum Score</label>
              <input
                type="number"
                min={70}
                max={100}
                className="form-input"
                value={form.scoringConfig.excellentThreshold}
                onChange={(e) =>
                  setForm({
                    ...form,
                    scoringConfig: { ...form.scoringConfig, excellentThreshold: Number(e.target.value) },
                  })
                }
              />
            </div>
            <div className="form-field full">
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.scoringConfig.capGradeOnCriticalSafetyDefect}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      scoringConfig: { ...form.scoringConfig, capGradeOnCriticalSafetyDefect: e.target.checked },
                    })
                  }
                />
                <span>Never classify vehicle as Excellent when unresolved critical safety defects exist</span>
              </label>
            </div>
          </div>
        </div>

        {/* Operational, Theme & Data Retention Settings */}
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 14 }}>Operational, Theme &amp; Data Retention</h2>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">Active UI Theme</label>
              <select
                className="form-select"
                value={theme}
                onChange={(e) => setTheme(e.target.value as 'light' | 'dark')}
              >
                <option value="light">Light Enterprise Surface</option>
                <option value="dark">Dark Navy Surface</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Document Expiry Alert Window (Days)</label>
              <input
                type="number"
                min={7}
                max={90}
                className="form-input"
                value={form.expiryReminderDays}
                onChange={(e) => setForm({ ...form, expiryReminderDays: Number(e.target.value) })}
              />
            </div>
            <div className="form-field">
              <label className="form-label">Archive &amp; Audit Retention Period (Days)</label>
              <input
                type="number"
                min={365}
                className="form-input"
                value={form.dataRetentionDays}
                onChange={(e) => setForm({ ...form, dataRetentionDays: Number(e.target.value) })}
              />
            </div>
            <div className="form-field" style={{ justifyContent: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.requireApprovalBeforeReport}
                  onChange={(e) => setForm({ ...form, requireApprovalBeforeReport: e.target.checked })}
                />
                <span>Require Manager Approval before PDF report download</span>
              </label>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};


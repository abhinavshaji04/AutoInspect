import React, { useState } from 'react';
import { KeyRound, Save, Upload } from 'lucide-react';
import { StatusBadge } from '../components/common/StatusBadge';
import { ROLE_LABELS } from '../constants/roles';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { changeOwnPassword, updateOwnProfile } from '../services/authService';
import { uploadUserAvatar } from '../services/photoService';
import { getFriendlyErrorMessage } from '../utils/errorHandling';

export const ProfilePage: React.FC = () => {
  const { profile, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  if (!profile) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateOwnProfile(profile.uid, { displayName: displayName.trim(), phone: phone.trim() });
      await refreshProfile();
      showToast('success', 'Profile updated', 'Your personal details have been saved.');
    } catch (err) {
      showToast('error', 'Update failed', getFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await uploadUserAvatar(profile.uid, file);
      await updateOwnProfile(profile.uid, { avatarUrl: url });
      await refreshProfile();
      showToast('success', 'Avatar updated', 'Profile photo saved to Cloud Storage.');
    } catch (err) {
      showToast('error', 'Upload failed', getFriendlyErrorMessage(err));
    } finally {
      e.target.value = '';
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      showToast('warning', 'Weak password', 'New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('warning', 'Mismatch', 'New passwords do not match.');
      return;
    }
    setChangingPass(true);
    try {
      await changeOwnPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('success', 'Password changed', 'Your Firebase Authentication password has been updated.');
    } catch (err) {
      showToast('error', 'Password change failed', getFriendlyErrorMessage(err));
    } finally {
      setChangingPass(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Profile</h1>
          <p className="page-subtitle">Manage your account information and Firebase credentials</p>
        </div>
        <StatusBadge value={profile.role} label={ROLE_LABELS[profile.role]} />
      </div>

      <div className="grid-2">
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 14 }}>Profile Details</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
            {profile.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={profile.displayName}
                style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover' }}
              />
            ) : (
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: '50%',
                  background: 'var(--navy-900)',
                  color: '#fff',
                  display: 'grid',
                  placeItems: 'center',
                  fontWeight: 700,
                  fontSize: '1.2rem',
                }}
              >
                {profile.displayName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={14} />
              Upload Photo
              <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={handleAvatarUpload} />
            </label>
          </div>

          <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-field">
              <label className="form-label">Email Address</label>
              <input className="form-input" value={profile.email} disabled />
            </div>
            <div className="form-field">
              <label className="form-label">Full Name</label>
              <input className="form-input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
            </div>
            <div className="form-field">
              <label className="form-label">Phone</label>
              <input className="form-input" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary" disabled={saving} style={{ width: 'fit-content' }}>
              <Save size={15} />
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </div>

        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 14 }}>Security &amp; Password</h2>
          <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-field">
              <label className="form-label">Current Password</label>
              <input
                type="password"
                className="form-input"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label">New Password (min 8 chars)</label>
              <input
                type="password"
                className="form-input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={8}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label">Confirm New Password</label>
              <input
                type="password"
                className="form-input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={8}
                required
              />
            </div>
            <button type="submit" className="btn btn-navy" disabled={changingPass} style={{ width: 'fit-content' }}>
              <KeyRound size={15} />
              {changingPass ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};


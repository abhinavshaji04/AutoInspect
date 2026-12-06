import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { StatusBadge } from '../components/common/StatusBadge';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { updateOwnProfile } from '../services/authService';
import {
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToNotifications,
} from '../services/notificationService';
import type { AppNotification } from '../types/models';
import { formatDateTime } from '../utils/dateUtils';
import { getFriendlyErrorMessage } from '../utils/errorHandling';

export const NotificationsPage: React.FC = () => {
  const { profile, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'UNREAD'>('ALL');

  const [prefs, setPrefs] = useState({
    inspectionAssigned: profile?.notificationPreferences?.inspectionAssigned ?? true,
    inspectionCompleted: profile?.notificationPreferences?.inspectionCompleted ?? true,
    inspectionApproved: profile?.notificationPreferences?.inspectionApproved ?? true,
    criticalDefect: profile?.notificationPreferences?.criticalDefect ?? true,
    repairUpdates: profile?.notificationPreferences?.repairUpdates ?? true,
    expiryReminders: profile?.notificationPreferences?.expiryReminders ?? true,
  });
  const [savingPrefs, setSavingPrefs] = useState(false);

  useEffect(() => {
    if (!profile?.uid) return;
    setLoading(true);
    const unsub = subscribeToNotifications(
      profile.uid,
      (items) => {
        setNotifications(items);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(getFriendlyErrorMessage(err));
        setLoading(false);
      }
    );
    return () => unsub();
  }, [profile?.uid]);

  const handleSavePrefs = async () => {
    if (!profile) return;
    setSavingPrefs(true);
    try {
      await updateOwnProfile(profile.uid, { notificationPreferences: prefs });
      await refreshProfile();
      showToast('success', 'Preferences saved', 'Notification settings updated.');
    } catch (err) {
      showToast('error', 'Save failed', getFriendlyErrorMessage(err));
    } finally {
      setSavingPrefs(false);
    }
  };

  const visible = filter === 'UNREAD' ? notifications.filter((n) => !n.read) : notifications;

  if (loading) return <LoadingSpinner label="Connecting to real-time notifications..." fullPage />;
  if (error) return <ErrorState message={error} />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Notification Center</h1>
          <p className="page-subtitle">Real-time operational alerts for inspections, defects, repairs, and compliance expiries</p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void markAllNotificationsRead(notifications)}
            disabled={notifications.every((n) => n.read)}
          >
            <CheckCheck size={16} />
            Mark All Read
          </button>
        </div>
      </div>

      <div className="grid-3">
        <div className="card" style={{ gridColumn: 'span 2' }}>
          <div className="table-toolbar">
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className={`btn btn-sm ${filter === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setFilter('ALL')}
              >
                All ({notifications.length})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${filter === 'UNREAD' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setFilter('UNREAD')}
              >
                Unread ({notifications.filter((n) => !n.read).length})
              </button>
            </div>
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={<Bell size={24} />}
              title="No notifications"
              description="System notifications from Cloud Functions and workflow events will appear here automatically."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {visible.map((n) => (
                <div
                  key={n.id}
                  style={{
                    padding: 14,
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    background: n.read ? 'var(--bg-surface)' : 'var(--info-bg)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 12,
                    alignItems: 'flex-start',
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong>{n.title}</strong>
                      <StatusBadge value={n.type} />
                      {!n.read && <span className="badge badge-info">NEW</span>}
                    </div>
                    <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: 4 }}>{n.message}</p>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 6 }}>
                      {formatDateTime(n.createdAt)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {n.link && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={async () => {
                          if (!n.read) await markNotificationRead(n.id, true);
                          navigate(n.link!);
                        }}
                      >
                        Open
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void markNotificationRead(n.id, !n.read)}
                    >
                      {n.read ? 'Unread' : 'Mark Read'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--danger-text)' }}
                      onClick={() => void deleteNotification(n.id)}
                      aria-label="Delete notification"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 12 }}>Notification Preferences</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[
              ['inspectionAssigned', 'Inspection Assigned'],
              ['inspectionCompleted', 'Inspection Submitted / Completed'],
              ['inspectionApproved', 'Inspection Approved'],
              ['criticalDefect', 'Critical Defect Identified'],
              ['repairUpdates', 'Repair Assigned & Completed'],
              ['expiryReminders', 'Insurance & Registration Expiry'],
            ].map(([key, label]) => (
              <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={prefs[key as keyof typeof prefs]}
                  onChange={(e) => setPrefs((p) => ({ ...p, [key]: e.target.checked }))}
                />
                <span style={{ fontSize: '0.88rem' }}>{label}</span>
              </label>
            ))}
            <button type="button" className="btn btn-primary" style={{ marginTop: 8 }} onClick={handleSavePrefs} disabled={savingPrefs}>
              {savingPrefs ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};


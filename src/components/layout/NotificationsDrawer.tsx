import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, X } from 'lucide-react';
import { markAllNotificationsRead, markNotificationRead } from '../../services/notificationService';
import type { AppNotification } from '../../types/models';
import { formatRelativeTime } from '../../utils/dateUtils';
import { useToast } from '../../contexts/ToastContext';
import { getFriendlyErrorMessage } from '../../utils/errorHandling';

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: AppNotification[];
  error: string | null;
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  open,
  onClose,
  notifications,
  error,
}) => {
  const navigate = useNavigate();
  const { showToast } = useToast();

  if (!open) return null;

  const unread = notifications.filter((n) => !n.read).length;

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsRead(notifications);
    } catch (err) {
      showToast('error', 'Action Failed', getFriendlyErrorMessage(err));
    }
  };

  const handleOpenNotification = async (item: AppNotification) => {
    try {
      if (!item.read) {
        await markNotificationRead(item.id, true);
      }
      onClose();
      if (item.link) {
        navigate(item.link);
      }
    } catch (err) {
      showToast('error', 'Failed to update notification', getFriendlyErrorMessage(err));
    }
  };

  return (
    <div
      className="modal-backdrop"
      style={{ justifyContent: 'flex-end', padding: 0 }}
      onClick={onClose}
      role="dialog"
      aria-label="Notifications panel"
    >
      <div
        style={{
          width: '100%',
          maxWidth: 400,
          height: '100vh',
          background: 'var(--bg-surface)',
          borderLeft: '1px solid var(--border-color)',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: 'var(--shadow-lg)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bell size={18} />
            <h3>Notifications ({unread} unread)</h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {unread > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={handleMarkAll}>
                <CheckCheck size={15} />
                Mark all read
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {error && <div className="alert alert-danger">{error}</div>}
          {!error && notifications.length === 0 && (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>
              No notifications yet. Real-time system events (assignments, critical defects, approvals, expiries) will appear here.
            </div>
          )}
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => void handleOpenNotification(n)}
              style={{
                textAlign: 'left',
                padding: 12,
                borderRadius: 8,
                border: '1px solid var(--border-color)',
                background: n.read ? 'var(--bg-surface)' : 'var(--info-bg)',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontWeight: 600, fontSize: '0.86rem', color: 'var(--text-primary)' }}>
                  {n.title}
                </span>
                <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  {formatRelativeTime(n.createdAt)}
                </span>
              </div>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{n.message}</span>
            </button>
          ))}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'center' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              onClose();
              navigate('/notifications');
            }}
          >
            Open Notification Center
          </button>
        </div>
      </div>
    </div>
  );
};


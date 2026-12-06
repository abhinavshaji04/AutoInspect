import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, Settings, User } from 'lucide-react';
import { ROLE_LABELS } from '../../constants/roles';
import { useAuth } from '../../contexts/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';

export const UserProfileMenu: React.FC = () => {
  const { profile, logout } = useAuth();
  const { can, hasRole } = usePermissions();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  if (!profile) return null;

  const initials = profile.displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  return (
    <div className="dropdown" ref={ref}>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        style={{ padding: '4px 10px 4px 5px', gap: 8 }}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        {profile.avatarUrl ? (
          <img
            src={profile.avatarUrl}
            alt={profile.displayName}
            style={{ width: 28, height: 28, borderRadius: '50%', objectFit: 'cover' }}
          />
        ) : (
          <span
            style={{
              width: 28,
              height: 28,
              borderRadius: '50%',
              background: 'var(--navy-900)',
              color: '#fff',
              fontSize: '0.74rem',
              fontWeight: 700,
              display: 'grid',
              placeItems: 'center',
            }}
          >
            {initials || 'U'}
          </span>
        )}
        <span style={{ textAlign: 'left', lineHeight: 1.2 }}>
          <span style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600 }}>{profile.displayName}</span>
          <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
            {ROLE_LABELS[profile.role]}
          </span>
        </span>
      </button>

      {open && (
        <div className="dropdown-menu">
          <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border-color)', marginBottom: 4 }}>
            <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{profile.displayName}</div>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{profile.email}</div>
          </div>
          <button
            type="button"
            className="dropdown-item"
            onClick={() => {
              setOpen(false);
              navigate('/profile');
            }}
          >
            <User size={15} />
            My Profile
          </button>
          {(can('manageSettings') || hasRole('OWNER', 'ADMINISTRATOR')) && (
            <button
              type="button"
              className="dropdown-item"
              onClick={() => {
                setOpen(false);
                navigate('/settings');
              }}
            >
              <Settings size={15} />
              Platform Settings
            </button>
          )}
          <button
            type="button"
            className="dropdown-item"
            style={{ color: 'var(--danger-text)' }}
            onClick={async () => {
              setOpen(false);
              await logout();
              navigate('/login');
            }}
          >
            <LogOut size={15} />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
};


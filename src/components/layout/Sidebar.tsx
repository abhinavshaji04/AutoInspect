import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  BarChart3,
  Bell,
  CalendarCheck2,
  Car,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  History,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Users,
  UserSquare2,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  unreadCount: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  unreadCount,
}) => {
  const { settings } = useAuth();
  const { can, hasRole } = usePermissions();

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={19} />, visible: true },
    { to: '/vehicles', label: 'Vehicles', icon: <Car size={19} />, visible: true },
    { to: '/inspections', label: 'Inspections', icon: <ClipboardCheck size={19} />, visible: true },
    {
      to: '/appointments',
      label: 'Appointments',
      icon: <CalendarCheck2 size={19} />,
      visible:
        hasRole('OWNER', 'ADMINISTRATOR', 'INSPECTION_MANAGER', 'INSPECTION_TECHNICIAN') ||
        can('manageInspections'),
    },
    { to: '/inspection-history', label: 'Inspection History', icon: <History size={19} />, visible: true },
    { to: '/defects', label: 'Defect Management', icon: <AlertOctagon size={19} />, visible: true },
    { to: '/maintenance', label: 'Maintenance', icon: <Wrench size={19} />, visible: true },
    { to: '/customers', label: 'Customers', icon: <Users size={19} />, visible: true },
    {
      to: '/employees',
      label: 'Employees',
      icon: <UserSquare2 size={19} />,
      visible: hasRole('OWNER', 'ADMINISTRATOR', 'INSPECTION_MANAGER') || can('manageEmployees'),
    },
    {
      to: '/analytics',
      label: 'Analytics',
      icon: <BarChart3 size={19} />,
      visible: can('viewAnalytics') || hasRole('OWNER', 'ADMINISTRATOR', 'INSPECTION_MANAGER', 'VIEWER'),
    },
    {
      to: '/notifications',
      label: 'Notifications',
      icon: <Bell size={19} />,
      badge: unreadCount > 0 ? unreadCount : undefined,
      visible: true,
    },
    {
      to: '/settings',
      label: 'Settings',
      icon: <Settings size={19} />,
      visible: can('manageSettings') || hasRole('OWNER', 'ADMINISTRATOR'),
    },
  ];

  return (
    <>
      <div className={`sidebar-overlay ${mobileOpen ? 'open' : ''}`} onClick={onCloseMobile} />
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-brand">
            {settings.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt={settings.companyName}
                style={{ width: 34, height: 34, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
              />
            ) : (
              <div className="sidebar-brand-icon">
                <ShieldCheck size={19} />
              </div>
            )}
            {!collapsed && <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{settings.companyName || 'AutoInspect'}</span>}
          </div>
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {navItems
            .filter((item) => item.visible)
            .map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onCloseMobile}
                className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                title={collapsed ? item.label : undefined}
              >
                {item.icon}
                {!collapsed && <span>{item.label}</span>}
                {!collapsed && item.badge !== undefined && (
                  <span className="sidebar-badge">{item.badge > 99 ? '99+' : item.badge}</span>
                )}
              </NavLink>
            ))}
        </nav>

        {!collapsed && (
          <div className="sidebar-footer">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Activity size={14} style={{ color: '#4ade80' }} />
              <span>Firebase Live Sync</span>
            </div>
          </div>
        )}
      </aside>
    </>
  );
};


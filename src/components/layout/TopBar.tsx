import React, { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, ChevronRight, Menu, Moon, Search, Sun } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { UserProfileMenu } from './UserProfileMenu';

interface TopBarProps {
  onOpenMobileMenu: () => void;
  onOpenSearch: () => void;
  onOpenNotifications: () => void;
  unreadCount: number;
}

const ROUTE_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  vehicles: 'Vehicles',
  inspections: 'Inspections',
  'inspection-history': 'Inspection History',
  defects: 'Defect Management',
  maintenance: 'Maintenance',
  customers: 'Customers',
  employees: 'Employees',
  analytics: 'Analytics',
  notifications: 'Notifications',
  settings: 'Settings',
  profile: 'My Profile',
};

export const TopBar: React.FC<TopBarProps> = ({
  onOpenMobileMenu,
  onOpenSearch,
  onOpenNotifications,
  unreadCount,
}) => {
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();

  const breadcrumbs = useMemo(() => {
    const parts = location.pathname.split('/').filter(Boolean);
    return parts.map((segment, index) => {
      const path = '/' + parts.slice(0, index + 1).join('/');
      const label = ROUTE_LABELS[segment] || (segment.length > 18 ? `${segment.slice(0, 8)}...` : segment);
      return { path, label, isLast: index === parts.length - 1 };
    });
  }, [location.pathname]);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
        >
          <Menu size={20} />
        </button>

        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link to="/dashboard">AutoInspect</Link>
          {breadcrumbs.map((bc) => (
            <React.Fragment key={bc.path}>
              <ChevronRight size={14} />
              {bc.isLast ? (
                <span className="breadcrumbs-current">{bc.label}</span>
              ) : (
                <Link to={bc.path}>{bc.label}</Link>
              )}
            </React.Fragment>
          ))}
        </nav>
      </div>

      <div className="topbar-right">
        <button
          type="button"
          className="search-trigger"
          onClick={onOpenSearch}
          aria-label="Global search"
        >
          <span className="search-trigger-left">
            <Search size={15} />
            <span className="search-trigger-label">Search vehicles, inspections...</span>
          </span>
          <span className="kbd-hint">Ctrl K</span>
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
        >
          {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onOpenNotifications}
          aria-label="Open notifications"
          title="Notifications"
        >
          <Bell size={18} />
          {unreadCount > 0 && <span className="notif-dot">{unreadCount > 9 ? '9+' : unreadCount}</span>}
        </button>

        <UserProfileMenu />
      </div>
    </header>
  );
};


import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertOctagon, CalendarCheck2, Car, ClipboardCheck, Loader2, Search, UserSquare2, Users } from 'lucide-react';
import { usePermissions } from '../../hooks/usePermissions';
import {
  executeGlobalSearch,
  type GlobalSearchResult,
  type SearchResultCategory,
} from '../../services/searchService';
import { getFriendlyErrorMessage } from '../../utils/errorHandling';
import { Modal } from '../common/Modal';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
}

const CATEGORY_ICON: Record<SearchResultCategory, React.ReactNode> = {
  VEHICLE: <Car size={16} />,
  CUSTOMER: <Users size={16} />,
  INSPECTION: <ClipboardCheck size={16} />,
  APPOINTMENT: <CalendarCheck2 size={16} />,
  EMPLOYEE: <UserSquare2 size={16} />,
  DEFECT: <AlertOctagon size={16} />,
};

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({ open, onClose }) => {
  const [queryText, setQueryText] = useState('');
  const [filter, setFilter] = useState<SearchResultCategory | 'ALL'>('ALL');
  const [results, setResults] = useState<GlobalSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { hasRole } = usePermissions();
  const navigate = useNavigate();

  const canReadEmployees = hasRole('OWNER', 'ADMINISTRATOR', 'INSPECTION_MANAGER');

  useEffect(() => {
    if (!open) {
      setQueryText('');
      setResults([]);
      setError(null);
      return;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = queryText.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setError(null);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await executeGlobalSearch(trimmed, { canReadEmployees });
        setResults(res);
      } catch (err) {
        setError(getFriendlyErrorMessage(err, 'Search failed.'));
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [queryText, open, canReadEmployees]);

  const filtered = filter === 'ALL' ? results : results.filter((r) => r.category === filter);

  return (
    <Modal open={open} onClose={onClose} title="Global Search" size="lg">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ position: 'relative' }}>
          <Search
            size={17}
            style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
          />
          <input
            type="search"
            className="form-input"
            style={{ paddingLeft: 38 }}
            placeholder="Search registration number, VIN, vehicle, customer, inspection ID, defect, or employee..."
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            autoFocus
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {(['ALL', 'VEHICLE', 'INSPECTION', 'APPOINTMENT', 'CUSTOMER', 'DEFECT', 'EMPLOYEE'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              className={`btn btn-sm ${filter === cat ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFilter(cat)}
            >
              {cat === 'ALL' ? 'All Records' : cat}
            </button>
          ))}
        </div>

        {loading && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-muted)', padding: 12 }}>
            <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />
            <span>Searching Firestore records...</span>
          </div>
        )}

        {error && <div className="alert alert-danger">{error}</div>}

        {!loading && !error && queryText.trim().length >= 2 && filtered.length === 0 && (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
            No matching Firestore records found for "{queryText}".
          </div>
        )}

        {!loading && queryText.trim().length < 2 && (
          <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.86rem' }}>
            Enter at least 2 characters to search across vehicles, inspections, customers, defects, and employees.
          </div>
        )}

        {filtered.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {filtered.map((item) => (
              <button
                key={`${item.category}-${item.id}`}
                type="button"
                className="btn btn-ghost"
                style={{
                  justifyContent: 'flex-start',
                  padding: '10px 12px',
                  border: '1px solid var(--border-color)',
                  borderRadius: 8,
                  textAlign: 'left',
                  width: '100%',
                }}
                onClick={() => {
                  onClose();
                  navigate(item.link);
                }}
              >
                <span style={{ color: 'var(--blue-600)' }}>{CATEGORY_ICON[item.category]}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{item.title}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{item.subtitle}</div>
                </div>
                <span className="badge badge-neutral">{item.category}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
};


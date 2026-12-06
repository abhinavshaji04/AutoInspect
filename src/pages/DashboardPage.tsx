import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  Car,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  RefreshCw,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { StatusBadge } from '../components/common/StatusBadge';
import { useAsyncData } from '../hooks/useAsyncData';
import { usePermissions } from '../hooks/usePermissions';
import { listActivityLogs } from '../services/activityLogService';
import { listCustomers } from '../services/customerService';
import { listDefects } from '../services/defectService';
import { listInspections } from '../services/inspectionService';
import { listVehicles } from '../services/vehicleService';
import { formatDateTime } from '../utils/dateUtils';

const GRADE_COLORS: Record<string, string> = {
  EXCELLENT: '#16a34a',
  GOOD: '#2563eb',
  AVERAGE: '#d97706',
  POOR: '#dc2626',
};

export const DashboardPage: React.FC = () => {
  const { can } = usePermissions();

  const { data, loading, error, reload } = useAsyncData(async () => {
    const [vehicles, inspections, defects, customers, activities] = await Promise.all([
      listVehicles(),
      listInspections(),
      listDefects(),
      listCustomers(),
      can('viewActivityLogs') ? listActivityLogs(12).catch(() => []) : Promise.resolve([]),
    ]);
    return { vehicles, inspections, defects, customers, activities };
  }, []);

  const stats = useMemo(() => {
    if (!data) return null;
    const { vehicles, inspections, defects, customers } = data;

    const pendingInspections = inspections.filter((i) => i.status === 'SCHEDULED').length;
    const inProgressInspections = inspections.filter((i) => i.status === 'IN_PROGRESS' || i.status === 'SUBMITTED').length;
    const completedInspections = inspections.filter((i) => i.status === 'APPROVED').length;

    const scoredInspections = inspections.filter((i) => typeof i.healthScore === 'number');
    const avgHealthScore =
      scoredInspections.length > 0
        ? Math.round(scoredInspections.reduce((sum, i) => sum + (i.healthScore || 0), 0) / scoredInspections.length)
        : null;

    const criticalDefects = defects.filter(
      (d) => d.severity === 'CRITICAL' && d.status !== 'RESOLVED' && d.status !== 'VERIFIED'
    ).length;

    // Group inspections by YYYY-MM for Monthly Inspection Trends, Completion Trends, and Avg Health Trend
    const monthMap = new Map<
      string,
      { month: string; total: number; completed: number; scoreSum: number; scoreCount: number }
    >();

    for (const insp of inspections) {
      const dateStr = insp.createdAt || insp.scheduledDate;
      if (!dateStr) continue;
      const monthKey = dateStr.slice(0, 7);
      const entry = monthMap.get(monthKey) || {
        month: monthKey,
        total: 0,
        completed: 0,
        scoreSum: 0,
        scoreCount: 0,
      };
      entry.total += 1;
      if (insp.status === 'APPROVED' || insp.status === 'SUBMITTED') {
        entry.completed += 1;
      }
      if (typeof insp.healthScore === 'number') {
        entry.scoreSum += insp.healthScore;
        entry.scoreCount += 1;
      }
      monthMap.set(monthKey, entry);
    }

    const monthlySeries = Array.from(monthMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((m) => ({
        month: m.month,
        inspections: m.total,
        completed: m.completed,
        avgScore: m.scoreCount > 0 ? Math.round(m.scoreSum / m.scoreCount) : 0,
      }));

    // Vehicle condition distribution from actual vehicles' latestConditionGrade
    const conditionCounts: Record<string, number> = {
      EXCELLENT: 0,
      GOOD: 0,
      AVERAGE: 0,
      POOR: 0,
    };
    for (const v of vehicles) {
      if (v.latestConditionGrade && conditionCounts[v.latestConditionGrade] !== undefined) {
        conditionCounts[v.latestConditionGrade] += 1;
      }
    }
    const conditionData = Object.entries(conditionCounts)
      .filter(([, count]) => count > 0)
      .map(([name, value]) => ({ name, value }));

    // Defect statistics by severity
    const severityMap: Record<string, number> = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
    for (const d of defects) {
      severityMap[d.severity] = (severityMap[d.severity] || 0) + 1;
    }
    const defectStatsData = Object.entries(severityMap).map(([severity, count]) => ({
      severity,
      count,
    }));

    return {
      totalVehicles: vehicles.length,
      totalInspections: inspections.length,
      pendingInspections,
      completedInspections,
      inProgressInspections,
      avgHealthScore,
      criticalDefects,
      totalCustomers: customers.length,
      monthlySeries,
      conditionData,
      defectStatsData,
      recentInspections: inspections.slice(0, 6),
    };
  }, [data]);

  if (loading) return <LoadingSpinner label="Loading real-time operational metrics from Firestore..." fullPage />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data || !stats) return null;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Operational Dashboard</h1>
          <p className="page-subtitle">
            Live fleet health, inspection pipeline, and defect telemetry computed from Firestore records
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={reload}>
            <RefreshCw size={16} />
            Refresh
          </button>
          {can('manageInspections') && (
            <Link to="/inspections" className="btn btn-primary" style={{ textDecoration: 'none' }}>
              <ClipboardCheck size={16} />
              Manage Inspections
            </Link>
          )}
        </div>
      </div>

      {/* KPI Grid (8 core metrics) */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Total Vehicles</div>
            <div className="kpi-value">{stats.totalVehicles}</div>
            <div className="kpi-meta">Active fleet records</div>
          </div>
          <div className="kpi-icon"><Car size={20} /></div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Total Inspections</div>
            <div className="kpi-value">{stats.totalInspections}</div>
            <div className="kpi-meta">All recorded inspections</div>
          </div>
          <div className="kpi-icon"><ClipboardCheck size={20} /></div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Pending Inspections</div>
            <div className="kpi-value">{stats.pendingInspections}</div>
            <div className="kpi-meta">Scheduled &amp; awaiting start</div>
          </div>
          <div className="kpi-icon"><Clock size={20} /></div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">In Progress</div>
            <div className="kpi-value">{stats.inProgressInspections}</div>
            <div className="kpi-meta">Active &amp; awaiting approval</div>
          </div>
          <div className="kpi-icon"><Activity size={20} /></div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Completed (Approved)</div>
            <div className="kpi-value">{stats.completedInspections}</div>
            <div className="kpi-meta">Verified inspection reports</div>
          </div>
          <div className="kpi-icon" style={{ background: 'var(--success-bg)', color: 'var(--success-text)' }}>
            <CheckCircle2 size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Avg Health Score</div>
            <div className="kpi-value">{stats.avgHealthScore !== null ? `${stats.avgHealthScore}%` : '—'}</div>
            <div className="kpi-meta">Across scored inspections</div>
          </div>
          <div className="kpi-icon"><TrendingUp size={20} /></div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Critical Defects</div>
            <div className="kpi-value" style={{ color: stats.criticalDefects > 0 ? 'var(--danger-text)' : undefined }}>
              {stats.criticalDefects}
            </div>
            <div className="kpi-meta">Unresolved critical issues</div>
          </div>
          <div className="kpi-icon" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>
            <AlertOctagon size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Total Customers</div>
            <div className="kpi-value">{stats.totalCustomers}</div>
            <div className="kpi-meta">Registered accounts</div>
          </div>
          <div className="kpi-icon"><Users size={20} /></div>
        </div>
      </div>

      {/* Charts Row 1 */}
      <div className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Monthly Inspection Trends</h2>
              <p className="card-subtitle">Total vs completed inspections per month</p>
            </div>
          </div>
          {stats.monthlySeries.length === 0 ? (
            <EmptyState
              title="No inspection trend data yet"
              description="Monthly trends will populate automatically as inspections are created in Firestore."
            />
          ) : (
            <div style={{ width: '100%', height: 270 }}>
              <ResponsiveContainer>
                <BarChart data={stats.monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                  <XAxis dataKey="month" stroke="var(--text-muted)" fontSize={12} />
                  <YAxis allowDecimals={false} stroke="var(--text-muted)" fontSize={12} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="inspections" name="Total" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="completed" name="Completed" fill="#16a34a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Vehicle Condition Distribution</h2>
              <p className="card-subtitle">Latest approved health grades across fleet</p>
            </div>
          </div>
          {stats.conditionData.length === 0 ? (
            <EmptyState
              title="No graded vehicles yet"
              description="Complete and approve vehicle inspections to see fleet condition distribution."
            />
          ) : (
            <div style={{ width: '100%', height: 270 }}>
              <ResponsiveContainer>
                <PieChart>
                  <Pie
                    data={stats.conditionData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={92}
                    paddingAngle={3}
                  >
                    {stats.conditionData.map((entry) => (
                      <Cell key={entry.name} fill={GRADE_COLORS[entry.name] || '#64748b'} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid-3" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Inspection Completion Trend</h2>
              <p className="card-subtitle">Completed inspections over time</p>
            </div>
          </div>
          {stats.monthlySeries.length === 0 ? (
            <EmptyState title="No completion data" description="No completed inspections recorded yet." />
          ) : (
            <div style={{ width: '100%', height: 220 }}>
              <ResponsiveContainer>
                <AreaChart data={stats.monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                  <XAxis dataKey="month" stroke="var(--text-muted)" fontSize={11} />
                  <YAxis allowDecimals={false} stroke="var(--text-muted)" fontSize={11} />
                  <Tooltip />
                  <Area type="monotone" dataKey="completed" name="Completed" stroke="#2563eb" fill="#dbeafe" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Defect Statistics</h2>
              <p className="card-subtitle">Defects grouped by severity</p>
            </div>
          </div>
          {data.defects.length === 0 ? (
            <EmptyState title="No defects logged" description="Recorded vehicle defects will appear here." />
          ) : (
            <div style={{ width: '100%', height: 220 }}>
              <ResponsiveContainer>
                <BarChart data={stats.defectStatsData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                  <XAxis dataKey="severity" stroke="var(--text-muted)" fontSize={11} />
                  <YAxis allowDecimals={false} stroke="var(--text-muted)" fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="count" name="Defects" fill="#dc2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Vehicle Health Score Trend</h2>
              <p className="card-subtitle">Monthly average health score</p>
            </div>
          </div>
          {stats.monthlySeries.every((m) => m.avgScore === 0) ? (
            <EmptyState title="No health scores yet" description="Scores appear once inspections are evaluated." />
          ) : (
            <div style={{ width: '100%', height: 220 }}>
              <ResponsiveContainer>
                <LineChart data={stats.monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                  <XAxis dataKey="month" stroke="var(--text-muted)" fontSize={11} />
                  <YAxis domain={[0, 100]} stroke="var(--text-muted)" fontSize={11} />
                  <Tooltip />
                  <Line type="monotone" dataKey="avgScore" name="Avg Score" stroke="#16a34a" strokeWidth={2.5} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Recent Inspections & Recent Activities */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Recent Inspections</h2>
              <p className="card-subtitle">Latest inspection workflows</p>
            </div>
            <Link to="/inspections" className="btn btn-ghost btn-sm" style={{ textDecoration: 'none' }}>
              View all
            </Link>
          </div>
          {stats.recentInspections.length === 0 ? (
            <EmptyState
              title="No inspections recorded"
              description="Schedule your first vehicle inspection to begin tracking fleet health."
            />
          ) : (
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Report</th>
                    <th>Vehicle</th>
                    <th>Inspector</th>
                    <th>Score</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentInspections.map((insp) => (
                    <tr key={insp.id}>
                      <td>
                        <Link to={`/inspections/${insp.id}`} style={{ fontWeight: 600 }}>
                          {insp.reportNumber}
                        </Link>
                      </td>
                      <td>
                        <div>{insp.vehicleLabel}</div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{insp.registrationNumber}</div>
                      </td>
                      <td>{insp.inspectorName}</td>
                      <td>{typeof insp.healthScore === 'number' ? `${insp.healthScore}%` : '—'}</td>
                      <td><StatusBadge value={insp.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Recent Activity Log</h2>
              <p className="card-subtitle">Audited platform actions</p>
            </div>
          </div>
          {data.activities.length === 0 ? (
            <EmptyState
              title="No activity logs available"
              description={
                can('viewActivityLogs')
                  ? 'Platform actions (vehicles, inspections, defects, employees) will be audited here.'
                  : 'Activity logs are restricted to management roles.'
              }
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {data.activities.map((log) => (
                <div
                  key={log.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-surface-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontWeight: 600, fontSize: '0.84rem' }}>{log.details}</span>
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    {log.actorName} ({log.actorRole}) · {log.action}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};


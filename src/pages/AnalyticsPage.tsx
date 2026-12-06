import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import { BarChart3, Download, FileSpreadsheet } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { useAsyncData } from '../hooks/useAsyncData';
import { usePermissions } from '../hooks/usePermissions';
import { listDefects } from '../services/defectService';
import { listInspections } from '../services/inspectionService';
import { listMaintenanceRecords } from '../services/maintenanceService';
import { listVehicles } from '../services/vehicleService';
import { downloadCsv } from '../utils/csvExport';
import { formatCurrency } from '../utils/dateUtils';

export const AnalyticsPage: React.FC = () => {
  const { settings } = useAuth();
  const { can } = usePermissions();

  const { data, loading, error, reload } = useAsyncData(async () => {
    const [inspections, defects, maintenance, vehicles] = await Promise.all([
      listInspections(),
      listDefects(),
      listMaintenanceRecords(),
      listVehicles(false),
    ]);
    return { inspections, defects, maintenance, vehicles };
  }, []);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const report = useMemo(() => {
    if (!data) return null;

    const inRange = (dateStr?: string) => {
      if (!dateStr) return true;
      const d = dateStr.slice(0, 10);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    };

    const inspections = data.inspections.filter((i) => inRange(i.createdAt || i.scheduledDate));
    const defects = data.defects.filter((d) => inRange(d.createdAt));
    const maintenance = data.maintenance.filter((m) => inRange(m.scheduledDate));

    // Daily & Monthly inspection volume
    const dailyMap = new Map<string, number>();
    const monthlyMap = new Map<string, { month: string; total: number; approved: number; avgScoreSum: number; scored: number }>();
    const inspectorMap = new Map<string, { name: string; total: number; approved: number; scoreSum: number; scored: number }>();

    for (const insp of inspections) {
      const day = (insp.createdAt || insp.scheduledDate).slice(0, 10);
      if (day) dailyMap.set(day, (dailyMap.get(day) || 0) + 1);

      const month = day.slice(0, 7);
      if (month) {
        const m = monthlyMap.get(month) || { month, total: 0, approved: 0, avgScoreSum: 0, scored: 0 };
        m.total += 1;
        if (insp.status === 'APPROVED') m.approved += 1;
        if (typeof insp.healthScore === 'number') {
          m.avgScoreSum += insp.healthScore;
          m.scored += 1;
        }
        monthlyMap.set(month, m);
      }

      const inspName = insp.inspectorName || 'Unassigned';
      const emp = inspectorMap.get(inspName) || { name: inspName, total: 0, approved: 0, scoreSum: 0, scored: 0 };
      emp.total += 1;
      if (insp.status === 'APPROVED') emp.approved += 1;
      if (typeof insp.healthScore === 'number') {
        emp.scoreSum += insp.healthScore;
        emp.scored += 1;
      }
      inspectorMap.set(inspName, emp);
    }

    const monthlyInspections = Array.from(monthlyMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((m) => ({
        month: m.month,
        total: m.total,
        approved: m.approved,
        completionRate: m.total > 0 ? Math.round((m.approved / m.total) * 100) : 0,
        avgScore: m.scored > 0 ? Math.round(m.avgScoreSum / m.scored) : 0,
      }));

    const dailyInspections = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-30)
      .map(([date, count]) => ({ date, count }));

    const inspectorPerformance = Array.from(inspectorMap.values()).map((e) => ({
      name: e.name,
      total: e.total,
      approved: e.approved,
      avgScore: e.scored > 0 ? Math.round(e.scoreSum / e.scored) : 0,
    }));

    const defectFreqMap = new Map<string, number>();
    for (const d of defects) {
      defectFreqMap.set(d.category, (defectFreqMap.get(d.category) || 0) + 1);
    }
    const defectFrequency = Array.from(defectFreqMap.entries()).map(([category, count]) => ({
      category: category.replace(/_/g, ' '),
      count,
    }));

    const criticalDefects = defects.filter((d) => d.severity === 'CRITICAL');
    const totalRepairCost = defects.reduce((s, d) => s + (d.actualRepairCost ?? d.estimatedCost ?? 0), 0);
    const totalMaintenanceCost = maintenance.reduce((s, m) => s + (m.cost || 0), 0);
    const approvedCount = inspections.filter((i) => i.status === 'APPROVED').length;
    const completionRate = inspections.length > 0 ? Math.round((approvedCount / inspections.length) * 100) : 0;

    return {
      inspections,
      defects,
      maintenance,
      monthlyInspections,
      dailyInspections,
      inspectorPerformance,
      defectFrequency,
      criticalDefects,
      totalRepairCost,
      totalMaintenanceCost,
      completionRate,
    };
  }, [data, startDate, endDate]);

  const handleExportCsv = () => {
    if (!report) return;
    downloadCsv(
      `autoinspect_analytics_${new Date().toISOString().slice(0, 10)}.csv`,
      ['Report Number', 'Vehicle', 'Registration', 'Inspector', 'Status', 'Health Score', 'Grade', 'Critical Defects', 'Date'],
      report.inspections.map((i) => [
        i.reportNumber,
        i.vehicleLabel,
        i.registrationNumber,
        i.inspectorName,
        i.status,
        i.healthScore ?? '',
        i.conditionGrade ?? '',
        i.criticalDefectCount,
        i.scheduledDate,
      ])
    );
  };

  const handleExportPdf = () => {
    if (!report) return;
    const doc = new jsPDF();
    doc.setFillColor(15, 30, 54);
    doc.rect(0, 0, 210, 24, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(15);
    doc.text(`${settings.companyName} — Analytics & Business Report`, 14, 15);

    doc.setTextColor(30, 41, 59);
    doc.setFontSize(10);
    let y = 34;
    const lines = [
      `Date Filter: ${startDate || 'All time'} to ${endDate || 'Present'}`,
      `Total Inspections: ${report.inspections.length} (Completion Rate: ${report.completionRate}%)`,
      `Total Defects: ${report.defects.length} (Critical: ${report.criticalDefects.length})`,
      `Total Repair Cost: ${formatCurrency(report.totalRepairCost, settings.currency)}`,
      `Total Maintenance Cost: ${formatCurrency(report.totalMaintenanceCost, settings.currency)}`,
    ];
    lines.forEach((l) => {
      doc.text(l, 14, y);
      y += 7;
    });

    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.text('Inspector Performance', 14, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    report.inspectorPerformance.forEach((emp) => {
      doc.text(`${emp.name}: ${emp.total} assigned, ${emp.approved} approved, Avg Score ${emp.avgScore}%`, 14, y);
      y += 6;
    });

    doc.save(`autoinspect_business_report_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  if (loading) return <LoadingSpinner label="Computing analytics from Firestore..." fullPage />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!report) return null;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Analytics &amp; Business Reports</h1>
          <p className="page-subtitle">Real-time operational metrics, defect frequency, inspector throughput, and cost analysis</p>
        </div>
        {can('exportReports') && (
          <div className="page-actions">
            <button type="button" className="btn btn-secondary" onClick={handleExportCsv}>
              <FileSpreadsheet size={16} />
              Export CSV
            </button>
            <button type="button" className="btn btn-navy" onClick={handleExportPdf}>
              <Download size={16} />
              Export PDF
            </button>
          </div>
        )}
      </div>

      {/* Date Filters */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 14 }}>
          <div className="form-field">
            <label className="form-label">Start Date</label>
            <input type="date" className="form-input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div className="form-field">
            <label className="form-label">End Date</label>
            <input type="date" className="form-input" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
          {(startDate || endDate) && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setStartDate('');
                setEndDate('');
              }}
            >
              Clear Dates
            </button>
          )}
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Inspections in Range</div>
            <div className="kpi-value">{report.inspections.length}</div>
            <div className="kpi-meta">Completion rate: {report.completionRate}%</div>
          </div>
          <div className="kpi-icon"><BarChart3 size={20} /></div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Critical Defects</div>
            <div className="kpi-value">{report.criticalDefects.length}</div>
            <div className="kpi-meta">Out of {report.defects.length} total defects</div>
          </div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Defect Repair Costs</div>
            <div className="kpi-value">{formatCurrency(report.totalRepairCost, settings.currency)}</div>
            <div className="kpi-meta">Recorded actual &amp; estimated</div>
          </div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Maintenance Spend</div>
            <div className="kpi-value">{formatCurrency(report.totalMaintenanceCost, settings.currency)}</div>
            <div className="kpi-meta">Across {report.maintenance.length} service records</div>
          </div>
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Monthly Inspections &amp; Health Trend</h2>
          </div>
          {report.monthlyInspections.length === 0 ? (
            <EmptyState title="No data in range" description="No inspection records match the selected date range." />
          ) : (
            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer>
                <LineChart data={report.monthlyInspections}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                  <XAxis dataKey="month" stroke="var(--text-muted)" fontSize={12} />
                  <YAxis stroke="var(--text-muted)" fontSize={12} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="total" name="Total" stroke="#2563eb" strokeWidth={2} />
                  <Line type="monotone" dataKey="avgScore" name="Avg Health %" stroke="#16a34a" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Defect Frequency by Category</h2>
          </div>
          {report.defectFrequency.length === 0 ? (
            <EmptyState title="No defects in range" description="No defects recorded in the selected period." />
          ) : (
            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer>
                <BarChart data={report.defectFrequency}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                  <XAxis dataKey="category" stroke="var(--text-muted)" fontSize={11} />
                  <YAxis allowDecimals={false} stroke="var(--text-muted)" fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="count" name="Defects" fill="#dc2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Inspector Performance Breakdown</h2>
        </div>
        {report.inspectorPerformance.length === 0 ? (
          <EmptyState title="No inspector activity" description="Inspector statistics appear once inspections are assigned." />
        ) : (
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Inspector</th>
                  <th>Total Inspections</th>
                  <th>Approved</th>
                  <th>Approval Rate</th>
                  <th>Avg Health Score</th>
                </tr>
              </thead>
              <tbody>
                {report.inspectorPerformance.map((row) => (
                  <tr key={row.name}>
                    <td><strong>{row.name}</strong></td>
                    <td>{row.total}</td>
                    <td>{row.approved}</td>
                    <td>{row.total > 0 ? Math.round((row.approved / row.total) * 100) : 0}%</td>
                    <td>{row.avgScore}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};


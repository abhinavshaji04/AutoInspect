import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowLeft,
  CheckCircle2,
  Download,
  Play,
  Printer,
  Save,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { Modal } from '../components/common/Modal';
import { StatusBadge } from '../components/common/StatusBadge';
import { HealthScoreCard } from '../components/inspections/HealthScoreCard';
import { PhotoUploader } from '../components/inspections/PhotoUploader';
import {
  INSPECTION_CATEGORY_LABELS,
  INSPECTION_CATEGORY_ORDER,
} from '../constants/inspectionTemplate';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useUnsavedChanges } from '../contexts/UnsavedChangesContext';
import { useAsyncData } from '../hooks/useAsyncData';
import { usePermissions } from '../hooks/usePermissions';
import { getCustomerById } from '../services/customerService';
import { createDefect, listDefects } from '../services/defectService';
import {
  deleteInspection,
  getInspectionById,
  getInspectionItems,
  listReportHistory,
  recordGeneratedReport,
  reviewInspectionReport,
  saveInspectionDraft,
  startInspection,
  submitCompletedInspection,
  updateInspectionChecklistItem,
} from '../services/inspectionService';
import { listInspectionPhotos } from '../services/photoService';
import { getVehicleById } from '../services/vehicleService';
import type {
  ChecklistItemStatus,
  DefectPriority,
  DefectSeverity,
  InspectionCategory,
  InspectionItem,
} from '../types/models';
import { formatDate, formatDateTime } from '../utils/dateUtils';
import { getFriendlyErrorMessage } from '../utils/errorHandling';
import { calculateVehicleHealthScore } from '../utils/healthScoring';
import { downloadInspectionPdf, printInspectionPdf } from '../utils/pdfGenerator';

type WorkspaceTab = InspectionCategory | 'PHOTOS' | 'SUMMARY';

export const InspectionWorkspacePage: React.FC = () => {
  const { inspectionId } = useParams<{ inspectionId: string }>();
  const navigate = useNavigate();
  const { profile, settings } = useAuth();
  const { can } = usePermissions();
  const { showToast } = useToast();
  const { setHasUnsavedChanges } = useUnsavedChanges();

  const { data, loading, error, reload } = useAsyncData(async () => {
    if (!inspectionId) throw new Error('Inspection ID missing.');
    const inspection = await getInspectionById(inspectionId);
    if (!inspection) throw new Error('Inspection not found.');
    const [items, photos, defects, vehicle, reports] = await Promise.all([
      getInspectionItems(inspectionId),
      listInspectionPhotos(inspectionId),
      listDefects({ inspectionId }),
      getVehicleById(inspection.vehicleId),
      listReportHistory(inspectionId).catch(() => []),
    ]);
    const customer = inspection.customerId ? await getCustomerById(inspection.customerId).catch(() => null) : null;
    return { inspection, items, photos, defects, vehicle, customer, reports };
  }, [inspectionId]);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('EXTERIOR');
  const [localItems, setLocalItems] = useState<InspectionItem[]>([]);
  const [generalRemarks, setGeneralRemarks] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [odometer, setOdometer] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  // Reject modal
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Quick log defect modal
  const [defectModalItem, setDefectModalItem] = useState<InspectionItem | null>(null);
  const [defectSeverity, setDefectSeverity] = useState<DefectSeverity>('HIGH');
  const [defectPriority, setDefectPriority] = useState<DefectPriority>('HIGH');
  const [defectDesc, setDefectDesc] = useState('');
  const [creatingDefect, setCreatingDefect] = useState(false);

  useEffect(() => {
    if (!data) return;
    setLocalItems(data.items);
    setGeneralRemarks(data.inspection.generalRemarks || '');
    setRecommendations(data.inspection.recommendations || '');
    setOdometer(
      data.inspection.odometerAtInspection !== undefined ? String(data.inspection.odometerAtInspection) : ''
    );
    setHasUnsavedChanges(false);
    return () => setHasUnsavedChanges(false);
  }, [data, setHasUnsavedChanges]);

  const scoreResult = useMemo(
    () => calculateVehicleHealthScore(localItems, settings.scoringConfig),
    [localItems, settings.scoringConfig]
  );

  if (loading) return <LoadingSpinner label="Loading digital inspection workspace..." fullPage />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data || !profile) return null;

  const { inspection, photos, defects, vehicle, customer, reports } = data;
  const isAssignedInspector = inspection.inspectorId === profile.uid;
  const isEditable =
    inspection.status !== 'APPROVED' &&
    (can('manageInspections') || (can('conductInspections') && isAssignedInspector));

  const handleStart = async () => {
    try {
      await startInspection(inspection.id, profile);
      showToast('info', 'Inspection started', 'Digital checklist is now active.');
      await reload();
    } catch (err) {
      showToast('error', 'Failed to start', getFriendlyErrorMessage(err));
    }
  };

  const handleItemChange = async (
    item: InspectionItem,
    updates: Partial<Pick<InspectionItem, 'status' | 'remarks' | 'defectDescription'>>
  ) => {
    if (!isEditable) return;
    setHasUnsavedChanges(true);
    setLocalItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, ...updates } : it)));

    try {
      await updateInspectionChecklistItem(item.id, updates);
    } catch (err) {
      showToast('error', 'Item sync failed', getFriendlyErrorMessage(err));
    }
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    try {
      await saveInspectionDraft(
        inspection.id,
        localItems,
        {
          generalRemarks,
          recommendations,
          odometerAtInspection: odometer ? Number(odometer) : undefined,
        },
        settings.scoringConfig
      );
      setHasUnsavedChanges(false);
      showToast('success', 'Progress saved', 'Checklist and health score synced to Firestore.');
      await reload();
    } catch (err) {
      showToast('error', 'Save failed', getFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitInspection = async () => {
    setSubmitting(true);
    try {
      await submitCompletedInspection(
        inspection,
        localItems,
        {
          generalRemarks,
          recommendations,
          odometerAtInspection: odometer ? Number(odometer) : undefined,
        },
        profile,
        settings.scoringConfig
      );
      setHasUnsavedChanges(false);
      showToast('success', 'Inspection submitted', 'Report sent for manager review and approval.');
      await reload();
    } catch (err) {
      showToast('error', 'Submission blocked', getFriendlyErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async () => {
    try {
      await reviewInspectionReport(inspection, 'APPROVED', profile);
      showToast('success', 'Inspection approved', 'Vehicle health score updated and report finalized.');
      await reload();
    } catch (err) {
      showToast('error', 'Approval failed', getFriendlyErrorMessage(err));
    }
  };

  const handleReject = async () => {
    try {
      await reviewInspectionReport(inspection, 'REJECTED', profile, rejectReason);
      setRejectOpen(false);
      setRejectReason('');
      showToast('warning', 'Inspection returned', 'Returned to inspector with rejection remarks.');
      await reload();
    } catch (err) {
      showToast('error', 'Action failed', getFriendlyErrorMessage(err));
    }
  };

  const handleGeneratePdf = async (mode: 'download' | 'print') => {
    if (settings.requireApprovalBeforeReport && inspection.status !== 'APPROVED') {
      showToast('warning', 'Approval required', 'Company policy requires manager approval before exporting reports.');
      return;
    }
    setPdfBusy(true);
    try {
      const input = {
        inspection: {
          ...inspection,
          healthScore: scoreResult.overallScore,
          conditionGrade: scoreResult.grade,
          scoreBreakdown: scoreResult,
          generalRemarks,
          recommendations,
        },
        vehicle,
        customer,
        items: localItems,
        defects,
        photos,
        settings,
      };
      if (mode === 'download') await downloadInspectionPdf(input);
      else await printInspectionPdf(input);

      await recordGeneratedReport(inspection, profile).catch(() => undefined);
      await reload();
    } catch (err) {
      showToast('error', 'PDF generation failed', getFriendlyErrorMessage(err));
    } finally {
      setPdfBusy(false);
    }
  };

  const handleLogDefect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!defectModalItem) return;
    setCreatingDefect(true);
    try {
      await createDefect(
        {
          title: `${defectModalItem.label} Issue`,
          description: defectDesc.trim() || defectModalItem.defectDescription || defectModalItem.remarks || 'Defect identified during inspection',
          severity: defectSeverity,
          priority: defectPriority,
          status: 'OPEN',
          category: defectModalItem.category,
          vehicleId: inspection.vehicleId,
          vehicleLabel: inspection.vehicleLabel,
          inspectionId: inspection.id,
          inspectionItemKey: defectModalItem.key,
          remarks: defectModalItem.remarks,
          photoUrls: [],
        },
        profile
      );
      showToast('success', 'Defect logged', 'Linked defect record created in Defect Management.');
      setDefectModalItem(null);
      setDefectDesc('');
      await reload();
    } catch (err) {
      showToast('error', 'Failed to create defect', getFriendlyErrorMessage(err));
    } finally {
      setCreatingDefect(false);
    }
  };

  const categoryItems =
    activeTab !== 'PHOTOS' && activeTab !== 'SUMMARY'
      ? localItems.filter((it) => it.category === activeTab)
      : [];

  return (
    <div>
      <div className="page-header">
        <div>
          <Link to="/inspections" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', marginBottom: 6 }}>
            <ArrowLeft size={14} />
            Back to Inspections
          </Link>
          <h1 className="page-title">
            {inspection.reportNumber} — {inspection.vehicleLabel}
          </h1>
          <p className="page-subtitle">
            Reg: <strong>{inspection.registrationNumber}</strong> · Inspector: {inspection.inspectorName} · Scheduled:{' '}
            {formatDate(inspection.scheduledDate)}
            {inspection.bookingReference && (
              <>
                {' · '}
                <Link to="/appointments" style={{ fontWeight: 600 }}>
                  Booking: {inspection.bookingReference}
                </Link>
              </>
            )}
          </p>
        </div>

        <div className="page-actions">
          <StatusBadge value={inspection.status} />
          {inspection.status === 'SCHEDULED' && isEditable && (
            <button type="button" className="btn btn-primary" onClick={handleStart}>
              <Play size={16} />
              Start Inspection
            </button>
          )}
          {isEditable && (
            <>
              <button type="button" className="btn btn-secondary" onClick={handleSaveDraft} disabled={saving}>
                <Save size={16} />
                {saving ? 'Saving...' : 'Save Progress'}
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSubmitInspection} disabled={submitting}>
                <Send size={16} />
                {submitting ? 'Submitting...' : 'Submit Inspection'}
              </button>
            </>
          )}
          {inspection.status === 'SUBMITTED' && can('approveInspections') && (
            <>
              <button type="button" className="btn btn-primary" onClick={handleApprove}>
                <CheckCircle2 size={16} />
                Approve Report
              </button>
              <button type="button" className="btn btn-danger" onClick={() => setRejectOpen(true)}>
                <XCircle size={16} />
                Reject
              </button>
            </>
          )}
          {can('exportReports') && (
            <>
              <button type="button" className="btn btn-navy" onClick={() => void handleGeneratePdf('download')} disabled={pdfBusy}>
                <Download size={16} />
                {pdfBusy ? 'Building PDF...' : 'Download PDF'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => void handleGeneratePdf('print')} disabled={pdfBusy}>
                <Printer size={16} />
                Print
              </button>
            </>
          )}
          {can('manageInspections') && (
            <button type="button" className="btn btn-danger" onClick={() => setDeleteOpen(true)}>
              <Trash2 size={16} />
              Delete
            </button>
          )}
        </div>
      </div>

      {inspection.status === 'REJECTED' && inspection.rejectionReason && (
        <div className="alert alert-danger" style={{ marginBottom: 16 }}>
          <XCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Returned for Revision:</strong> {inspection.rejectionReason}
          </div>
        </div>
      )}

      <HealthScoreCard scoreResult={scoreResult} />

      {/* Category & Workflow Tabs */}
      <div className="tabs" role="tablist">
        {INSPECTION_CATEGORY_ORDER.map((cat) => {
          const catItems = localItems.filter((i) => i.category === cat);
          const pending = catItems.filter((i) => i.status === 'PENDING').length;
          return (
            <button
              key={cat}
              type="button"
              className={`tab-btn ${activeTab === cat ? 'active' : ''}`}
              onClick={() => setActiveTab(cat)}
            >
              {INSPECTION_CATEGORY_LABELS[cat]} ({catItems.length - pending}/{catItems.length})
            </button>
          );
        })}
        <button
          type="button"
          className={`tab-btn ${activeTab === 'PHOTOS' ? 'active' : ''}`}
          onClick={() => setActiveTab('PHOTOS')}
        >
          Photos ({photos.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'SUMMARY' ? 'active' : ''}`}
          onClick={() => setActiveTab('SUMMARY')}
        >
          Remarks, Defects &amp; Reports
        </button>
      </div>

      {activeTab !== 'PHOTOS' && activeTab !== 'SUMMARY' && (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">{INSPECTION_CATEGORY_LABELS[activeTab]} Checklist</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {categoryItems.map((item) => (
              <div
                key={item.id}
                style={{
                  padding: 14,
                  borderRadius: 8,
                  border: '1px solid var(--border-color)',
                  background:
                    item.status === 'CRITICAL'
                      ? 'var(--danger-bg)'
                      : item.status === 'NEEDS_ATTENTION'
                        ? 'var(--warning-bg)'
                        : 'var(--bg-surface-subtle)',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{item.label}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      Domain: {item.impactDomain.replace('_', ' ')} · Weight: {item.weight}x
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {(['GOOD', 'NEEDS_ATTENTION', 'CRITICAL', 'PENDING'] as ChecklistItemStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={!isEditable}
                        className={`btn btn-sm ${
                          item.status === st
                            ? st === 'CRITICAL'
                              ? 'btn-danger'
                              : st === 'GOOD'
                                ? 'btn-primary'
                                : 'btn-navy'
                            : 'btn-secondary'
                        }`}
                        onClick={() => void handleItemChange(item, { status: st })}
                      >
                        {st.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="form-grid" style={{ marginTop: 10 }}>
                  <div className="form-field">
                    <label className="form-label">Inspector Remarks</label>
                    <input
                      className="form-input"
                      disabled={!isEditable}
                      value={item.remarks}
                      onChange={(e) => void handleItemChange(item, { remarks: e.target.value })}
                      placeholder="Condition observations..."
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Defect Description (required if Critical)</label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        className="form-input"
                        disabled={!isEditable}
                        value={item.defectDescription}
                        onChange={(e) => void handleItemChange(item, { defectDescription: e.target.value })}
                        placeholder="Describe specific fault..."
                      />
                      {isEditable && (item.status === 'NEEDS_ATTENTION' || item.status === 'CRITICAL') && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          title="Log formal defect record"
                          onClick={() => {
                            setDefectModalItem(item);
                            setDefectSeverity(item.status === 'CRITICAL' ? 'CRITICAL' : 'MEDIUM');
                            setDefectPriority(item.status === 'CRITICAL' ? 'URGENT' : 'MEDIUM');
                            setDefectDesc(item.defectDescription || item.remarks || '');
                          }}
                        >
                          <AlertOctagon size={14} />
                          Log Defect
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'PHOTOS' && (
        <PhotoUploader
          inspectionId={inspection.id}
          vehicleId={inspection.vehicleId}
          photos={photos}
          readOnly={!isEditable}
          onPhotosChanged={reload}
        />
      )}

      {activeTab === 'SUMMARY' && (
        <div className="grid-2">
          <div className="card">
            <h2 className="card-title" style={{ marginBottom: 14 }}>Final Remarks &amp; Recommendations</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-field">
                <label className="form-label">Odometer at Inspection (km)</label>
                <input
                  type="number"
                  className="form-input"
                  disabled={!isEditable}
                  value={odometer}
                  onChange={(e) => {
                    setOdometer(e.target.value);
                    setHasUnsavedChanges(true);
                  }}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Overall Inspector Remarks</label>
                <textarea
                  className="form-textarea"
                  rows={4}
                  disabled={!isEditable}
                  value={generalRemarks}
                  onChange={(e) => {
                    setGeneralRemarks(e.target.value);
                    setHasUnsavedChanges(true);
                  }}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Service &amp; Repair Recommendations</label>
                <textarea
                  className="form-textarea"
                  rows={4}
                  disabled={!isEditable}
                  value={recommendations}
                  onChange={(e) => {
                    setRecommendations(e.target.value);
                    setHasUnsavedChanges(true);
                  }}
                />
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className="card">
              <h2 className="card-title" style={{ marginBottom: 12 }}>Linked Defects ({defects.length})</h2>
              {defects.length === 0 ? (
                <EmptyState title="No defects linked" description="Log defects directly from any checklist item." />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {defects.map((d) => (
                    <div key={d.id} style={{ padding: 10, border: '1px solid var(--border-color)', borderRadius: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <strong>{d.title}</strong>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <StatusBadge value={d.severity} />
                          <StatusBadge value={d.status} />
                        </div>
                      </div>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 4 }}>{d.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <h2 className="card-title" style={{ marginBottom: 12 }}>PDF Report Generation History ({reports.length})</h2>
              {reports.length === 0 ? (
                <EmptyState
                  title="No reports exported yet"
                  description="Click Download PDF or Print above to generate and log an official inspection report."
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {reports.map((r) => (
                    <div
                      key={r.id}
                      style={{
                        padding: 10,
                        border: '1px solid var(--border-color)',
                        borderRadius: 8,
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.84rem',
                      }}
                    >
                      <span><strong>{r.reportNumber}</strong> by {r.generatedByName}</span>
                      <span style={{ color: 'var(--text-muted)' }}>{formatDateTime(r.generatedAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      <Modal
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title="Reject Inspection Report"
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setRejectOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-danger" onClick={handleReject}>
              Confirm Rejection
            </button>
          </>
        }
      >
        <div className="form-field">
          <label className="form-label">Reason for returning to inspector *</label>
          <textarea
            className="form-textarea"
            rows={4}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Specify missing photos, unclear remarks, or items needing re-check..."
            required
          />
        </div>
      </Modal>

      {/* Log Defect Modal */}
      <Modal
        open={Boolean(defectModalItem)}
        onClose={() => setDefectModalItem(null)}
        title={`Log Defect — ${defectModalItem?.label || ''}`}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setDefectModalItem(null)}>
              Cancel
            </button>
            <button type="submit" form="quick-defect-form" className="btn btn-primary" disabled={creatingDefect}>
              {creatingDefect ? 'Creating...' : 'Create Defect Record'}
            </button>
          </>
        }
      >
        <form id="quick-defect-form" onSubmit={handleLogDefect} className="form-grid">
          <div className="form-field">
            <label className="form-label">Severity</label>
            <select
              className="form-select"
              value={defectSeverity}
              onChange={(e) => setDefectSeverity(e.target.value as DefectSeverity)}
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Repair Priority</label>
            <select
              className="form-select"
              value={defectPriority}
              onChange={(e) => setDefectPriority(e.target.value as DefectPriority)}
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </select>
          </div>
          <div className="form-field full">
            <label className="form-label">Defect Description *</label>
            <textarea
              className="form-textarea"
              rows={3}
              value={defectDesc}
              onChange={(e) => setDefectDesc(e.target.value)}
              required
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={async () => {
          setDeleting(true);
          try {
            await deleteInspection(inspection, profile);
            setHasUnsavedChanges(false);
            showToast('success', 'Inspection deleted', `Report ${inspection.reportNumber} has been deleted.`);
            navigate('/inspections', { replace: true });
          } catch (err) {
            showToast('error', 'Delete failed', getFriendlyErrorMessage(err));
          } finally {
            setDeleting(false);
          }
        }}
        title="Delete Inspection"
        message={`Are you sure you want to delete inspection ${inspection.reportNumber} for ${inspection.vehicleLabel}? All checklist items, photos, and report records for this inspection will be removed.`}
        confirmLabel="Delete Inspection"
        danger
        loading={deleting}
      />
    </div>
  );
};


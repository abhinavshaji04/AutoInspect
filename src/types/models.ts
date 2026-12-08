export type UserRole =
  | 'OWNER'
  | 'ADMINISTRATOR'
  | 'INSPECTION_MANAGER'
  | 'INSPECTION_TECHNICIAN'
  | 'VIEWER';

export type PermissionKey =
  | 'manageAdmins'
  | 'manageEmployees'
  | 'manageVehicles'
  | 'manageInspections'
  | 'approveInspections'
  | 'conductInspections'
  | 'manageDefects'
  | 'manageMaintenance'
  | 'manageCustomers'
  | 'viewAnalytics'
  | 'exportReports'
  | 'manageSettings'
  | 'viewActivityLogs';

export type PermissionMap = Record<PermissionKey, boolean>;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  avatarUrl?: string;
  role: UserRole;
  active: boolean;
  permissions: PermissionMap;
  preferredTheme?: 'light' | 'dark' | 'system';
  notificationPreferences?: {
    inspectionAssigned: boolean;
    inspectionCompleted: boolean;
    inspectionApproved: boolean;
    criticalDefect: boolean;
    repairUpdates: boolean;
    expiryReminders: boolean;
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface EmployeeRecord {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  phone: string;
  role: UserRole;
  department: string;
  designation: string;
  active: boolean;
  permissions: PermissionMap;
  completedInspectionsCount: number;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export type FuelType = 'PETROL' | 'DIESEL' | 'HYBRID' | 'ELECTRIC' | 'CNG' | 'LPG';
export type TransmissionType = 'MANUAL' | 'AUTOMATIC' | 'CVT' | 'DCT' | 'AMT';
export type VehicleStatus = 'ACTIVE' | 'IN_INSPECTION' | 'IN_REPAIR' | 'READY_FOR_SALE' | 'SOLD' | 'INACTIVE';

export interface Vehicle {
  id: string;
  manufacturer: string;
  model: string;
  registrationNumber: string;
  registrationNumberNormalized: string;
  manufacturingYear: number;
  fuelType: FuelType;
  transmission: TransmissionType;
  mileage: number;
  customerId?: string;
  ownerName: string;
  ownerContact: string;
  purchasePrice?: number;
  vin: string;
  vinNormalized: string;
  engineNumber: string;
  registrationValidity: string; // YYYY-MM-DD
  insuranceProvider: string;
  insurancePolicyNumber: string;
  insuranceExpiry: string; // YYYY-MM-DD
  photoUrls: string[];
  status: VehicleStatus;
  latestHealthScore?: number;
  latestConditionGrade?: HealthGrade;
  lastInspectionDate?: string;
  isDeleted: boolean;
  deletedAt?: string;
  deletedBy?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type CustomerType = 'INDIVIDUAL' | 'DEALERSHIP' | 'FLEET_CLIENT' | 'CORPORATE';

export interface Customer {
  id: string;
  fullName: string;
  phoneNumber: string;
  normalizedPhone?: string;
  whatsappNumber?: string;
  email: string;
  address: string;
  customerType: CustomerType;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type InspectionCategory =
  | 'EXTERIOR'
  | 'INTERIOR'
  | 'ENGINE'
  | 'TRANSMISSION'
  | 'BRAKES_AND_SUSPENSION'
  | 'ELECTRICAL'
  | 'SAFETY';

export type ChecklistItemStatus = 'GOOD' | 'NEEDS_ATTENTION' | 'CRITICAL' | 'PENDING';
export type ImpactDomain = 'SAFETY_CRITICAL' | 'MECHANICAL' | 'COSMETIC';

export interface InspectionItemTemplate {
  key: string;
  label: string;
  category: InspectionCategory;
  impactDomain: ImpactDomain;
  weight: number;
}

export interface InspectionItem {
  id: string;
  inspectionId: string;
  key: string;
  label: string;
  category: InspectionCategory;
  impactDomain: ImpactDomain;
  weight: number;
  status: ChecklistItemStatus;
  remarks: string;
  defectDescription: string;
  photoIds: string[];
  updatedAt: string;
}

export type InspectionStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
export type HealthGrade = 'EXCELLENT' | 'GOOD' | 'AVERAGE' | 'POOR';

export interface CategoryScoreBreakdown {
  category: InspectionCategory;
  label: string;
  score: number;
  maxScore: number;
  percentage: number;
  goodCount: number;
  needsAttentionCount: number;
  criticalCount: number;
  pendingCount: number;
}

export interface HealthScoreResult {
  overallScore: number;
  grade: HealthGrade;
  safetyCriticalDefects: number;
  mechanicalDefects: number;
  cosmeticDefects: number;
  hasUnresolvedSafetyCritical: boolean;
  gradeCappedBySafety: boolean;
  completedItems: number;
  totalItems: number;
  isComplete: boolean;
  categoryBreakdown: CategoryScoreBreakdown[];
  disclaimer: string;
}

export interface Inspection {
  id: string;
  reportNumber: string;
  vehicleId: string;
  vehicleLabel: string;
  registrationNumber: string;
  customerId?: string;
  customerName?: string;
  appointmentId?: string;
  bookingReference?: string;
  inspectorId: string;
  inspectorName: string;
  scheduledDate: string;
  startedAt?: string;
  submittedAt?: string;
  approvedAt?: string;
  approvedBy?: string;
  approvedByName?: string;
  rejectionReason?: string;
  status: InspectionStatus;
  odometerAtInspection?: number;
  healthScore?: number;
  conditionGrade?: HealthGrade;
  scoreBreakdown?: HealthScoreResult;
  generalRemarks: string;
  recommendations: string;
  totalItems: number;
  completedItems: number;
  criticalDefectCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface InspectionPhoto {
  id: string;
  inspectionId: string;
  vehicleId: string;
  category: InspectionCategory | 'GENERAL' | 'DAMAGE';
  itemKey?: string;
  caption: string;
  storagePath: string;
  downloadUrl: string;
  fileName: string;
  fileSizeBytes: number;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: string;
}

export type DefectSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type DefectPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type DefectStatus = 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'RESOLVED' | 'VERIFIED';

export interface DefectAuditEntry {
  timestamp: string;
  actorId: string;
  actorName: string;
  action: string;
  fromStatus?: DefectStatus;
  toStatus?: DefectStatus;
  note?: string;
}

export interface Defect {
  id: string;
  title: string;
  description: string;
  severity: DefectSeverity;
  priority: DefectPriority;
  status: DefectStatus;
  category: InspectionCategory;
  vehicleId: string;
  vehicleLabel: string;
  inspectionId?: string;
  inspectionItemKey?: string;
  assignedTechnicianId?: string;
  assignedTechnicianName?: string;
  reportedBy: string;
  reportedByName: string;
  remarks: string;
  photoUrls: string[];
  estimatedCost?: number;
  actualRepairCost?: number;
  completedAt?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  auditTrail: DefectAuditEntry[];
  createdAt: string;
  updatedAt: string;
}

export type MaintenanceType =
  | 'OIL_CHANGE'
  | 'TYRE_REPLACEMENT'
  | 'BATTERY_REPLACEMENT'
  | 'BRAKE_SERVICE'
  | 'SCHEDULED_SERVICE'
  | 'REPAIR'
  | 'OTHER';

export type MaintenanceStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface MaintenanceRecord {
  id: string;
  vehicleId: string;
  vehicleLabel: string;
  registrationNumber: string;
  maintenanceType: MaintenanceType;
  title: string;
  description: string;
  status: MaintenanceStatus;
  scheduledDate: string;
  completedDate?: string;
  nextDueDate?: string;
  nextDueMileage?: number;
  odometerReading?: number;
  cost: number;
  assignedTechnicianId?: string;
  assignedTechnicianName?: string;
  partsReplaced: string;
  serviceNotes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type NotificationType =
  | 'INSPECTION_ASSIGNED'
  | 'INSPECTION_COMPLETED'
  | 'INSPECTION_APPROVED'
  | 'CRITICAL_DEFECT'
  | 'REPAIR_ASSIGNED'
  | 'REPAIR_COMPLETED'
  | 'INSURANCE_EXPIRY'
  | 'REGISTRATION_EXPIRY'
  | 'APPOINTMENT_CREATED'
  | 'APPOINTMENT_UPDATED';

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  entityId?: string;
  read: boolean;
  createdAt: string;
}

export interface ReportRecord {
  id: string;
  reportNumber: string;
  inspectionId: string;
  vehicleId: string;
  vehicleLabel: string;
  healthScore: number;
  conditionGrade: HealthGrade;
  generatedBy: string;
  generatedByName: string;
  generatedAt: string;
}

export interface ActivityLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface ScoringWeightsConfig {
  safetyCriticalWeight: number;
  mechanicalWeight: number;
  cosmeticWeight: number;
  needsAttentionMultiplier: number; // e.g., 0.55 means 55% points retained
  criticalMultiplier: number; // e.g., 0 means 0% points retained
  excellentThreshold: number; // default 90
  goodThreshold: number; // default 75
  averageThreshold: number; // default 50
  capGradeOnCriticalSafetyDefect: boolean;
}

export interface CompanySettings {
  companyName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  taxId: string;
  logoUrl: string;
  currency: string;
  reportFooterDisclaimer: string;
  defaultTheme: 'light' | 'dark' | 'system';
  expiryReminderDays: number;
  dataRetentionDays: number;
  requireApprovalBeforeReport: boolean;
  scoringConfig: ScoringWeightsConfig;
  updatedAt?: string;
  updatedBy?: string;
}

// --- Customer Online Appointment Booking System ---

export type AppointmentStatus =
  | 'pending'
  | 'confirmed'
  | 'rejected'
  | 'cancelled'
  | 'completed'
  | 'rescheduled';

export interface InspectionServiceItem {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  price: number | null;
  currency: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceableLocation {
  id: string;
  country: string;
  emirate: string;
  city: string;
  area: string;
  isActive: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BookingSettings {
  timezone: string; // 'Asia/Dubai'
  workingDays: number[]; // 0 = Sun, 1 = Mon ... 6 = Sat. Default [1,2,3,4,5,6]
  openingTime: string; // '10:00'
  closingTime: string; // '18:00'
  slotDurationMinutes: number; // 60
  advanceBookingDays: number; // 14
  defaultSlotCapacity: number; // 1
  enabled: boolean;
  currency: string; // 'AED'
  companyName?: string;
  publicPhone?: string;
  publicEmail?: string;
  publicAddress?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface BlockedDateRecord {
  id: string;
  date: string; // YYYY-MM-DD
  reason: string;
  type: 'BLOCKED' | 'HOLIDAY' | 'CLOSURE';
  createdBy: string;
  createdByName?: string;
  createdAt: string;
}

export interface AppointmentSlot {
  id: string; // `${date}_${HHMM}` e.g. '2026-12-10_1000'
  date: string; // YYYY-MM-DD
  startTime: string; // '10:00'
  endTime: string; // '11:00'
  capacity: number;
  bookedCount: number;
  activeAppointmentIds: string[];
  status: 'AVAILABLE' | 'FULL';
  updatedAt: string;
}

export interface AppointmentHistoryEntry {
  timestamp: string;
  actorId: string;
  actorName: string;
  action: string;
  fromStatus?: AppointmentStatus;
  toStatus?: AppointmentStatus;
  note?: string;
}

export interface Appointment {
  id: string;
  bookingReference: string; // AI-2026-XXXXXX
  customerName: string;
  customerPhone: string;
  whatsappNumber: string;
  customerEmail: string;
  serviceId: string;
  serviceName: string;
  servicePrice: number | null;
  serviceCurrency: string;
  serviceDurationMinutes: number;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: number;
  vehicleRegistration: string;
  fuelType: FuelType;
  transmission: TransmissionType;
  mileage: number;
  vehicleNotes?: string;
  country: string;
  emirate: string;
  city: string;
  area: string;
  building: string;
  inspectionAddress: string;
  locationInstructions?: string;
  locationId?: string;
  appointmentDate: string; // YYYY-MM-DD
  appointmentStartTime: string; // '10:00'
  appointmentEndTime: string; // '11:00'
  timezone: string; // 'Asia/Dubai'
  slotId: string; // `${appointmentDate}_${HHMM}`
  status: AppointmentStatus;
  customerNotes?: string;
  assignedInspectorId?: string;
  assignedInspectorName?: string;
  internalNotes?: string;
  bookingHistory?: AppointmentHistoryEntry[];
  linkedCustomerId?: string;
  linkedVehicleId?: string;
  linkedInspectionId?: string;
  linkedInspectionReportNumber?: string;
  createdAt: string;
  updatedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewedByName?: string;
  rejectionReason?: string;
  cancellationReason?: string;
}


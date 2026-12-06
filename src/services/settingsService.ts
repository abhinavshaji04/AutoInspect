import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { requireDb } from '../config/firebase';
import { DEFAULT_SCORING_CONFIG } from '../constants/inspectionTemplate';
import type { CompanySettings, UserProfile } from '../types/models';
import { ROADWORTHINESS_DISCLAIMER } from '../utils/healthScoring';
import { logActivity } from './firestoreHelpers';

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  companyName: 'AutoInspect',
  tagline: 'Enterprise Automotive Inspection & Fleet Management',
  address: '',
  phone: '',
  email: '',
  website: '',
  taxId: '',
  logoUrl: '',
  currency: 'USD',
  reportFooterDisclaimer: ROADWORTHINESS_DISCLAIMER,
  defaultTheme: 'light',
  expiryReminderDays: 30,
  dataRetentionDays: 2555, // 7 years
  requireApprovalBeforeReport: false,
  scoringConfig: DEFAULT_SCORING_CONFIG,
};

export async function getCompanySettings(): Promise<CompanySettings> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'settings', 'company'));
  if (!snap.exists()) return DEFAULT_COMPANY_SETTINGS;
  const data = snap.data() as Partial<CompanySettings>;
  return {
    ...DEFAULT_COMPANY_SETTINGS,
    ...data,
    scoringConfig: {
      ...DEFAULT_SCORING_CONFIG,
      ...(data.scoringConfig || {}),
    },
  };
}

export async function saveCompanySettings(settings: CompanySettings, actor: UserProfile): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'settings', 'company'),
    {
      ...settings,
      updatedBy: actor.uid,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'SETTINGS_UPDATED',
    entityType: 'SETTINGS',
    entityId: 'company',
    details: 'Updated platform company, scoring, and operational settings',
  });
}


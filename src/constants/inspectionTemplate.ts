import type { InspectionCategory, InspectionItemTemplate, ScoringWeightsConfig } from '../types/models';

export const INSPECTION_CATEGORY_LABELS: Record<InspectionCategory, string> = {
  EXTERIOR: 'Exterior',
  INTERIOR: 'Interior',
  ENGINE: 'Engine',
  TRANSMISSION: 'Transmission',
  BRAKES_AND_SUSPENSION: 'Brakes & Suspension',
  ELECTRICAL: 'Electrical',
  SAFETY: 'Safety',
};

export const INSPECTION_CATEGORY_ORDER: InspectionCategory[] = [
  'EXTERIOR',
  'INTERIOR',
  'ENGINE',
  'TRANSMISSION',
  'BRAKES_AND_SUSPENSION',
  'ELECTRICAL',
  'SAFETY',
];

export const INSPECTION_CHECKLIST_TEMPLATE: InspectionItemTemplate[] = [
  // EXTERIOR (12 items)
  { key: 'ext_body_condition', label: 'Body Condition', category: 'EXTERIOR', impactDomain: 'COSMETIC', weight: 1.0 },
  { key: 'ext_paint_condition', label: 'Paint Condition', category: 'EXTERIOR', impactDomain: 'COSMETIC', weight: 0.9 },
  { key: 'ext_windshield', label: 'Windshield', category: 'EXTERIOR', impactDomain: 'SAFETY_CRITICAL', weight: 1.5 },
  { key: 'ext_windows', label: 'Windows', category: 'EXTERIOR', impactDomain: 'COSMETIC', weight: 0.9 },
  { key: 'ext_headlights', label: 'Headlights', category: 'EXTERIOR', impactDomain: 'SAFETY_CRITICAL', weight: 1.4 },
  { key: 'ext_taillights', label: 'Taillights', category: 'EXTERIOR', impactDomain: 'SAFETY_CRITICAL', weight: 1.4 },
  { key: 'ext_mirrors', label: 'Mirrors', category: 'EXTERIOR', impactDomain: 'SAFETY_CRITICAL', weight: 1.2 },
  { key: 'ext_doors', label: 'Doors', category: 'EXTERIOR', impactDomain: 'MECHANICAL', weight: 1.0 },
  { key: 'ext_bumpers', label: 'Bumpers', category: 'EXTERIOR', impactDomain: 'COSMETIC', weight: 0.9 },
  { key: 'ext_tyres', label: 'Tyres', category: 'EXTERIOR', impactDomain: 'SAFETY_CRITICAL', weight: 1.8 },
  { key: 'ext_alloy_wheels', label: 'Alloy Wheels', category: 'EXTERIOR', impactDomain: 'MECHANICAL', weight: 1.1 },
  { key: 'ext_wipers', label: 'Wipers', category: 'EXTERIOR', impactDomain: 'SAFETY_CRITICAL', weight: 1.1 },

  // INTERIOR (9 items)
  { key: 'int_seats', label: 'Seats', category: 'INTERIOR', impactDomain: 'COSMETIC', weight: 0.9 },
  { key: 'int_dashboard', label: 'Dashboard', category: 'INTERIOR', impactDomain: 'COSMETIC', weight: 0.8 },
  { key: 'int_steering', label: 'Steering Wheel & Column', category: 'INTERIOR', impactDomain: 'SAFETY_CRITICAL', weight: 1.5 },
  { key: 'int_instrument_cluster', label: 'Instrument Cluster', category: 'INTERIOR', impactDomain: 'MECHANICAL', weight: 1.2 },
  { key: 'int_air_conditioning', label: 'Air Conditioning', category: 'INTERIOR', impactDomain: 'MECHANICAL', weight: 1.0 },
  { key: 'int_seat_belts', label: 'Seat Belts', category: 'INTERIOR', impactDomain: 'SAFETY_CRITICAL', weight: 2.0 },
  { key: 'int_power_windows', label: 'Power Windows', category: 'INTERIOR', impactDomain: 'MECHANICAL', weight: 0.9 },
  { key: 'int_electronics', label: 'Interior Electronics', category: 'INTERIOR', impactDomain: 'COSMETIC', weight: 0.9 },
  { key: 'int_infotainment', label: 'Infotainment', category: 'INTERIOR', impactDomain: 'COSMETIC', weight: 0.8 },

  // ENGINE (8 items)
  { key: 'eng_condition', label: 'Engine Condition', category: 'ENGINE', impactDomain: 'MECHANICAL', weight: 2.0 },
  { key: 'eng_oil', label: 'Engine Oil', category: 'ENGINE', impactDomain: 'MECHANICAL', weight: 1.6 },
  { key: 'eng_coolant', label: 'Coolant', category: 'ENGINE', impactDomain: 'MECHANICAL', weight: 1.5 },
  { key: 'eng_battery', label: 'Battery (Engine Bay)', category: 'ENGINE', impactDomain: 'MECHANICAL', weight: 1.3 },
  { key: 'eng_belts', label: 'Belts', category: 'ENGINE', impactDomain: 'MECHANICAL', weight: 1.4 },
  { key: 'eng_hoses', label: 'Hoses', category: 'ENGINE', impactDomain: 'MECHANICAL', weight: 1.3 },
  { key: 'eng_leaks', label: 'Engine Leaks', category: 'ENGINE', impactDomain: 'MECHANICAL', weight: 1.8 },
  { key: 'eng_exhaust', label: 'Exhaust System', category: 'ENGINE', impactDomain: 'MECHANICAL', weight: 1.4 },

  // TRANSMISSION (4 items)
  { key: 'trn_gearbox', label: 'Gearbox', category: 'TRANSMISSION', impactDomain: 'MECHANICAL', weight: 2.0 },
  { key: 'trn_clutch', label: 'Clutch', category: 'TRANSMISSION', impactDomain: 'MECHANICAL', weight: 1.8 },
  { key: 'trn_oil', label: 'Transmission Oil', category: 'TRANSMISSION', impactDomain: 'MECHANICAL', weight: 1.5 },
  { key: 'trn_shifting', label: 'Gear Shifting', category: 'TRANSMISSION', impactDomain: 'MECHANICAL', weight: 1.8 },

  // BRAKES AND SUSPENSION (6 items)
  { key: 'brk_pads', label: 'Brake Pads', category: 'BRAKES_AND_SUSPENSION', impactDomain: 'SAFETY_CRITICAL', weight: 2.2 },
  { key: 'brk_discs', label: 'Brake Discs', category: 'BRAKES_AND_SUSPENSION', impactDomain: 'SAFETY_CRITICAL', weight: 2.0 },
  { key: 'brk_fluid', label: 'Brake Fluid', category: 'BRAKES_AND_SUSPENSION', impactDomain: 'SAFETY_CRITICAL', weight: 1.8 },
  { key: 'brk_suspension', label: 'Suspension', category: 'BRAKES_AND_SUSPENSION', impactDomain: 'MECHANICAL', weight: 1.7 },
  { key: 'brk_shock_absorbers', label: 'Shock Absorbers', category: 'BRAKES_AND_SUSPENSION', impactDomain: 'MECHANICAL', weight: 1.6 },
  { key: 'brk_steering_system', label: 'Steering System', category: 'BRAKES_AND_SUSPENSION', impactDomain: 'SAFETY_CRITICAL', weight: 2.1 },

  // ELECTRICAL (6 items)
  { key: 'elc_battery', label: 'Battery & Charging', category: 'ELECTRICAL', impactDomain: 'MECHANICAL', weight: 1.5 },
  { key: 'elc_alternator', label: 'Alternator', category: 'ELECTRICAL', impactDomain: 'MECHANICAL', weight: 1.5 },
  { key: 'elc_starter_motor', label: 'Starter Motor', category: 'ELECTRICAL', impactDomain: 'MECHANICAL', weight: 1.4 },
  { key: 'elc_wiring', label: 'Wiring Harness', category: 'ELECTRICAL', impactDomain: 'SAFETY_CRITICAL', weight: 1.6 },
  { key: 'elc_sensors', label: 'Sensors & ECU', category: 'ELECTRICAL', impactDomain: 'MECHANICAL', weight: 1.5 },
  { key: 'elc_lighting', label: 'Lighting Circuitry', category: 'ELECTRICAL', impactDomain: 'SAFETY_CRITICAL', weight: 1.4 },

  // SAFETY (5 items)
  { key: 'saf_airbags', label: 'Airbags', category: 'SAFETY', impactDomain: 'SAFETY_CRITICAL', weight: 2.5 },
  { key: 'saf_abs', label: 'ABS System', category: 'SAFETY', impactDomain: 'SAFETY_CRITICAL', weight: 2.4 },
  { key: 'saf_horn', label: 'Horn', category: 'SAFETY', impactDomain: 'SAFETY_CRITICAL', weight: 1.3 },
  { key: 'saf_seat_belts', label: 'Safety Restraints & Pretensioners', category: 'SAFETY', impactDomain: 'SAFETY_CRITICAL', weight: 2.2 },
  { key: 'saf_emergency_equipment', label: 'Emergency Equipment (Spare/Jack/First Aid)', category: 'SAFETY', impactDomain: 'SAFETY_CRITICAL', weight: 1.2 },
];

export const DEFAULT_SCORING_CONFIG: ScoringWeightsConfig = {
  safetyCriticalWeight: 1.5,
  mechanicalWeight: 1.2,
  cosmeticWeight: 0.8,
  needsAttentionMultiplier: 0.55,
  criticalMultiplier: 0,
  excellentThreshold: 90,
  goodThreshold: 75,
  averageThreshold: 50,
  capGradeOnCriticalSafetyDefect: true,
};


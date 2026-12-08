import type { Appointment, BookingSettings } from '../types/models';

export const DUBAI_TIMEZONE = 'Asia/Dubai';

export const DEFAULT_BOOKING_SETTINGS: BookingSettings = {
  timezone: DUBAI_TIMEZONE,
  workingDays: [1, 2, 3, 4, 5, 6], // Monday - Saturday (Sunday = 0 closed)
  openingTime: '10:00',
  closingTime: '18:00',
  slotDurationMinutes: 60,
  advanceBookingDays: 14,
  defaultSlotCapacity: 1,
  enabled: true,
  currency: 'AED',
  companyName: 'AutoInspect',
  publicPhone: '',
  publicEmail: '',
  publicAddress: '',
};

export const UAE_EMIRATES = [
  'Dubai',
  'Abu Dhabi',
  'Sharjah',
  'Ajman',
  'Umm Al Quwain',
  'Ras Al Khaimah',
  'Fujairah',
] as const;

export const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const DAY_NAMES_FULL = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export interface DubaiNow {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  year: number;
  month: number;
  day: number;
}

export function getDubaiNow(referenceDate: Date = new Date()): DubaiNow {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: DUBAI_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(referenceDate);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const yearStr = get('year');
  const monthStr = get('month');
  const dayStr = get('day');
  const hourStr = get('hour') === '24' ? '00' : get('hour');
  const minStr = get('minute');
  return {
    date: `${yearStr}-${monthStr}-${dayStr}`,
    time: `${hourStr}:${minStr}`,
    year: Number(yearStr),
    month: Number(monthStr),
    day: Number(dayStr),
  };
}

export function addDaysToYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

export function getDayOfWeekFromYmd(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatSlotRange12h(startTime: string, endTime: string): string {
  return `${formatTime12h(startTime)} – ${formatTime12h(endTime)}`;
}

export function formatYmdDisplay(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function makeSlotId(date: string, startTime: string): string {
  return `${date}_${startTime.replace(':', '')}`;
}

export interface GeneratedTimeSlot {
  startTime: string;
  endTime: string;
  label: string;
}

export function generateTimeSlotsForDay(settings: BookingSettings): GeneratedTimeSlot[] {
  const openMins = timeToMinutes(settings.openingTime || '10:00');
  const closeMins = timeToMinutes(settings.closingTime || '18:00');
  const duration = Math.max(15, settings.slotDurationMinutes || 60);
  const slots: GeneratedTimeSlot[] = [];

  for (let current = openMins; current + duration <= closeMins; current += duration) {
    const startTime = minutesToTime(current);
    const endTime = minutesToTime(current + duration);
    slots.push({
      startTime,
      endTime,
      label: formatSlotRange12h(startTime, endTime),
    });
  }
  return slots;
}

export function getBookableDateRange(
  settings: BookingSettings,
  referenceDate: Date = new Date()
): { minDate: string; maxDate: string; dates: string[] } {
  const dubaiNow = getDubaiNow(referenceDate);
  const windowDays = Math.max(1, settings.advanceBookingDays || 14);
  const minDate = dubaiNow.date;
  const maxDate = addDaysToYmd(minDate, windowDays);
  const dates: string[] = [];
  for (let i = 0; i <= windowDays; i++) {
    dates.push(addDaysToYmd(minDate, i));
  }
  return { minDate, maxDate, dates };
}

export function isWorkingDay(ymd: string, settings: BookingSettings): boolean {
  const dow = getDayOfWeekFromYmd(ymd);
  return settings.workingDays.includes(dow);
}

export function isSlotInPastDubai(
  date: string,
  startTime: string,
  referenceDate: Date = new Date()
): boolean {
  const dubaiNow = getDubaiNow(referenceDate);
  if (date < dubaiNow.date) return true;
  if (date > dubaiNow.date) return false;
  return startTime <= dubaiNow.time;
}

export function normalizePhoneNumber(raw: string): {
  normalized: string;
  valid: boolean;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { normalized: '', valid: false, error: 'Phone number is required.' };
  }

  const cleaned = trimmed.replace(/[\s\-().]/g, '');
  let normalized = '';

  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1).replace(/\D/g, '');
    normalized = `+${digits}`;
  } else if (cleaned.startsWith('00')) {
    const digits = cleaned.slice(2).replace(/\D/g, '');
    normalized = `+${digits}`;
  } else {
    const digits = cleaned.replace(/\D/g, '');
    if (digits.startsWith('971')) {
      normalized = `+${digits}`;
    } else if (digits.startsWith('05') && digits.length === 10) {
      normalized = `+971${digits.slice(1)}`;
    } else if (digits.startsWith('5') && digits.length === 9) {
      normalized = `+971${digits}`;
    } else if (digits.startsWith('0') && (digits.length === 9 || digits.length === 10)) {
      normalized = `+971${digits.slice(1)}`;
    } else {
      normalized = `+${digits}`;
    }
  }

  const digitsOnly = normalized.slice(1);
  if (!/^\d{8,15}$/.test(digitsOnly)) {
    return {
      normalized,
      valid: false,
      error: 'Enter a valid UAE (e.g. +971 50 123 4567 or 050 123 4567) or international phone number.',
    };
  }

  if (digitsOnly.startsWith('971') && digitsOnly.length !== 12 && digitsOnly.length !== 11) {
    return {
      normalized,
      valid: false,
      error: 'UAE phone numbers should include 8–9 digits after +971 (e.g. +971 50 123 4567).',
    };
  }

  return { normalized, valid: true };
}

export type WhatsAppTemplateKey =
  | 'received'
  | 'confirmed'
  | 'rejected'
  | 'rescheduled'
  | 'cancelled';

export function formatAppointmentLocationSummary(appt: Appointment): string {
  return [appt.building, appt.inspectionAddress, appt.area, appt.city, appt.emirate, appt.country]
    .filter((part) => Boolean(part && part.trim()))
    .join(', ');
}

export function generateWhatsAppMessage(
  appt: Appointment,
  templateKey?: WhatsAppTemplateKey
): string {
  const key: WhatsAppTemplateKey =
    templateKey ||
    (appt.status === 'confirmed'
      ? 'confirmed'
      : appt.status === 'rejected'
      ? 'rejected'
      : appt.status === 'rescheduled'
      ? 'rescheduled'
      : appt.status === 'cancelled'
      ? 'cancelled'
      : 'received');

  const vehicleDetails = `${appt.vehicleYear} ${appt.vehicleMake} ${appt.vehicleModel} (${appt.vehicleRegistration})`;
  const dateDisplay = `${formatYmdDisplay(appt.appointmentDate)} (${appt.appointmentDate})`;
  const timeDisplay = `${formatSlotRange12h(appt.appointmentStartTime, appt.appointmentEndTime)} (${appt.timezone})`;
  const locationDisplay = formatAppointmentLocationSummary(appt);
  const statusLabel = appt.status.toUpperCase();

  let statusLine = 'Your vehicle inspection appointment request has been received and is pending confirmation.';
  if (key === 'confirmed') {
    statusLine = 'Your vehicle inspection appointment has been confirmed.';
  } else if (key === 'rejected') {
    statusLine = `Unfortunately, your vehicle inspection appointment request could not be accommodated.${
      appt.rejectionReason ? `\n\nReason: ${appt.rejectionReason}` : ''
    }`;
  } else if (key === 'rescheduled') {
    statusLine = 'Your vehicle inspection appointment has been rescheduled to a new date and time.';
  } else if (key === 'cancelled') {
    statusLine = `Your vehicle inspection appointment has been cancelled.${
      appt.cancellationReason ? `\n\nReason: ${appt.cancellationReason}` : ''
    }`;
  }

  return [
    `Hello ${appt.customerName},`,
    '',
    statusLine,
    '',
    `Booking Reference: ${appt.bookingReference}`,
    `Service: ${appt.serviceName}`,
    `Status: ${statusLabel}`,
    `Vehicle: ${vehicleDetails}`,
    `Date: ${dateDisplay}`,
    `Time: ${timeDisplay}`,
    `Location: ${locationDisplay}`,
    appt.assignedInspectorName ? `Assigned Inspector: ${appt.assignedInspectorName}` : '',
    '',
    'Thank you for choosing AutoInspect.',
  ]
    .filter((line, idx, arr) => {
      // Remove empty optional inspector line without leaving double blank lines
      if (line === '' && arr[idx - 1] === '') return false;
      return true;
    })
    .join('\n');
}

export function buildWhatsAppUrl(whatsappNumber: string, message: string): string {
  const { normalized } = normalizePhoneNumber(whatsappNumber);
  const digits = normalized.replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

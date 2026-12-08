import { describe, expect, it } from 'vitest';
import {
  computeDateAvailabilitySummary,
  computeSlotsForDate,
} from '../services/bookingService';
import type { Appointment, AppointmentSlot, BlockedDateRecord } from '../types/models';
import {
  buildWhatsAppUrl,
  DEFAULT_BOOKING_SETTINGS,
  generateTimeSlotsForDay,
  generateWhatsAppMessage,
  getBookableDateRange,
  getDayOfWeekFromYmd,
  getDubaiNow,
  isSlotInPastDubai,
  isWorkingDay,
  makeSlotId,
  normalizePhoneNumber,
} from '../utils/bookingTime';

describe('UAE Booking Timezone & Slot Availability Engine', () => {
  it('generates the 8 hourly slots from 10:00 AM to 6:00 PM', () => {
    const slots = generateTimeSlotsForDay(DEFAULT_BOOKING_SETTINGS);
    expect(slots).toHaveLength(8);
    expect(slots[0].label).toBe('10:00 AM – 11:00 AM');
    expect(slots[7].label).toBe('5:00 PM – 6:00 PM');
  });

  it('computes 14-day advance booking window in Asia/Dubai timezone', () => {
    // 2026-12-09T21:00:00Z is 2026-12-10T01:00:00+04:00 in Asia/Dubai
    const refUtc = new Date('2026-12-09T21:00:00.000Z');
    const dubaiNow = getDubaiNow(refUtc);
    expect(dubaiNow.date).toBe('2026-12-10');
    expect(dubaiNow.time).toBe('01:00');

    const range = getBookableDateRange(DEFAULT_BOOKING_SETTINGS, refUtc);
    expect(range.minDate).toBe('2026-12-10');
    expect(range.maxDate).toBe('2026-12-24');
    expect(range.dates).toHaveLength(15);
  });

  it('treats Sunday as closed and Monday-Saturday as working days', () => {
    // 2026-12-13 is Sunday, 2026-12-14 is Monday
    expect(getDayOfWeekFromYmd('2026-12-13')).toBe(0);
    expect(isWorkingDay('2026-12-13', DEFAULT_BOOKING_SETTINGS)).toBe(false);
    expect(isWorkingDay('2026-12-14', DEFAULT_BOOKING_SETTINGS)).toBe(true);
  });

  it('marks blocked dates, Sundays, and fully occupied dates unavailable', () => {
    const refUtc = new Date('2026-12-10T06:00:00.000Z'); // 10:00 AM Dubai on Thu Dec 10
    const blocked: BlockedDateRecord[] = [
      {
        id: '2026-12-11',
        date: '2026-12-11',
        reason: 'Company Closure',
        type: 'CLOSURE',
        createdBy: 'admin',
        createdAt: '2026-12-01T00:00:00Z',
      },
    ];
    // Occupy 10:00 on 2026-12-12
    const occupiedSlots: AppointmentSlot[] = [
      {
        id: makeSlotId('2026-12-12', '10:00'),
        date: '2026-12-12',
        startTime: '10:00',
        endTime: '11:00',
        capacity: 1,
        bookedCount: 1,
        activeAppointmentIds: ['appt_1'],
        status: 'FULL',
        updatedAt: '2026-12-10T00:00:00Z',
      },
    ];

    const summary = computeDateAvailabilitySummary(
      DEFAULT_BOOKING_SETTINGS,
      blocked,
      occupiedSlots,
      refUtc
    );

    const dec11 = summary.find((d) => d.date === '2026-12-11');
    const dec12 = summary.find((d) => d.date === '2026-12-12');
    const dec13 = summary.find((d) => d.date === '2026-12-13'); // Sunday

    expect(dec11?.status).toBe('blocked');
    expect(dec12?.status).toBe('available');
    expect(dec12?.availableCount).toBe(7);
    expect(dec13?.status).toBe('closed');

    const dec12Slots = computeSlotsForDate(
      '2026-12-12',
      DEFAULT_BOOKING_SETTINGS,
      blocked,
      occupiedSlots,
      refUtc
    );
    expect(dec12Slots[0].available).toBe(false);
    expect(dec12Slots[0].reason).toBe('Fully booked');
    expect(dec12Slots[1].available).toBe(true);
  });

  it('disables past slots on the current Dubai date', () => {
    const refUtc = new Date('2026-12-10T08:30:00.000Z'); // 12:30 PM Dubai
    expect(isSlotInPastDubai('2026-12-10', '10:00', refUtc)).toBe(true);
    expect(isSlotInPastDubai('2026-12-10', '12:00', refUtc)).toBe(true);
    expect(isSlotInPastDubai('2026-12-10', '13:00', refUtc)).toBe(false);
  });
});

describe('Phone Normalization & WhatsApp Message Builder', () => {
  it('normalizes UAE mobile numbers cleanly', () => {
    expect(normalizePhoneNumber('050 123 4567')).toEqual({
      normalized: '+971501234567',
      valid: true,
    });
    expect(normalizePhoneNumber('501234567')).toEqual({
      normalized: '+971501234567',
      valid: true,
    });
    expect(normalizePhoneNumber('+971-52-987-6543')).toEqual({
      normalized: '+971529876543',
      valid: true,
    });
    expect(normalizePhoneNumber('123').valid).toBe(false);
  });

  it('builds dynamic WhatsApp message and encoded URL from real appointment data', () => {
    const appt: Appointment = {
      id: 'a1',
      bookingReference: 'AI-2026-AB12CD',
      customerName: 'Tariq Al Mansoori',
      customerPhone: '+971501234567',
      whatsappNumber: '+971501234567',
      customerEmail: 'tariq@example.ae',
      serviceId: 'svc1',
      serviceName: 'Pre-Purchase Inspection',
      servicePrice: 350,
      serviceCurrency: 'AED',
      serviceDurationMinutes: 60,
      vehicleMake: 'Toyota',
      vehicleModel: 'Land Cruiser',
      vehicleYear: 2023,
      vehicleRegistration: 'DXB A 9912',
      fuelType: 'PETROL',
      transmission: 'AUTOMATIC',
      mileage: 32000,
      country: 'United Arab Emirates',
      emirate: 'Dubai',
      city: 'Dubai',
      area: 'Business Bay',
      building: 'Executive Tower B',
      inspectionAddress: 'Parking P2 Bay 14',
      appointmentDate: '2026-12-14',
      appointmentStartTime: '11:00',
      appointmentEndTime: '12:00',
      timezone: 'Asia/Dubai',
      slotId: '2026-12-14_1100',
      status: 'confirmed',
      createdAt: '2026-12-09T10:00:00Z',
      updatedAt: '2026-12-09T10:05:00Z',
    };

    const msg = generateWhatsAppMessage(appt, 'confirmed');
    expect(msg).toContain('Hello Tariq Al Mansoori,');
    expect(msg).toContain('AI-2026-AB12CD');
    expect(msg).toContain('2023 Toyota Land Cruiser (DXB A 9912)');
    expect(msg).toContain('11:00 AM – 12:00 PM');
    expect(msg).toContain('Executive Tower B, Parking P2 Bay 14, Business Bay, Dubai');

    const url = buildWhatsAppUrl(appt.whatsappNumber, msg);
    expect(url.startsWith('https://wa.me/971501234567?text=')).toBe(true);
    expect(decodeURIComponent(url.split('?text=')[1])).toContain('AI-2026-AB12CD');
  });
});

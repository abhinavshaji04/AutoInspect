import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BookAppointmentPage } from '../pages/public/BookAppointmentPage';
import * as bookingService from '../services/bookingService';
import * as bookingSettingsService from '../services/bookingSettingsService';
import { DEFAULT_BOOKING_SETTINGS } from '../utils/bookingTime';

vi.mock('../services/bookingSettingsService');
vi.mock('../services/bookingService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/bookingService')>();
  return {
    ...actual,
    getDateAvailabilitySummary: vi.fn(),
    getSlotsForDate: vi.fn(),
    submitPublicBooking: vi.fn(),
  };
});

describe('Public BookAppointmentPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(bookingSettingsService.getBookingSettings).mockResolvedValue(DEFAULT_BOOKING_SETTINGS);
    vi.mocked(bookingSettingsService.listBlockedDates).mockResolvedValue([]);
    vi.mocked(bookingSettingsService.listServiceableLocations).mockResolvedValue([
      {
        id: 'loc_dxb',
        country: 'United Arab Emirates',
        emirate: 'Dubai',
        city: 'Dubai',
        area: 'Al Quoz',
        isActive: true,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ]);
    vi.mocked(bookingService.getDateAvailabilitySummary).mockResolvedValue([
      { date: '2026-12-14', availableCount: 7, totalCount: 8, status: 'available' },
      { date: '2026-12-13', availableCount: 0, totalCount: 8, status: 'closed', reason: 'Closed' },
    ]);
    vi.mocked(bookingService.getSlotsForDate).mockResolvedValue([
      {
        slotId: '2026-12-14_1000',
        date: '2026-12-14',
        startTime: '10:00',
        endTime: '11:00',
        label: '10:00 AM – 11:00 AM',
        capacity: 1,
        bookedCount: 1,
        remaining: 0,
        available: false,
        reason: 'Fully booked',
      },
      {
        slotId: '2026-12-14_1100',
        date: '2026-12-14',
        startTime: '11:00',
        endTime: '12:00',
        label: '11:00 AM – 12:00 PM',
        capacity: 1,
        bookedCount: 0,
        remaining: 1,
        available: true,
      },
    ]);
  });

  it('shows a real empty state when no services are configured in Firebase', async () => {
    vi.mocked(bookingSettingsService.listBookingServices).mockResolvedValue([]);

    render(
      <MemoryRouter>
        <BookAppointmentPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('BOOK YOUR VEHICLE INSPECTION')).toBeInTheDocument();
    expect(await screen.findByText('No Inspection Services Configured')).toBeInTheDocument();
  });

  it('completes the 7-step booking flow and prevents selecting occupied slots', async () => {
    vi.mocked(bookingSettingsService.listBookingServices).mockResolvedValue([
      {
        id: 'svc_1',
        name: 'Pre-Purchase Comprehensive Inspection',
        description: 'Full 50-point inspection',
        durationMinutes: 60,
        price: 399,
        currency: 'AED',
        isActive: true,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ]);

    vi.mocked(bookingService.submitPublicBooking).mockResolvedValue({
      appointmentId: 'appt_99',
      bookingReference: 'AI-2026-XYZ789',
      appointmentDate: '2026-12-14',
      appointmentStartTime: '11:00',
      appointmentEndTime: '12:00',
      serviceName: 'Pre-Purchase Comprehensive Inspection',
      servicePrice: 399,
      serviceCurrency: 'AED',
    });

    render(
      <MemoryRouter>
        <BookAppointmentPage />
      </MemoryRouter>
    );

    // Step 1: Service
    const serviceCards = await screen.findAllByText('Pre-Purchase Comprehensive Inspection');
    fireEvent.click(serviceCards[0]);
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 2: Vehicle
    fireEvent.change(screen.getByLabelText(/Vehicle Make/i), { target: { value: 'Nissan' } });
    fireEvent.change(screen.getByLabelText(/Vehicle Model/i), { target: { value: 'Patrol' } });
    fireEvent.change(screen.getByLabelText(/Registration \/ Plate Number/i), {
      target: { value: 'DXB B 4421' },
    });
    fireEvent.change(screen.getByLabelText(/Current Mileage/i), { target: { value: '55000' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 3: Location
    fireEvent.change(screen.getByLabelText(/Emirate/i), { target: { value: 'Dubai' } });
    fireEvent.change(screen.getByLabelText(/Area \/ Community/i), { target: { value: 'Al Quoz' } });
    fireEvent.change(screen.getByLabelText(/Building or Property Name/i), {
      target: { value: 'Al Serkal Garage' },
    });
    fireEvent.change(screen.getByLabelText(/Complete Inspection Address/i), {
      target: { value: 'Street 8, Bay 3' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 4: Date
    const openDateBtn = await screen.findByText('7 open');
    fireEvent.click(openDateBtn.closest('button')!);
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 5: Time Slot — occupied 10:00 AM slot must be disabled
    const occupiedBtn = (await screen.findByText('10:00 AM – 11:00 AM')).closest('button')!;
    expect(occupiedBtn).toBeDisabled();

    const openSlotBtn = screen.getByText('11:00 AM – 12:00 PM').closest('button')!;
    expect(openSlotBtn).not.toBeDisabled();
    fireEvent.click(openSlotBtn);
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 6: Customer
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Omar Al Rashid' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'omar@example.ae' } });
    fireEvent.change(screen.getByLabelText(/Mobile Number/i), { target: { value: '0509876543' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 7: Review & Submit
    const confirmBox = screen.getByRole('checkbox');
    fireEvent.click(confirmBox);
    fireEvent.click(screen.getByRole('button', { name: /Submit Booking Request/i }));

    await waitFor(() => {
      expect(
        screen.getByText('Your appointment request has been submitted successfully.')
      ).toBeInTheDocument();
      expect(
        screen.getByText('Your booking is awaiting confirmation from our team.')
      ).toBeInTheDocument();
      expect(screen.getByText('AI-2026-XYZ789')).toBeInTheDocument();
    });
  });
});

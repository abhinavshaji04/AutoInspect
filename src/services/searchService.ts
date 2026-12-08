import { listAppointments } from './bookingService';
import { listCustomers } from './customerService';
import { listDefects } from './defectService';
import { listEmployees } from './employeeService';
import { listInspections } from './inspectionService';
import { listVehicles } from './vehicleService';

export type SearchResultCategory = 'VEHICLE' | 'CUSTOMER' | 'INSPECTION' | 'APPOINTMENT' | 'EMPLOYEE' | 'DEFECT';

export interface GlobalSearchResult {
  id: string;
  category: SearchResultCategory;
  title: string;
  subtitle: string;
  link: string;
}

export async function executeGlobalSearch(
  rawQuery: string,
  options: { canReadEmployees: boolean }
): Promise<GlobalSearchResult[]> {
  const q = rawQuery.trim().toLowerCase();
  if (q.length < 2) return [];

  const [vehicles, customers, inspections, defects, employees, appointments] = await Promise.all([
    listVehicles(),
    listCustomers(),
    listInspections(),
    listDefects(),
    options.canReadEmployees ? listEmployees().catch(() => []) : Promise.resolve([]),
    listAppointments().catch(() => []),
  ]);

  const results: GlobalSearchResult[] = [];

  for (const v of vehicles) {
    const haystack = `${v.manufacturer} ${v.model} ${v.registrationNumber} ${v.vin} ${v.ownerName}`.toLowerCase();
    if (haystack.includes(q)) {
      results.push({
        id: v.id,
        category: 'VEHICLE',
        title: `${v.manufacturer} ${v.model} (${v.registrationNumber})`,
        subtitle: `VIN: ${v.vin || '—'} · Owner: ${v.ownerName} · ${v.status}`,
        link: `/vehicles/${v.id}`,
      });
    }
  }

  for (const c of customers) {
    const haystack = `${c.fullName} ${c.phoneNumber} ${c.email} ${c.customerType}`.toLowerCase();
    if (haystack.includes(q)) {
      results.push({
        id: c.id,
        category: 'CUSTOMER',
        title: c.fullName,
        subtitle: `${c.customerType} · ${c.phoneNumber} · ${c.email}`,
        link: `/customers/${c.id}`,
      });
    }
  }

  for (const i of inspections) {
    const haystack = `${i.reportNumber} ${i.vehicleLabel} ${i.registrationNumber} ${i.inspectorName}`.toLowerCase();
    if (haystack.includes(q)) {
      results.push({
        id: i.id,
        category: 'INSPECTION',
        title: `${i.reportNumber} — ${i.vehicleLabel}`,
        subtitle: `Reg: ${i.registrationNumber} · Inspector: ${i.inspectorName} · ${i.status}`,
        link: `/inspections/${i.id}`,
      });
    }
  }

  for (const e of employees) {
    const haystack = `${e.displayName} ${e.email} ${e.role} ${e.department}`.toLowerCase();
    if (haystack.includes(q)) {
      results.push({
        id: e.id,
        category: 'EMPLOYEE',
        title: e.displayName,
        subtitle: `${e.role} · ${e.department} · ${e.email}`,
        link: `/employees`,
      });
    }
  }

  for (const d of defects) {
    const haystack = `${d.title} ${d.description} ${d.vehicleLabel} ${d.severity}`.toLowerCase();
    if (haystack.includes(q)) {
      results.push({
        id: d.id,
        category: 'DEFECT',
        title: d.title,
        subtitle: `${d.severity} · ${d.status} · ${d.vehicleLabel}`,
        link: `/defects`,
      });
    }
  }

  for (const a of appointments) {
    const haystack = `${a.bookingReference} ${a.customerName} ${a.customerPhone} ${a.vehicleRegistration} ${a.vehicleMake} ${a.vehicleModel} ${a.serviceName}`.toLowerCase();
    if (haystack.includes(q)) {
      results.push({
        id: a.id,
        category: 'APPOINTMENT',
        title: `${a.bookingReference} — ${a.customerName}`,
        subtitle: `${a.vehicleYear} ${a.vehicleMake} ${a.vehicleModel} (${a.vehicleRegistration}) · ${a.appointmentDate} · ${a.status.toUpperCase()}`,
        link: `/appointments`,
      });
    }
  }

  return results.slice(0, 40);
}


import { jsPDF } from 'jspdf';
import { INSPECTION_CATEGORY_LABELS, INSPECTION_CATEGORY_ORDER } from '../constants/inspectionTemplate';
import type {
  CompanySettings,
  Customer,
  Defect,
  Inspection,
  InspectionItem,
  InspectionPhoto,
  Vehicle,
} from '../types/models';
import { formatDate, formatDateTime } from './dateUtils';
import { ROADWORTHINESS_DISCLAIMER } from './healthScoring';

export interface GenerateReportInput {
  inspection: Inspection;
  vehicle?: Vehicle | null;
  customer?: Customer | null;
  items: InspectionItem[];
  defects: Defect[];
  photos: InspectionPhoto[];
  settings?: CompanySettings | null;
}

async function fetchImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { mode: 'cors' });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read image blob'));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function ensurePageSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight > pageHeight - 20) {
    doc.addPage();
    return 18;
  }
  return currentY;
}

export async function buildInspectionPdfDocument(input: GenerateReportInput): Promise<jsPDF> {
  const { inspection, vehicle, customer, items, defects, photos, settings } = input;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  // Header Banner (Dark Navy)
  doc.setFillColor(15, 30, 54);
  doc.rect(0, 0, pageWidth, 30, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(settings?.companyName || 'AutoInspect', margin, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(settings?.tagline || 'Enterprise Automotive Inspection & Fleet Management', margin, 19);
  if (settings?.phone || settings?.email) {
    doc.text([settings.phone, settings.email].filter(Boolean).join('  |  '), margin, 25);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('VEHICLE INSPECTION REPORT', pageWidth - margin, 13, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Report ID: ${inspection.reportNumber || inspection.id}`, pageWidth - margin, 19, { align: 'right' });
  doc.text(`Date: ${formatDate(inspection.submittedAt || inspection.updatedAt || inspection.createdAt)}`, pageWidth - margin, 25, { align: 'right' });

  y = 38;

  // Overall Health Score Banner
  const score = inspection.healthScore ?? 0;
  const grade = inspection.conditionGrade || 'POOR';
  doc.setFillColor(244, 247, 251);
  doc.setDrawColor(214, 223, 236);
  doc.roundedRect(margin, y, contentWidth, 24, 2, 2, 'FD');

  doc.setTextColor(15, 30, 54);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('OVERALL VEHICLE HEALTH SCORE', margin + 5, y + 8);

  doc.setFontSize(20);
  if (grade === 'EXCELLENT') doc.setTextColor(16, 128, 72);
  else if (grade === 'GOOD') doc.setTextColor(37, 99, 235);
  else if (grade === 'AVERAGE') doc.setTextColor(180, 110, 12);
  else doc.setTextColor(190, 35, 45);
  doc.text(`${score} / 100  (${grade})`, margin + 5, y + 18);

  doc.setTextColor(70, 82, 100);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Status: ${inspection.status}`, pageWidth - margin - 5, y + 8, { align: 'right' });
  doc.text(
    `Items Checked: ${inspection.completedItems}/${inspection.totalItems}  |  Critical Defects: ${inspection.criticalDefectCount}`,
    pageWidth - margin - 5,
    y + 15,
    { align: 'right' }
  );
  if (inspection.scoreBreakdown?.hasUnresolvedSafetyCritical) {
    doc.setTextColor(190, 35, 45);
    doc.setFont('helvetica', 'bold');
    doc.text('WARNING: Unresolved critical safety defect(s) identified.', pageWidth - margin - 5, y + 21, { align: 'right' });
  }

  y += 30;

  // Vehicle & Inspection Metadata (Two columns)
  y = ensurePageSpace(doc, y, 42);
  const colW = (contentWidth - 6) / 2;

  doc.setDrawColor(220, 226, 235);
  doc.roundedRect(margin, y, colW, 38, 2, 2, 'S');
  doc.roundedRect(margin + colW + 6, y, colW, 38, 2, 2, 'S');

  doc.setTextColor(15, 30, 54);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Vehicle Details', margin + 4, y + 7);
  doc.text('Inspection & Customer Info', margin + colW + 10, y + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(55, 65, 81);
  const vehLines = [
    `Vehicle: ${vehicle ? `${vehicle.manufacturer} ${vehicle.model} (${vehicle.manufacturingYear})` : inspection.vehicleLabel}`,
    `Reg. No: ${vehicle?.registrationNumber || inspection.registrationNumber}`,
    `VIN / Chassis: ${vehicle?.vin || '—'}`,
    `Fuel / Trans: ${vehicle ? `${vehicle.fuelType} / ${vehicle.transmission}` : '—'}`,
    `Odometer: ${inspection.odometerAtInspection ?? vehicle?.mileage ?? '—'} km`,
  ];
  vehLines.forEach((line, idx) => doc.text(line, margin + 4, y + 13 + idx * 5));

  const metaLines = [
    `Customer: ${customer?.fullName || inspection.customerName || vehicle?.ownerName || '—'}`,
    `Contact: ${customer?.phoneNumber || vehicle?.ownerContact || '—'}`,
    `Inspector: ${inspection.inspectorName}`,
    `Approval: ${inspection.approvedByName ? `${inspection.approvedByName} (${formatDate(inspection.approvedAt)})` : 'Pending Approval'}`,
    `Generated: ${formatDateTime(new Date().toISOString())}`,
  ];
  metaLines.forEach((line, idx) => doc.text(line, margin + colW + 10, y + 13 + idx * 5));

  y += 44;

  // Checklist by Category
  for (const cat of INSPECTION_CATEGORY_ORDER) {
    const catItems = items.filter((it) => it.category === cat);
    if (catItems.length === 0) continue;

    y = ensurePageSpace(doc, y, 16);
    doc.setFillColor(15, 30, 54);
    doc.rect(margin, y, contentWidth, 7, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(INSPECTION_CATEGORY_LABELS[cat].toUpperCase(), margin + 3, y + 5);
    y += 9;

    for (const item of catItems) {
      const remarkText = item.defectDescription || item.remarks || '';
      const wrappedRemark = remarkText ? doc.splitTextToSize(remarkText, contentWidth - 78) : [];
      const rowHeight = Math.max(6.5, wrappedRemark.length * 4 + 3);
      y = ensurePageSpace(doc, y, rowHeight);

      doc.setDrawColor(232, 236, 242);
      doc.line(margin, y + rowHeight, margin + contentWidth, y + rowHeight);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      doc.text(item.label, margin + 2, y + 4.5);

      if (item.status === 'GOOD') doc.setTextColor(16, 128, 72);
      else if (item.status === 'NEEDS_ATTENTION') doc.setTextColor(180, 110, 12);
      else if (item.status === 'CRITICAL') doc.setTextColor(190, 35, 45);
      else doc.setTextColor(100, 116, 139);

      doc.setFont('helvetica', 'bold');
      doc.text(item.status.replace('_', ' '), margin + 52, y + 4.5);

      if (wrappedRemark.length > 0) {
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(71, 85, 105);
        doc.text(wrappedRemark, margin + 82, y + 4.5);
      }

      y += rowHeight;
    }
    y += 4;
  }

  // Recorded Defects
  y = ensurePageSpace(doc, y, 20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 30, 54);
  doc.text(`Recorded Defects (${defects.length})`, margin, y + 4);
  y += 8;

  if (defects.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No defects recorded during this inspection.', margin, y + 4);
    y += 10;
  } else {
    for (const def of defects) {
      const descLines = doc.splitTextToSize(`${def.title} [${def.severity} / ${def.status}] — ${def.description}`, contentWidth - 4);
      const h = descLines.length * 4.5 + 4;
      y = ensurePageSpace(doc, y, h);
      doc.setFillColor(254, 242, 242);
      doc.rect(margin, y, contentWidth, h, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(55, 65, 81);
      doc.text(descLines, margin + 2, y + 4.5);
      y += h + 2;
    }
  }

  // Remarks & Recommendations
  y = ensurePageSpace(doc, y, 28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 30, 54);
  doc.text('Inspector Remarks', margin, y + 4);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(55, 65, 81);
  const remarksLines = doc.splitTextToSize(inspection.generalRemarks || 'No additional remarks provided.', contentWidth);
  doc.text(remarksLines, margin, y);
  y += remarksLines.length * 4.5 + 5;

  y = ensurePageSpace(doc, y, 24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 30, 54);
  doc.text('Recommendations', margin, y + 4);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(55, 65, 81);
  const recLines = doc.splitTextToSize(inspection.recommendations || 'Continue scheduled preventive maintenance.', contentWidth);
  doc.text(recLines, margin, y);
  y += recLines.length * 4.5 + 8;

  // Inspection Photographs (up to 12 embedded cleanly)
  if (photos.length > 0) {
    y = ensurePageSpace(doc, y, 60);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 30, 54);
    doc.text(`Inspection Photographs (${photos.length})`, margin, y + 4);
    y += 9;

    const thumbW = 56;
    const thumbH = 40;
    let col = 0;

    for (const photo of photos.slice(0, 12)) {
      if (col === 0) {
        y = ensurePageSpace(doc, y, thumbH + 12);
      }
      const x = margin + col * (thumbW + 6);
      const dataUrl = await fetchImageAsDataUrl(photo.downloadUrl);
      if (dataUrl) {
        try {
          doc.addImage(dataUrl, 'JPEG', x, y, thumbW, thumbH);
        } catch {
          doc.rect(x, y, thumbW, thumbH);
        }
      } else {
        doc.setDrawColor(203, 213, 225);
        doc.rect(x, y, thumbW, thumbH);
        doc.setFontSize(7.5);
        doc.text('Photo stored in cloud', x + 4, y + 20);
      }
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text((photo.caption || photo.category).slice(0, 32), x, y + thumbH + 4);

      col += 1;
      if (col >= 3) {
        col = 0;
        y += thumbH + 10;
      }
    }
    if (col !== 0) {
      y += thumbH + 10;
    }
  }

  // Disclaimer box
  y = ensurePageSpace(doc, y, 18);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  const disclaimerText = settings?.reportFooterDisclaimer || ROADWORTHINESS_DISCLAIMER;
  const discLines = doc.splitTextToSize(disclaimerText, contentWidth - 6);
  const discH = discLines.length * 4 + 6;
  doc.roundedRect(margin, y, contentWidth, discH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(discLines, margin + 3, y + 5);

  // Page Numbers on every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const pageH = doc.internal.pageSize.getHeight();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `AutoInspect Report ${inspection.reportNumber || inspection.id}`,
      margin,
      pageH - 8
    );
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageH - 8, { align: 'right' });
  }

  return doc;
}

export async function downloadInspectionPdf(input: GenerateReportInput): Promise<void> {
  const doc = await buildInspectionPdfDocument(input);
  const fileName = `${input.inspection.reportNumber || input.inspection.id}_${input.inspection.registrationNumber || 'vehicle'}.pdf`;
  doc.save(fileName.replace(/\s+/g, '_'));
}

export async function printInspectionPdf(input: GenerateReportInput): Promise<void> {
  const doc = await buildInspectionPdfDocument(input);
  doc.autoPrint();
  const blobUrl = doc.output('bloburl');
  window.open(String(blobUrl), '_blank', 'noopener,noreferrer');
}


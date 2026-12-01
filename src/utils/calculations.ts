import type { OrderRecord, PrintSide, ServiceType } from '../types/lrms.js';

export interface PhotocopyCalculation {
  pageCount: number;
  copyCount: number;
  printSide: PrintSide;
  totalPrintSides: number;
  sheetsPerCopy: number;
  totalPaperSheets: number;
}

/**
 * Menghitung jumlah sisi cetak aktual dan jumlah lembar kertas aktual
 * dengan penanganan akurat untuk cetakan 1 sisi maupun 2 sisi (termasuk halaman ganjil).
 *
 * Contoh:
 * - 10 halaman, 5 rangkap, 1 sisi -> 50 sisi cetak, 50 lembar kertas
 * - 10 halaman, 5 rangkap, 2 sisi -> 50 sisi cetak, 25 lembar kertas
 * - 11 halaman, 5 rangkap, 2 sisi -> 55 sisi cetak, 30 lembar kertas (6 lembar/rangkap)
 */
export function calculatePhotocopyMetrics(
  pageCount: number,
  copyCount: number,
  printSide: PrintSide
): PhotocopyCalculation {
  const safePages = Math.max(0, Math.floor(Number(pageCount) || 0));
  const safeCopies = Math.max(0, Math.floor(Number(copyCount) || 0));

  const totalPrintSides = safePages * safeCopies;
  const sheetsPerCopy = printSide === 'dua_sisi' ? Math.ceil(safePages / 2) : safePages;
  const totalPaperSheets = sheetsPerCopy * safeCopies;

  return {
    pageCount: safePages,
    copyCount: safeCopies,
    printSide,
    totalPrintSides,
    sheetsPerCopy,
    totalPaperSheets,
  };
}

export function formatDateID(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTimeID(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDurationID(minutes?: number | null): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '-';
  const safe = Math.max(0, minutes);
  if (safe < 1) return '< 1 mnt';
  if (safe < 60) return `${Math.round(safe)} mnt`;
  const totalMinutes = Math.round(safe);
  if (totalMinutes < 1440) {
    const hours = Math.floor(totalMinutes / 60);
    const rem = totalMinutes % 60;
    return rem > 0 ? `${hours} jam ${rem} mnt` : `${hours} jam`;
  }
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  return hours > 0 ? `${days} hr ${hours} jam` : `${days} hr`;
}

export function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isLazuardiEmail(email: string, allowedDomain = 'lazuardi.sch.id'): boolean {
  const normalized = email.trim().toLowerCase();
  const cleanDomain = allowedDomain.trim().replace(/^@+/, '').toLowerCase();
  const suffix = `@${cleanDomain}`;
  return Boolean(cleanDomain) && normalized.endsWith(suffix) && normalized.length > suffix.length && !normalized.includes(' ');
}

export function getServiceLabel(serviceType: string): string {
  switch (serviceType) {
    case 'galon':
      return 'Air Galon';
    case 'fotokopi':
      return 'Fotokopi';
    case 'laminating':
      return 'Laminating';
    default:
      return serviceType;
  }
}

export function getRoleLabel(role: string): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'admin_resources':
      return 'Admin Resources';
    case 'kepala_unit':
      return 'Kepala Unit';
    case 'user':
      return 'User / Pemesan';
    default:
      return role;
  }
}

export type OrderSlaStatus =
  | 'memenuhi'
  | 'melebihi'
  | 'menunggu_respon'
  | 'berjalan'
  | 'terlambat_aktif'
  | 'dibatalkan';

export interface OrderTimelineMetrics {
  order: OrderRecord;
  firstResponseAt: string | null;
  completedAt: string | null;
  responseMinutes: number | null;
  processingMinutes: number | null;
  resolutionMinutes: number | null;
  elapsedMinutes: number;
  slaTargetMinutes: number;
  slaStatus: OrderSlaStatus;
}

const DEFAULT_SLA_MINUTES: Record<ServiceType, number> = {
  galon: 60,
  fotokopi: 120,
  laminating: 90,
};

export function computeOrderTimelineMetrics(
  order: OrderRecord,
  slaMap: Partial<Record<ServiceType, number>> = {},
  nowMs = Date.now()
): OrderTimelineMetrics {
  const createdMs = new Date(order.created_at).getTime();
  const slaTargetMinutes = slaMap[order.service_type] || DEFAULT_SLA_MINUTES[order.service_type] || 120;

  let firstResponseAt: string | null = order.processed_at || null;
  if (!firstResponseAt && Array.isArray(order.history) && order.history.length > 0) {
    const responseEvents = order.history
      .filter((h) => h.to_status !== 'Menunggu Diproses' && h.to_status !== 'Dibatalkan')
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    if (responseEvents[0]?.created_at) {
      firstResponseAt = responseEvents[0].created_at;
    }
  }
  if (
    !firstResponseAt &&
    ['Diproses', 'Dalam Pengiriman', 'Siap Diambil', 'Selesai'].includes(order.status)
  ) {
    firstResponseAt = order.completed_at || order.updated_at || null;
  }

  const completedAt =
    order.status === 'Selesai' ? order.completed_at || order.updated_at || null : null;

  const firstRespMs = firstResponseAt ? new Date(firstResponseAt).getTime() : NaN;
  const completedMs = completedAt ? new Date(completedAt).getTime() : NaN;

  const responseMinutes =
    Number.isFinite(createdMs) && Number.isFinite(firstRespMs)
      ? Math.max(0, (firstRespMs - createdMs) / 60000)
      : null;

  const processingMinutes =
    Number.isFinite(firstRespMs) && Number.isFinite(completedMs)
      ? Math.max(0, (completedMs - firstRespMs) / 60000)
      : null;

  const resolutionMinutes =
    Number.isFinite(createdMs) && Number.isFinite(completedMs)
      ? Math.max(0, (completedMs - createdMs) / 60000)
      : null;

  const cancelMs = order.cancelled_at
    ? new Date(order.cancelled_at).getTime()
    : new Date(order.updated_at).getTime();

  const elapsedMinutes =
    resolutionMinutes !== null
      ? resolutionMinutes
      : order.status === 'Dibatalkan' && Number.isFinite(createdMs) && Number.isFinite(cancelMs)
      ? Math.max(0, (cancelMs - createdMs) / 60000)
      : Number.isFinite(createdMs)
      ? Math.max(0, (nowMs - createdMs) / 60000)
      : 0;

  let slaStatus: OrderSlaStatus;
  if (order.status === 'Dibatalkan') {
    slaStatus = 'dibatalkan';
  } else if (order.status === 'Selesai') {
    slaStatus = (resolutionMinutes ?? 0) <= slaTargetMinutes ? 'memenuhi' : 'melebihi';
  } else if (elapsedMinutes > slaTargetMinutes) {
    slaStatus = 'terlambat_aktif';
  } else if (order.status === 'Menunggu Diproses') {
    slaStatus = 'menunggu_respon';
  } else {
    slaStatus = 'berjalan';
  }

  return {
    order,
    firstResponseAt,
    completedAt,
    responseMinutes,
    processingMinutes,
    resolutionMinutes,
    elapsedMinutes,
    slaTargetMinutes,
    slaStatus,
  };
}

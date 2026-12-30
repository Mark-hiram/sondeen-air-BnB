export function formatKes(amount: number): string {
  return `KSh ${Number(amount || 0).toLocaleString('en-KE')}`;
}

export function formatTime12h(hhmm: string): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm || '');
  if (!match) return hhmm || '—';
  const h = Number(match[1]);
  const m = match[2];
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${period}`;
}

export function formatShortDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const dt = new Date(`${iso}T00:00:00.000Z`);
  return dt.toLocaleDateString('en-KE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatPhoneDisplay(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.startsWith('254') && digits.length === 12) {
    const local = `0${digits.slice(3)}`;
    return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
  }
  return raw;
}

export function toTelHref(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.startsWith('0')) return `tel:+254${digits.slice(1)}`;
  if (digits.startsWith('254')) return `tel:+${digits}`;
  return `tel:${digits}`;
}

export function toWhatsAppHref(phone: string, text?: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  const intl = digits.startsWith('0')
    ? `254${digits.slice(1)}`
    : digits.startsWith('254')
      ? digits
      : `254${digits}`;
  const query = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${intl}${query}`;
}

export function getTodayIsoLocal(): string {
  const nowNairobi = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return nowNairobi.toISOString().slice(0, 10);
}

export function addDaysIso(iso: string, days: number): string {
  const dt = new Date(`${iso}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function formatDateTimeEat(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return (
    new Intl.DateTimeFormat('en-KE', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Africa/Nairobi',
    }).format(dt) + ' EAT'
  );
}

export function formatBookingStatusLabel(status: string): string {
  switch (status) {
    case 'pending_payment':
      return 'Pending (2-hr hold)';
    case 'confirmed':
      return 'Confirmed';
    case 'checked_in':
      return 'Checked in';
    case 'checked_out':
      return 'Checked out';
    case 'cancelled':
      return 'Cancelled';
    case 'expired':
      return 'Hold expired';
    default:
      return status;
  }
}

export function formatPaymentStatusLabel(status: string): string {
  switch (status) {
    case 'paid':
      return 'Paid';
    case 'pending':
      return 'Payment pending';
    case 'refunded':
      return 'Refunded';
    default:
      return 'Unpaid';
  }
}

export function bookingStatusTone(status: string): string {
  switch (status) {
    case 'confirmed':
    case 'checked_in':
      return 'text-[#0F3D2E] bg-[#E8F0EC] dark:text-[#A7E3C6] dark:bg-[#133529]';
    case 'pending_payment':
      return 'text-[#8D6B1D] bg-[#F9F2DF] dark:text-[#F1D58A] dark:bg-[#3A2E11]';
    case 'cancelled':
    case 'expired':
      return 'text-[#991B1B] bg-[#FEE2E2] dark:text-[#FCA5A5] dark:bg-[#3B1515]';
    default:
      return 'text-[#52615A] bg-[#F4F7F5] dark:text-[#A7B8B0] dark:bg-[#142B23]';
  }
}

export function paymentStatusTone(status: string): string {
  switch (status) {
    case 'paid':
      return 'text-[#0F3D2E] bg-[#E8F0EC] dark:text-[#A7E3C6] dark:bg-[#133529]';
    case 'pending':
      return 'text-[#8D6B1D] bg-[#F9F2DF] dark:text-[#F1D58A] dark:bg-[#3A2E11]';
    case 'refunded':
      return 'text-[#52615A] bg-[#F4F7F5] dark:text-[#A7B8B0] dark:bg-[#142B23]';
    default:
      return 'text-[#52615A] bg-[#F4F7F5] dark:text-[#A7B8B0] dark:bg-[#142B23]';
  }
}

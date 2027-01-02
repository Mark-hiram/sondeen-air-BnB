export type BookingStatus =
  | 'pending_payment'
  | 'confirmed'
  | 'checked_in'
  | 'checked_out'
  | 'cancelled'
  | 'expired';

export type PaymentStatus = 'unpaid' | 'pending' | 'paid' | 'refunded';

export type PaymentMethod = 'pay_on_arrival' | 'mpesa' | 'cash' | 'bank';

export type StaffRole = 'owner' | 'caretaker';

export interface UnitPhoto {
  id: number;
  unitId: number;
  url: string;
  caption: string;
  isCover: boolean;
  sortOrder: number;
}

export interface Unit {
  id: number;
  name: string;
  slug: string;
  summary: string;
  description: string;
  maxGuests: number;
  bedrooms: number;
  bathrooms: number;
  baseRateKes: number;
  weekendRateKes: number;
  amenities: string[];
  isActive: boolean;
  sortOrder: number;
  photos: UnitPhoto[];
}

export interface SeasonalRate {
  id: number;
  unitId: number | null;
  unitName?: string | null;
  label: string;
  startDate: string;
  endDate: string;
  nightlyRateKes: number;
}

export interface NightlyBreakdownItem {
  date: string;
  rateKes: number;
  label: string;
  isWeekend: boolean;
  isHoliday: boolean;
}

export interface PriceQuote {
  unitId: number;
  unitName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  nightlyBreakdown: NightlyBreakdownItem[];
  totalAmountKes: number;
  defaultCheckInTime: string;
  defaultCheckOutTime: string;
  freeCancellationHours: number;
  available: boolean;
  conflictReason?: string;
}

export interface PropertySettings {
  id: number;
  propertyName: string;
  tagline: string;
  locationLabel: string;
  primaryPhone: string;
  secondaryPhone: string;
  defaultCheckInTime: string;
  defaultCheckOutTime: string;
  freeCancellationHours: number;
  weekendDays: number[]; // 0=Sun..6=Sat, default [5,6] (Fri/Sat nights)
  mapLat: number;
  mapLng: number;
  directionsNote: string;
}

export interface DateRangeItem {
  startDate: string;
  endDate: string;
  kind: 'booked' | 'held' | 'blocked';
  label?: string;
}

export interface PaymentRecord {
  id: number;
  bookingId: number;
  bookingReference?: string;
  guestName?: string;
  unitName?: string;
  amountKes: number;
  method: string;
  status: string;
  phoneNumber: string | null;
  merchantRequestId: string | null;
  checkoutRequestId: string | null;
  mpesaReceiptNumber: string | null;
  resultDesc: string | null;
  recordedBy: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface BookingRecord {
  id: number;
  reference: string;
  unitId: number;
  unitName?: string;
  guestName: string;
  guestPhone: string;
  guestEmail: string | null;
  checkIn: string;
  checkOut: string;
  nights: number;
  customCheckInTime: string;
  customCheckOutTime: string;
  guestCount: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  nightlyBreakdown: NightlyBreakdownItem[];
  totalAmountKes: number;
  holdExpiresAt: string | null;
  cancellationRequestedAt: string | null;
  cancellationReason: string | null;
  cancellationStatus: 'none' | 'requested' | 'approved' | 'declined';
  cancellationFreeEligible: boolean;
  source: 'online' | 'walk_in';
  notes: string | null;
  createdAt: string;
  payments?: PaymentRecord[];
}

export interface BlockedDateRecord {
  id: number;
  unitId: number;
  unitName?: string;
  startDate: string;
  endDate: string;
  reason: string;
  createdBy: string | null;
  createdAt: string;
}

export interface StaffUser {
  id: number;
  uid: string | null;
  email: string;
  displayName: string;
  role: StaffRole;
  isActive: boolean;
  createdAt: string;
}

export interface NotificationLogItem {
  id: number;
  bookingId: number | null;
  bookingReference?: string | null;
  channel: 'sms' | 'email';
  recipient: string;
  eventType: string;
  subject: string | null;
  messagePreview: string;
  status: 'sent' | 'pending_config' | 'failed';
  providerNote: string | null;
  createdAt: string;
}

export interface GuestSummary {
  phone: string;
  name: string;
  email: string | null;
  totalStays: number;
  completedStays: number;
  totalSpentKes: number;
  lastCheckIn: string;
  lastUnitName: string;
}

export interface DashboardSummary {
  todayDate: string;
  checkInsToday: BookingRecord[];
  checkOutsToday: BookingRecord[];
  activeStaysCount: number;
  totalUnitsCount: number;
  occupancyRatePct: number;
  monthlyIncomeKes: number;
  pendingBalanceKes: number;
  pendingCancellationsCount: number;
  recentPayments: PaymentRecord[];
  smsConfigured: boolean;
  emailConfigured: boolean;
  mpesaConfigured?: boolean;
  mpesaEnv?: 'sandbox' | 'production';
}

export interface GuestReview {
  id: number;
  guestName: string;
  unitName: string;
  rating: number;
  comment: string;
  stayLabel: string;
  isApproved?: boolean;
  createdAt: string;
}

export interface ReviewsSummary {
  reviews: GuestReview[];
  averageRating: number;
  totalCount: number;
}

export type AuditLogCategory =
  | 'check_in'
  | 'booking'
  | 'payment'
  | 'review'
  | 'settings'
  | 'staff';

export interface StaffAuditLogItem {
  id: number;
  actorEmail: string;
  actorName: string;
  actorRole: StaffRole;
  action: string;
  category: AuditLogCategory;
  targetType: string;
  targetId: string | null;
  summary: string;
  details: Record<string, unknown> | null;
  createdAt: string;
}

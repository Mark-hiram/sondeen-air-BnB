import {
  boolean,
  date,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { NightlyBreakdownItem } from '../types.ts';

export const units = pgTable('units', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  summary: text('summary').notNull().default(''),
  description: text('description').notNull().default(''),
  maxGuests: integer('max_guests').notNull().default(2),
  bedrooms: integer('bedrooms').notNull().default(1),
  bathrooms: integer('bathrooms').notNull().default(1),
  baseRateKes: integer('base_rate_kes').notNull(),
  weekendRateKes: integer('weekend_rate_kes').notNull(),
  amenities: jsonb('amenities').$type<string[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const unitPhotos = pgTable('unit_photos', {
  id: serial('id').primaryKey(),
  unitId: integer('unit_id')
    .references(() => units.id, { onDelete: 'cascade' })
    .notNull(),
  url: text('url').notNull(),
  imageData: text('image_data'), // Optional base64 payload for admin-uploaded photos
  mimeType: text('mime_type'),
  caption: text('caption').notNull().default(''),
  isCover: boolean('is_cover').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const seasonalRates = pgTable('seasonal_rates', {
  id: serial('id').primaryKey(),
  unitId: integer('unit_id').references(() => units.id, { onDelete: 'cascade' }), // null = applies to all units
  label: text('label').notNull(),
  startDate: date('start_date').notNull(),
  endDate: date('end_date').notNull(), // exclusive
  nightlyRateKes: integer('nightly_rate_kes').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const bookings = pgTable(
  'bookings',
  {
    id: serial('id').primaryKey(),
    reference: text('reference').notNull().unique(),
    unitId: integer('unit_id')
      .references(() => units.id, { onDelete: 'restrict' })
      .notNull(),
    guestName: text('guest_name').notNull(),
    guestPhone: text('guest_phone').notNull(),
    guestEmail: text('guest_email'),
    checkIn: date('check_in').notNull(),
    checkOut: date('check_out').notNull(), // exclusive (check-out day available for next check-in)
    nights: integer('nights').notNull(),
    customCheckInTime: text('custom_check_in_time').notNull().default('14:00'),
    customCheckOutTime: text('custom_check_out_time').notNull().default('10:00'),
    guestCount: integer('guest_count').notNull().default(1),
    status: text('status').notNull().default('confirmed'), // pending_payment | confirmed | checked_in | checked_out | cancelled | expired
    paymentStatus: text('payment_status').notNull().default('unpaid'), // unpaid | pending | paid | refunded
    paymentMethod: text('payment_method').notNull().default('pay_on_arrival'), // pay_on_arrival | mpesa | cash | bank
    nightlyBreakdown: jsonb('nightly_breakdown').$type<NightlyBreakdownItem[]>().notNull().default([]),
    totalAmountKes: integer('total_amount_kes').notNull(),
    holdExpiresAt: timestamp('hold_expires_at', { withTimezone: true }),
    cancellationRequestedAt: timestamp('cancellation_requested_at', { withTimezone: true }),
    cancellationReason: text('cancellation_reason'),
    cancellationStatus: text('cancellation_status').notNull().default('none'), // none | requested | approved | declined
    cancellationFreeEligible: boolean('cancellation_free_eligible').notNull().default(true),
    source: text('source').notNull().default('online'), // online | walk_in
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('bookings_reference_idx').on(table.reference)],
);

export const blockedDates = pgTable('blocked_dates', {
  id: serial('id').primaryKey(),
  unitId: integer('unit_id')
    .references(() => units.id, { onDelete: 'cascade' })
    .notNull(),
  startDate: date('start_date').notNull(),
  endDate: date('end_date').notNull(), // exclusive
  reason: text('reason').notNull().default('Maintenance'),
  createdBy: text('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  amountKes: integer('amount_kes').notNull(),
  method: text('method').notNull(), // mpesa_stk | mpesa_paybill | cash | bank
  status: text('status').notNull().default('initiated'), // initiated | verified_paid | failed | reversed
  phoneNumber: text('phone_number'),
  merchantRequestId: text('merchant_request_id'),
  checkoutRequestId: text('checkout_request_id'),
  mpesaReceiptNumber: text('mpesa_receipt_number'),
  resultCode: text('result_code'),
  resultDesc: text('result_desc'),
  callbackPayload: jsonb('callback_payload').$type<Record<string, unknown>>(),
  recordedBy: text('recorded_by'),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const staffUsers = pgTable('staff_users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull().default('Staff Member'),
  role: text('role').notNull().default('caretaker'), // owner | caretaker
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const propertySettings = pgTable('property_settings', {
  id: serial('id').primaryKey(),
  propertyName: text('property_name').notNull().default('Sondip Air BnB'),
  tagline: text('tagline').notNull().default('Your comfortable home away from home.'),
  locationLabel: text('location_label').notNull().default('Kimathi, Nyeri, Kenya — Near the Seminary'),
  primaryPhone: text('primary_phone').notNull().default('0727 774 419'),
  secondaryPhone: text('secondary_phone').notNull().default('0115 868 897'),
  defaultCheckInTime: text('default_check_in_time').notNull().default('14:00'),
  defaultCheckOutTime: text('default_check_out_time').notNull().default('10:00'),
  freeCancellationHours: integer('free_cancellation_hours').notNull().default(24),
  weekendDays: jsonb('weekend_days').$type<number[]>().notNull().default([5, 6]),
  mapLat: doublePrecision('map_lat').notNull().default(-0.4083),
  mapLng: doublePrecision('map_lng').notNull().default(36.9176),
  mpesaMode: text('mpesa_mode').notNull().default('sandbox'),
  directionsNote: text('directions_note')
    .notNull()
    .default('Located in Kimathi, Nyeri, just minutes from St. Paul’s Seminary. Secure gated parking available on-site. Call or WhatsApp upon arrival for swift check-in.'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const notificationsLog = pgTable('notifications_log', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
  channel: text('channel').notNull(), // sms | email
  recipient: text('recipient').notNull(),
  eventType: text('event_type').notNull(),
  subject: text('subject'),
  messagePreview: text('message_preview').notNull(),
  status: text('status').notNull().default('pending_config'), // sent | pending_config | failed
  providerNote: text('provider_note'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const guestReviews = pgTable('guest_reviews', {
  id: serial('id').primaryKey(),
  guestName: text('guest_name').notNull(),
  unitName: text('unit_name').notNull().default('Bedsitter'),
  rating: integer('rating').notNull(),
  comment: text('comment').notNull(),
  stayLabel: text('stay_label').notNull().default(''),
  isApproved: boolean('is_approved').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const staffAuditLogs = pgTable('staff_audit_logs', {
  id: serial('id').primaryKey(),
  actorEmail: text('actor_email').notNull(),
  actorName: text('actor_name').notNull(),
  actorRole: text('actor_role').notNull(), // owner | caretaker
  action: text('action').notNull(),
  category: text('category').notNull(), // check_in | booking | payment | review | settings | staff
  targetType: text('target_type').notNull(), // booking | review | staff | settings
  targetId: text('target_id'),
  summary: text('summary').notNull(),
  details: jsonb('details').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

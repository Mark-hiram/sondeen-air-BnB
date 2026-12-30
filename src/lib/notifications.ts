import nodemailer from 'nodemailer';
import { db } from '../db/index.ts';
import { notificationsLog } from '../db/schema.ts';
import { formatKes, formatTime12Hour } from './pricing.ts';

export function isSmsConfigured(): boolean {
  return Boolean(
    process.env['AFRICAS_TALKING_USERNAME']?.trim() &&
      process.env['AFRICAS_TALKING_API_KEY']?.trim(),
  );
}

export function isEmailConfigured(): boolean {
  return Boolean(
    process.env['SMTP_HOST']?.trim() &&
      process.env['SMTP_USER']?.trim() &&
      process.env['SMTP_PASS']?.trim(),
  );
}

async function sendSmsViaAfricasTalking(toPhone254: string, message: string): Promise<{
  status: 'sent' | 'pending_config' | 'failed';
  note: string;
}> {
  if (!isSmsConfigured()) {
    return {
      status: 'pending_config',
      note: 'Add AFRICAS_TALKING_USERNAME and AFRICAS_TALKING_API_KEY to send live SMS.',
    };
  }

  const username = process.env['AFRICAS_TALKING_USERNAME']!.trim();
  const apiKey = process.env['AFRICAS_TALKING_API_KEY']!.trim();
  const senderId = process.env['AFRICAS_TALKING_SENDER_ID']?.trim();

  const endpoint =
    username === 'sandbox'
      ? 'https://api.sandbox.africastalking.com/version1/messaging'
      : 'https://api.africastalking.com/version1/messaging';

  try {
    const form = new URLSearchParams({
      username,
      to: toPhone254.startsWith('+') ? toPhone254 : `+${toPhone254}`,
      message,
    });
    if (senderId) form.set('from', senderId);

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apiKey,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      return { status: 'failed', note: `SMS gateway returned HTTP ${res.status}.` };
    }
    return { status: 'sent', note: 'Dispatched via Africa’s Talking.' };
  } catch (error) {
    console.error('SMS dispatch failed:', error);
    return { status: 'failed', note: 'Network error contacting SMS provider.' };
  }
}

async function sendEmailViaSmtp(toEmail: string, subject: string, textBody: string): Promise<{
  status: 'sent' | 'pending_config' | 'failed';
  note: string;
}> {
  if (!isEmailConfigured()) {
    return {
      status: 'pending_config',
      note: 'Add SMTP_HOST, SMTP_USER, and SMTP_PASS to send live email receipts.',
    };
  }

  try {
    const port = Number(process.env['SMTP_PORT'] || 587);
    const transporter = nodemailer.createTransport({
      host: process.env['SMTP_HOST']!.trim(),
      port,
      secure: port === 465,
      auth: {
        user: process.env['SMTP_USER']!.trim(),
        pass: process.env['SMTP_PASS']!.trim(),
      },
    });

    await transporter.sendMail({
      from: process.env['SMTP_FROM']?.trim() || process.env['SMTP_USER']!.trim(),
      to: toEmail,
      subject,
      text: textBody,
    });
    return { status: 'sent', note: 'Delivered via SMTP.' };
  } catch (error) {
    console.error('Email dispatch failed:', error);
    return { status: 'failed', note: 'Could not deliver email via SMTP.' };
  }
}

export async function dispatchBookingNotification(params: {
  bookingId: number;
  reference: string;
  eventType:
    | 'booking_confirmed'
    | 'booking_held'
    | 'payment_received'
    | 'cancellation_requested'
    | 'booking_cancelled'
    | 'times_updated';
  guestName: string;
  guestPhone: string;
  guestEmail: string | null;
  unitName: string;
  checkIn: string;
  checkOut: string;
  checkInTime: string;
  checkOutTime: string;
  totalAmountKes: number;
  paymentLabel: string;
  primaryPhone: string;
  secondaryPhone: string;
  holdExpiresAt?: string | null;
}): Promise<void> {
  const ciTime = formatTime12Hour(params.checkInTime);
  const coTime = formatTime12Hour(params.checkOutTime);

  let headline = 'Booking Confirmed';
  if (params.eventType === 'booking_held') headline = 'Reservation Held (2 Hours — Pending Confirmation)';
  if (params.eventType === 'payment_received') headline = 'Payment Received — Booking Confirmed';
  if (params.eventType === 'cancellation_requested') headline = 'Cancellation Request Logged';
  if (params.eventType === 'booking_cancelled') headline = 'Booking Cancelled';
  if (params.eventType === 'times_updated') headline = 'Check-in / Check-out Time Updated';

  let holdLine = '';
  if (params.eventType === 'booking_held') {
    const expiryText = params.holdExpiresAt
      ? new Intl.DateTimeFormat('en-KE', {
          day: 'numeric',
          month: 'short',
          hour: 'numeric',
          minute: '2-digit',
          timeZone: 'Africa/Nairobi',
        }).format(new Date(params.holdExpiresAt)) + ' EAT'
      : '2 hours from booking';
    holdLine = `Hold Expires: ${expiryText} (confirms once approved by staff or paid)\n`;
  }

  const message =
    `Sondeep Air BnB — ${headline}\n` +
    `Ref: ${params.reference}\n` +
    `Guest: ${params.guestName}\n` +
    `Unit: ${params.unitName}\n` +
    `Dates: ${params.checkIn} (${ciTime}) to ${params.checkOut} (${coTime})\n` +
    `Total: ${formatKes(params.totalAmountKes)} (${params.paymentLabel})\n` +
    holdLine +
    `Location: Kimathi, Nyeri near the Seminary\n` +
    `Call/WhatsApp: ${params.primaryPhone} / ${params.secondaryPhone}`;

  // SMS notification
  const smsResult = await sendSmsViaAfricasTalking(params.guestPhone, message);
  try {
    await db.insert(notificationsLog).values({
      bookingId: params.bookingId,
      channel: 'sms',
      recipient: params.guestPhone,
      eventType: params.eventType,
      subject: null,
      messagePreview: message,
      status: smsResult.status,
      providerNote: smsResult.note,
    });
  } catch (err) {
    console.error('Failed to log SMS notification:', err);
  }

  // Email notification (optional)
  if (params.guestEmail && params.guestEmail.includes('@')) {
    const subject = `Sondeep Air BnB: ${headline} (${params.reference})`;
    const emailResult = await sendEmailViaSmtp(params.guestEmail, subject, message);
    try {
      await db.insert(notificationsLog).values({
        bookingId: params.bookingId,
        channel: 'email',
        recipient: params.guestEmail,
        eventType: params.eventType,
        subject,
        messagePreview: message,
        status: emailResult.status,
        providerNote: emailResult.note,
      });
    } catch (err) {
      console.error('Failed to log Email notification:', err);
    }
  }
}

import crypto from 'node:crypto';

export type MpesaEnv = 'sandbox' | 'production';

// Minimum remaining hold window while an M-Pesa STK Push payment is in progress (30 minutes).
// Existing holds longer than this are never shortened.
export const PAYMENT_IN_PROGRESS_HOLD_MS = 30 * 60 * 1000;

export function getMpesaEnv(): MpesaEnv {
  return process.env['MPESA_ENV']?.trim().toLowerCase() === 'production'
    ? 'production'
    : 'sandbox';
}

export function getMpesaBaseUrl(env: MpesaEnv = getMpesaEnv()): string {
  return env === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';
}

export function isMpesaConfigured(): boolean {
  return Boolean(
    process.env['MPESA_CONSUMER_KEY']?.trim() &&
      process.env['MPESA_CONSUMER_SECRET']?.trim() &&
      process.env['MPESA_SHORTCODE']?.trim() &&
      process.env['MPESA_PASSKEY']?.trim() &&
      process.env['MPESA_CALLBACK_URL']?.trim(),
  );
}

export function verifyCallbackSecret(providedToken: string | undefined | null): boolean {
  const expected = process.env['MPESA_CALLBACK_SECRET']?.trim();
  if (!expected) {
    // Allow callbacks when no secret token is configured (relying on Daraja STK Query verification).
    return true;
  }
  if (!providedToken || typeof providedToken !== 'string') return false;
  const a = Buffer.from(providedToken.trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function buildCallbackUrlWithSecret(): string {
  const baseUrl = process.env['MPESA_CALLBACK_URL']?.trim() ?? '';
  const secret = process.env['MPESA_CALLBACK_SECRET']?.trim();
  if (!secret || !baseUrl) return baseUrl;
  const url = new URL(baseUrl);
  url.searchParams.set('token', secret);
  return url.toString();
}

export function extendHoldForPaymentInProgress(
  currentHoldExpiresAt: Date | null | undefined,
  nowMs: number = Date.now(),
  minWindowMs: number = PAYMENT_IN_PROGRESS_HOLD_MS,
): Date {
  const candidateMs = nowMs + minWindowMs;
  const existingMs = currentHoldExpiresAt ? currentHoldExpiresAt.getTime() : 0;
  return new Date(Math.max(existingMs, candidateMs));
}

export function formatMpesaTimestamp(now: Date = new Date()): string {
  // Africa/Nairobi is UTC+3 year-round
  const eat = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    String(eat.getUTCFullYear()) +
    pad(eat.getUTCMonth() + 1) +
    pad(eat.getUTCDate()) +
    pad(eat.getUTCHours()) +
    pad(eat.getUTCMinutes()) +
    pad(eat.getUTCSeconds())
  );
}

export function buildStkPassword(shortcode: string, passkey: string, timestamp: string): string {
  return Buffer.from(`${shortcode}${passkey}${timestamp}`, 'utf8').toString('base64');
}

export interface ParsedMpesaCallback {
  merchantRequestId: string | null;
  checkoutRequestId: string | null;
  resultCode: number | null;
  resultDesc: string;
  amount: number | null;
  mpesaReceiptNumber: string | null;
  phoneNumber: string | null;
}

export function extractCallbackMetadata(payload: unknown): ParsedMpesaCallback {
  const root = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const body = root['Body'] && typeof root['Body'] === 'object' ? (root['Body'] as Record<string, unknown>) : {};
  const stk =
    body['stkCallback'] && typeof body['stkCallback'] === 'object'
      ? (body['stkCallback'] as Record<string, unknown>)
      : {};

  const merchantRequestId =
    typeof stk['MerchantRequestID'] === 'string' ? stk['MerchantRequestID'].trim() : null;
  const checkoutRequestId =
    typeof stk['CheckoutRequestID'] === 'string' ? stk['CheckoutRequestID'].trim() : null;
  const rawResultCode = stk['ResultCode'];
  const resultCode =
    typeof rawResultCode === 'number'
      ? rawResultCode
      : typeof rawResultCode === 'string' && rawResultCode.trim() !== '' && !Number.isNaN(Number(rawResultCode))
        ? Number(rawResultCode)
        : null;
  const resultDesc = typeof stk['ResultDesc'] === 'string' ? stk['ResultDesc'].trim() : '';

  const metadata =
    stk['CallbackMetadata'] && typeof stk['CallbackMetadata'] === 'object'
      ? (stk['CallbackMetadata'] as Record<string, unknown>)
      : {};
  const items = Array.isArray(metadata['Item']) ? metadata['Item'] : [];

  let amount: number | null = null;
  let mpesaReceiptNumber: string | null = null;
  let phoneNumber: string | null = null;

  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;
    const name = item['Name'];
    const value = item['Value'];
    if (name === 'Amount' && value !== undefined && value !== null) {
      const n = Number(value);
      if (Number.isFinite(n)) amount = Math.round(n);
    } else if (name === 'MpesaReceiptNumber' && (typeof value === 'string' || typeof value === 'number')) {
      const r = String(value).trim();
      if (r) mpesaReceiptNumber = r;
    } else if (name === 'PhoneNumber' && (typeof value === 'string' || typeof value === 'number')) {
      const p = String(value).replace(/\D/g, '');
      if (p) phoneNumber = p;
    }
  }

  return {
    merchantRequestId,
    checkoutRequestId,
    resultCode,
    resultDesc,
    amount,
    mpesaReceiptNumber,
    phoneNumber,
  };
}

export interface StkQueryResult {
  ok: boolean;
  resultCode: string;
  resultDesc: string;
}

export function verifyCallbackPayment(params: {
  expectedAmountKes: number;
  parsed: ParsedMpesaCallback;
  queryResult?: StkQueryResult | null;
}): { verified: boolean; reason: string } {
  const { expectedAmountKes, parsed, queryResult } = params;

  if (parsed.resultCode !== 0) {
    return {
      verified: false,
      reason: parsed.resultDesc || `M-Pesa payment failed (ResultCode ${String(parsed.resultCode)}).`,
    };
  }

  if (parsed.amount === null || parsed.amount < expectedAmountKes) {
    return {
      verified: false,
      reason: `Received amount (KSh ${parsed.amount ?? 0}) is less than expected (KSh ${expectedAmountKes}).`,
    };
  }

  if (!parsed.mpesaReceiptNumber) {
    return {
      verified: false,
      reason: 'Missing M-Pesa receipt number in callback metadata.',
    };
  }

  if (queryResult && (!queryResult.ok || queryResult.resultCode !== '0')) {
    return {
      verified: false,
      reason: `Daraja verification did not confirm payment (${queryResult.resultDesc || queryResult.resultCode}).`,
    };
  }

  return { verified: true, reason: 'Payment verified.' };
}

export async function getMpesaAccessToken(): Promise<string> {
  const consumerKey = process.env['MPESA_CONSUMER_KEY']?.trim();
  const consumerSecret = process.env['MPESA_CONSUMER_SECRET']?.trim();
  if (!consumerKey || !consumerSecret) {
    throw new Error('M-Pesa consumer credentials are not configured.');
  }

  const env = getMpesaEnv();
  const auth = Buffer.from(`${consumerKey}:${consumerSecret}`, 'utf8').toString('base64');
  const res = await fetch(
    `${getMpesaBaseUrl(env)}/oauth/v1/generate?grant_type=client_credentials`,
    {
      method: 'GET',
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(12_000),
    },
  );

  if (!res.ok) {
    throw new Error(`Daraja OAuth token request failed with HTTP ${res.status}.`);
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Daraja OAuth response did not include access_token.');
  }
  return data.access_token;
}

export async function initiateStkPush(params: {
  phone254: string;
  amountKes: number;
  accountReference: string;
  transactionDesc: string;
}): Promise<{
  merchantRequestId: string;
  checkoutRequestId: string;
  customerMessage: string;
}> {
  if (!isMpesaConfigured()) {
    throw new Error('M-Pesa Daraja is not configured on the server.');
  }

  const env = getMpesaEnv();
  const shortcode = process.env['MPESA_SHORTCODE']!.trim();
  const passkey = process.env['MPESA_PASSKEY']!.trim();
  const timestamp = formatMpesaTimestamp();
  const password = buildStkPassword(shortcode, passkey, timestamp);
  const accessToken = await getMpesaAccessToken();
  const callBackURL = buildCallbackUrlWithSecret();
  const transactionType =
    process.env['MPESA_TRANSACTION_TYPE']?.trim() === 'CustomerBuyGoodsOnline'
      ? 'CustomerBuyGoodsOnline'
      : 'CustomerPayBillOnline';

  const res = await fetch(`${getMpesaBaseUrl(env)}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      BusinessShortCode: shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: transactionType,
      Amount: Math.max(1, Math.round(params.amountKes)),
      PartyA: params.phone254,
      PartyB: shortcode,
      PhoneNumber: params.phone254,
      CallBackURL: callBackURL,
      AccountReference: params.accountReference.slice(0, 12),
      TransactionDesc: params.transactionDesc.slice(0, 13),
    }),
    signal: AbortSignal.timeout(15_000),
  });

  const data = (await res.json().catch(() => ({}))) as {
    ResponseCode?: string;
    ResponseDescription?: string;
    MerchantRequestID?: string;
    CheckoutRequestID?: string;
    CustomerMessage?: string;
    errorMessage?: string;
  };

  if (!res.ok || data.ResponseCode !== '0' || !data.CheckoutRequestID) {
    throw new Error(
      data.errorMessage || data.ResponseDescription || `M-Pesa STK Push failed (HTTP ${res.status}).`,
    );
  }

  return {
    merchantRequestId: data.MerchantRequestID ?? '',
    checkoutRequestId: data.CheckoutRequestID,
    customerMessage: data.CustomerMessage ?? 'STK Push prompt sent to your phone.',
  };
}

export async function queryStkPushStatus(checkoutRequestId: string): Promise<StkQueryResult> {
  if (!isMpesaConfigured()) {
    return { ok: false, resultCode: 'NOT_CONFIGURED', resultDesc: 'M-Pesa is not configured.' };
  }

  try {
    const env = getMpesaEnv();
    const shortcode = process.env['MPESA_SHORTCODE']!.trim();
    const passkey = process.env['MPESA_PASSKEY']!.trim();
    const timestamp = formatMpesaTimestamp();
    const password = buildStkPassword(shortcode, passkey, timestamp);
    const accessToken = await getMpesaAccessToken();

    const res = await fetch(`${getMpesaBaseUrl(env)}/mpesa/stkpushquery/v1/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        BusinessShortCode: shortcode,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      }),
      signal: AbortSignal.timeout(12_000),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ResultCode?: string | number;
      ResultDesc?: string;
      errorMessage?: string;
    };

    if (!res.ok || data.ResultCode === undefined) {
      return {
        ok: false,
        resultCode: String(res.status),
        resultDesc: data.errorMessage || data.ResultDesc || 'Unable to verify STK Push status.',
      };
    }

    return {
      ok: true,
      resultCode: String(data.ResultCode),
      resultDesc: data.ResultDesc ?? '',
    };
  } catch (err) {
    return {
      ok: false,
      resultCode: 'NETWORK_ERROR',
      resultDesc: err instanceof Error ? err.message : 'STK query network error.',
    };
  }
}

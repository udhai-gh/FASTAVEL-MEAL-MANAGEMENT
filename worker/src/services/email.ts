import { ApiError, type Env } from '../types';

export async function sendOtpEmail(
  env: Env,
  toEmail: string,
  otp: string,
  purpose: 'LOGIN' | 'PASSWORD_RESET'
): Promise<void> {
  const apiKey = env.EMAIL_API_KEY?.trim() || '';
  const fromEmail = env.EMAIL_FROM?.trim() || '';
  const fromName = env.EMAIL_FROM_NAME?.trim() || 'Fastavel Meal Management';
  const provider = (env.EMAIL_PROVIDER?.trim() || 'brevo').toLowerCase();

  if (!apiKey || !fromEmail) {
    throw new ApiError(
      502,
      'EMAIL_DELIVERY_FAILED',
      'Email service is not configured. Contact the administrator.'
    );
  }

  const subject =
    purpose === 'PASSWORD_RESET'
      ? 'Fastavel Password Reset OTP'
      : 'Fastavel Login Verification OTP';
  const htmlContent = `
    <div style="font-family:sans-serif;max-width:480px;margin:auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#065f46;">Fastavel Meal Management</h2>
      <p style="margin:0 0 16px;color:#374151;">Your one-time verification code is:</p>
      <div style="font-size:28px;font-weight:700;letter-spacing:6px;color:#111827;padding:12px 16px;background:#f3f4f6;border-radius:8px;text-align:center;">
        ${otp}
      </div>
      <p style="margin:16px 0 0;font-size:12px;color:#6b7280;">This code expires in 5 minutes. Do not share it with anyone.</p>
    </div>
  `;

  if (provider === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${fromName} <${fromEmail}>`,
        to: [toEmail],
        subject,
        html: htmlContent,
      }),
    });
    if (!res.ok) {
      let detail = 'Unable to send verification email.';
      try {
        const errBody = (await res.json()) as { message?: string };
        if (errBody?.message) detail = errBody.message;
      } catch {
        // ignore JSON parse errors
      }
      throw new ApiError(502, 'EMAIL_DELIVERY_FAILED', detail);
    }
    return;
  }

  // Default: Brevo HTTP v3 API
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sender: { name: fromName, email: fromEmail },
      to: [{ email: toEmail }],
      subject,
      htmlContent,
    }),
  });
  if (!res.ok) {
    let detail = 'Unable to send verification email.';
    try {
      const errBody = (await res.json()) as { message?: string };
      if (errBody?.message) detail = errBody.message;
    } catch {
      // ignore JSON parse errors
    }
    throw new ApiError(502, 'EMAIL_DELIVERY_FAILED', detail);
  }
}

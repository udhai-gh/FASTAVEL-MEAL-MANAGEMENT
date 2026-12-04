import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import type { Env, UserRole } from '../types';

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_PREFIX = 'pbkdf2_sha256';
const textEncoder = new TextEncoder();

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `${PBKDF2_PREFIX}$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(derived)}`;
}

export async function verifyPassword(
  plainPassword: string,
  storedHash: string
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  if (!storedHash) return { valid: false, needsUpgrade: false };

  if (storedHash.startsWith(`${PBKDF2_PREFIX}$`)) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return { valid: false, needsUpgrade: false };
    const iterations = Number(parts[1]);
    if (!Number.isFinite(iterations) || iterations < 10_000) {
      return { valid: false, needsUpgrade: false };
    }
    try {
      const salt = fromBase64(parts[2]);
      const expected = fromBase64(parts[3]);
      const actual = await derivePbkdf2(plainPassword, salt, iterations);
      return { valid: timingSafeEqual(actual, expected), needsUpgrade: false };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  // Option A progressive upgrade: verify legacy $2a$/$2b$/$2y$ bcrypt hashes
  if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$') || storedHash.startsWith('$2y$')) {
    try {
      const valid = bcrypt.compareSync(plainPassword, storedHash);
      return { valid, needsUpgrade: valid };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  return { valid: false, needsUpgrade: false };
}

export function generateOtp(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(arr[0] % 1_000_000).padStart(6, '0');
}

export async function hashOtp(rawOtp: string, secret: string): Promise<string> {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(`${salt}:${rawOtp.trim()}`));
  return `${salt}$${toHex(new Uint8Array(sig))}`;
}

export async function verifyOtpHash(rawOtp: string, storedHash: string, secret: string): Promise<boolean> {
  const idx = storedHash.indexOf('$');
  if (idx <= 0) return false;
  const salt = storedHash.slice(0, idx);
  const expectedHex = storedHash.slice(idx + 1);

  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(`${salt}:${rawOtp.trim()}`));
  const actualHex = toHex(new Uint8Array(sig));
  return timingSafeEqual(textEncoder.encode(actualHex), textEncoder.encode(expectedHex));
}

export function getJwtSecrets(env: Env): { accessSecret: Uint8Array; refreshSecret: Uint8Array; rawAccessSecret: string } {
  const access = env.JWT_SECRET?.trim() || '';
  const refresh = env.JWT_REFRESH_SECRET?.trim() || '';
  if (!access || !refresh) {
    throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be configured.');
  }
  return {
    accessSecret: textEncoder.encode(access),
    refreshSecret: textEncoder.encode(refresh),
    rawAccessSecret: access,
  };
}

export async function createAccessToken(
  env: Env,
  userId: number,
  role: UserRole,
  username: string
): Promise<string> {
  const { accessSecret } = getJwtSecrets(env);
  const expireMinutes = Number(env.ACCESS_TOKEN_EXPIRE_MINUTES || '30');
  return new SignJWT({
    role,
    username,
    type: 'access',
    jti: crypto.randomUUID().replace(/-/g, ''),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(`${expireMinutes}m`)
    .sign(accessSecret);
}

export async function createRefreshToken(
  env: Env,
  userId: number,
  role: UserRole,
  username: string
): Promise<string> {
  const { refreshSecret } = getJwtSecrets(env);
  const expireDays = Number(env.REFRESH_TOKEN_EXPIRE_DAYS || '7');
  return new SignJWT({
    role,
    username,
    type: 'refresh',
    jti: crypto.randomUUID().replace(/-/g, ''),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(`${expireDays}d`)
    .sign(refreshSecret);
}

export async function createOtpChallengeToken(
  env: Env,
  userId: number,
  role: UserRole,
  otpId: number,
  purpose: string = 'LOGIN'
): Promise<string> {
  const { accessSecret } = getJwtSecrets(env);
  const otpExpiry = Number(env.OTP_EXPIRY_MINUTES || '5');
  return new SignJWT({
    role,
    otp_id: otpId,
    purpose,
    type: 'otp_challenge',
    jti: crypto.randomUUID().replace(/-/g, ''),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(`${otpExpiry + 5}m`)
    .sign(accessSecret);
}

export async function decodeAccessToken(env: Env, token: string): Promise<Record<string, unknown> | null> {
  try {
    const { accessSecret } = getJwtSecrets(env);
    const { payload } = await jwtVerify(token, accessSecret, { algorithms: ['HS256'] });
    if (payload.type !== 'access') return null;
    return payload as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function decodeRefreshToken(env: Env, token: string): Promise<Record<string, unknown> | null> {
  try {
    const { refreshSecret } = getJwtSecrets(env);
    const { payload } = await jwtVerify(token, refreshSecret, { algorithms: ['HS256'] });
    if (payload.type !== 'refresh') return null;
    return payload as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function decodeOtpChallengeToken(env: Env, token: string): Promise<Record<string, unknown> | null> {
  try {
    const { accessSecret } = getJwtSecrets(env);
    const { payload } = await jwtVerify(token, accessSecret, { algorithms: ['HS256'] });
    if (payload.type !== 'otp_challenge') return null;
    return payload as Record<string, unknown>;
  } catch {
    return null;
  }
}

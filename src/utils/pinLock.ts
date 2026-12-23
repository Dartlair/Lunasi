const PIN_STORAGE_KEY = 'lunasi-pin-lock';
const PBKDF2_ITERATIONS = 100_000;
const MAX_FREE_ATTEMPTS = 5;

export interface StoredPinConfig {
  enabled: boolean;
  saltHex: string;
  hashHex: string;
  idleMinutes: number;
  algo?: 'pbkdf2' | 'sha256';
  failedAttempts?: number;
  lockedUntil?: number;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

async function hashLegacySha256(pin: string, saltHex: string): Promise<string> {
  const data = new TextEncoder().encode(`${saltHex}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function hashPinWithSalt(pin: string, saltHex: string): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const saltBytes = hexToBytes(saltHex);
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

export function generateSaltHex(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

function persistPinConfig(config: StoredPinConfig): void {
  try {
    localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

export function loadPinConfig(): StoredPinConfig | null {
  try {
    const raw = localStorage.getItem(PIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPinConfig>;
    if (
      parsed &&
      parsed.enabled === true &&
      typeof parsed.saltHex === 'string' &&
      parsed.saltHex.length >= 16 &&
      /^[0-9a-fA-F]+$/.test(parsed.saltHex) &&
      typeof parsed.hashHex === 'string' &&
      parsed.hashHex.length === 64 &&
      /^[0-9a-fA-F]+$/.test(parsed.hashHex)
    ) {
      return {
        enabled: true,
        saltHex: parsed.saltHex,
        hashHex: parsed.hashHex,
        algo: parsed.algo === 'pbkdf2' ? 'pbkdf2' : 'sha256',
        idleMinutes:
          typeof parsed.idleMinutes === 'number' && parsed.idleMinutes >= 1
            ? Math.min(60, Math.round(parsed.idleMinutes))
            : 10,
        failedAttempts:
          typeof parsed.failedAttempts === 'number' && parsed.failedAttempts >= 0
            ? Math.floor(parsed.failedAttempts)
            : 0,
        lockedUntil:
          typeof parsed.lockedUntil === 'number' && parsed.lockedUntil > 0
            ? parsed.lockedUntil
            : 0,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function savePinLock(pin: string, idleMinutes = 10): Promise<StoredPinConfig> {
  if (!isValidPinFormat(pin)) {
    throw new Error('PIN harus terdiri dari 4 sampai 6 angka.');
  }
  const saltHex = generateSaltHex();
  const hashHex = await hashPinWithSalt(pin, saltHex);
  const config: StoredPinConfig = {
    enabled: true,
    saltHex,
    hashHex,
    algo: 'pbkdf2',
    idleMinutes: Math.min(60, Math.max(1, Math.round(idleMinutes))),
    failedAttempts: 0,
    lockedUntil: 0,
  };
  persistPinConfig(config);
  return config;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function getPinLockoutRemainingSeconds(config: StoredPinConfig, nowMs = Date.now()): number {
  const lockedUntil = config.lockedUntil ?? 0;
  if (lockedUntil <= nowMs) return 0;
  return Math.ceil((lockedUntil - nowMs) / 1000);
}

export function recordFailedPinAttempt(config: StoredPinConfig, nowMs = Date.now()): StoredPinConfig {
  const attempts = (config.failedAttempts ?? 0) + 1;
  let lockedUntil = 0;
  if (attempts >= 8) {
    lockedUntil = nowMs + 60_000;
  } else if (attempts >= MAX_FREE_ATTEMPTS) {
    lockedUntil = nowMs + 30_000;
  }
  const updated: StoredPinConfig = {
    ...config,
    failedAttempts: attempts,
    lockedUntil,
  };
  persistPinConfig(updated);
  return updated;
}

export function resetPinAttempts(config: StoredPinConfig): StoredPinConfig {
  const updated: StoredPinConfig = {
    ...config,
    failedAttempts: 0,
    lockedUntil: 0,
  };
  persistPinConfig(updated);
  return updated;
}

export async function verifyPinLock(pin: string, config: StoredPinConfig): Promise<boolean> {
  if (!isValidPinFormat(pin)) return false;
  if (getPinLockoutRemainingSeconds(config) > 0) return false;

  const isLegacy = config.algo !== 'pbkdf2';
  const candidate = isLegacy
    ? await hashLegacySha256(pin, config.saltHex)
    : await hashPinWithSalt(pin, config.saltHex);

  const matched = constantTimeEqual(candidate, config.hashHex);
  if (matched && isLegacy) {
    // Transparently upgrade legacy SHA-256 hash to PBKDF2 on successful unlock
    const newSalt = generateSaltHex();
    const newHash = await hashPinWithSalt(pin, newSalt);
    persistPinConfig({
      ...config,
      saltHex: newSalt,
      hashHex: newHash,
      algo: 'pbkdf2',
      failedAttempts: 0,
      lockedUntil: 0,
    });
  } else if (matched && ((config.failedAttempts ?? 0) > 0 || (config.lockedUntil ?? 0) > 0)) {
    resetPinAttempts(config);
  }
  return matched;
}

export function clearPinLock(): void {
  try {
    localStorage.removeItem(PIN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

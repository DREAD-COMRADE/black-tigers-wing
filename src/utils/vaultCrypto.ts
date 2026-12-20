export const VAULT_FORMAT = 'btw-aes256gcm-v1';
export const VAULT_KDF = 'PBKDF2-SHA256';
export const VAULT_ITERATIONS = 600_000;

export interface EncryptedVaultEnvelope {
  format: typeof VAULT_FORMAT;
  kdf: typeof VAULT_KDF;
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API (AES-256-GCM) is unavailable in this environment.');
  }
  return subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function deriveAesKey(
  password: string,
  salt: Uint8Array,
  iterations: number,
  usage: KeyUsage[],
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const enc = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    usage,
  );
}

export async function encryptVaultPayload(
  payload: unknown,
  password: string,
  iterations = VAULT_ITERATIONS,
): Promise<EncryptedVaultEnvelope> {
  if (!password || password.trim().length < 6) {
    throw new Error('Vault password must be at least 6 characters.');
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt, iterations, ['encrypt']);
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuffer = await getSubtle().encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    encoded,
  );
  return {
    format: VAULT_FORMAT,
    kdf: VAULT_KDF,
    iterations,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
}

export async function decryptVaultPayload<T>(
  envelope: EncryptedVaultEnvelope,
  password: string,
): Promise<T> {
  if (
    !envelope ||
    envelope.format !== VAULT_FORMAT ||
    envelope.kdf !== VAULT_KDF ||
    !envelope.salt ||
    !envelope.iv ||
    !envelope.ciphertext ||
    typeof envelope.iterations !== 'number' ||
    envelope.iterations < 10_000
  ) {
    throw new Error('Invalid or unsupported encrypted studio vault envelope.');
  }
  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  const key = await deriveAesKey(password, salt, envelope.iterations, ['decrypt']);

  let plainBuffer: ArrayBuffer;
  try {
    plainBuffer = await getSubtle().decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext),
    );
  } catch {
    throw new Error('Incorrect admin password or corrupted vault data.');
  }

  try {
    const json = new TextDecoder().decode(plainBuffer);
    return JSON.parse(json) as T;
  } catch {
    throw new Error('Vault payload failed integrity parsing.');
  }
}

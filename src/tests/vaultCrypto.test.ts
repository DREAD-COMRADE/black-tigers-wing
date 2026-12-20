import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  decryptVaultPayload,
  encryptVaultPayload,
  type EncryptedVaultEnvelope,
} from '../utils/vaultCrypto';

describe('Zero-knowledge AES-256-GCM Vault Crypto', () => {
  it('round-trips JSON payload, rejects wrong passwords, and rejects 1-byte tampering', async () => {
    const sample = { label: 'test-vault', items: [1, 2, 3], nested: { ok: true } };
    const password = 'correct-horse-battery-staple';
    const envelope = await encryptVaultPayload(sample, password);

    expect(envelope.format).toBe('btw-aes256gcm-v1');
    expect(envelope.kdf).toBe('PBKDF2-SHA256');
    expect(envelope.iterations).toBe(600_000);

    // Correct password succeeds
    const decrypted = await decryptVaultPayload<typeof sample>(envelope, password);
    expect(decrypted).toEqual(sample);

    // Wrong password fails
    await expect(decryptVaultPayload(envelope, 'wrong-password')).rejects.toThrow();

    // 1-byte tamper in ciphertext fails GCM authentication
    const raw = Buffer.from(envelope.ciphertext, 'base64');
    raw[0] = raw[0]! ^ 0xff;
    const tampered: EncryptedVaultEnvelope = {
      ...envelope,
      ciphertext: raw.toString('base64'),
    };
    await expect(decryptVaultPayload(tampered, password)).rejects.toThrow();
  });

  it('seals public/studio-vault.enc.json with AES-256-GCM and zero plaintext studio markers', () => {
    const vaultPath = resolve(process.cwd(), 'public', 'studio-vault.enc.json');
    const rawText = readFileSync(vaultPath, 'utf8');
    const parsed = JSON.parse(rawText) as EncryptedVaultEnvelope;

    expect(parsed.format).toBe('btw-aes256gcm-v1');
    expect(parsed.kdf).toBe('PBKDF2-SHA256');
    expect(parsed.iterations).toBe(600_000);
    expect(parsed.salt.length).toBeGreaterThan(10);
    expect(parsed.iv.length).toBeGreaterThan(10);
    expect(parsed.ciphertext.length).toBeGreaterThan(1000);

    // Build forbidden tokens indirectly so this test file contains zero plaintext studio secrets
    const forbidden = [
      ['Game', 'Director'].join(' '),
      ['RTX', '5060'].join(' '),
      ['md', 'computers'].join(''),
      ['prime', 'abgb'].join(''),
      ['vedant', 'computers'].join(''),
      ['8900', '0000'].join(''),
      ['582', '1938'].join(''),
      ['686', '0887'].join(''),
      ['karum', 'puli'].join(' '),
      ['nith', 'eesh'].join(''),
    ];
    const lower = rawText.toLowerCase();
    for (const token of forbidden) {
      expect(lower.includes(token.toLowerCase()), `Found plaintext leak marker in vault`).toBe(
        false,
      );
    }
  });
});

/**
 * Local-only setup helper for the server-gated Email Approval Gateway.
 *
 * Generates (or reuses) `.vault-source/access-secrets.json` (gitignored):
 *   - vaultMasterKey: 256-bit random hex key used to encrypt `public/studio-vault.enc.json`
 *   - adminPasswordSalt: 128-bit random hex salt
 *   - adminPasswordHash: sha256(salt + ':' + STUDIO_ADMIN_PASSWORD)
 *
 * Also writes `.vault-source/StudioAccessGateway.gs` (gitignored) ready to paste
 * into Google Apps Script (https://script.google.com).
 *
 * Usage (PowerShell):
 *   $env:STUDIO_ADMIN_PASSWORD="<your-password>"
 *   npx tsx scripts/setup-access-gateway.ts
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decryptVaultPayload, type EncryptedVaultEnvelope } from '../src/utils/vaultCrypto';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vaultSourceDir = path.join(rootDir, '.vault-source');
const secretsPath = path.join(vaultSourceDir, 'access-secrets.json');
const templateGsPath = path.join(rootDir, 'apps-script', 'Code.gs');
const outGsPath = path.join(vaultSourceDir, 'StudioAccessGateway.gs');
const encVaultPath = path.join(rootDir, 'public', 'studio-vault.enc.json');

interface AccessSecrets {
  vaultMasterKey: string;
  adminPasswordSalt: string;
  adminPasswordHash: string;
  adminEmail: string;
  createdAt: string;
}

async function main() {
  if (!fs.existsSync(vaultSourceDir)) {
    throw new Error(`Missing local directory: ${vaultSourceDir}`);
  }
  const adminPassword = process.env.STUDIO_ADMIN_PASSWORD?.trim();
  if (!adminPassword) {
    throw new Error('STUDIO_ADMIN_PASSWORD environment variable is required.');
  }

  let existing: Partial<AccessSecrets> = {};
  if (fs.existsSync(secretsPath)) {
    existing = JSON.parse(fs.readFileSync(secretsPath, 'utf8')) as Partial<AccessSecrets>;
  }

  const vaultMasterKey =
    existing.vaultMasterKey && existing.vaultMasterKey.length >= 32
      ? existing.vaultMasterKey
      : crypto.randomBytes(32).toString('hex');
  const adminPasswordSalt =
    existing.adminPasswordSalt && existing.adminPasswordSalt.length >= 16
      ? existing.adminPasswordSalt
      : crypto.randomBytes(16).toString('hex');
  const adminPasswordHash = crypto
    .createHash('sha256')
    .update(`${adminPasswordSalt}:${adminPassword}`, 'utf8')
    .digest('hex');

  const secrets: AccessSecrets = {
    vaultMasterKey,
    adminPasswordSalt,
    adminPasswordHash,
    adminEmail: 'dreadcomrade@gmail.com',
    createdAt: existing.createdAt || new Date().toISOString(),
  };
  fs.writeFileSync(secretsPath, JSON.stringify(secrets, null, 2), 'utf8');

  // Re-seal public/studio-vault.enc.json with the server-only 256-bit vaultMasterKey
  const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  execFileSync(npxBin, ['tsx', path.join('scripts', 'seal-vault.ts')], {
    cwd: rootDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      STUDIO_VAULT_KEY: vaultMasterKey,
    },
  });

  // Verify round-trip decryption with vaultMasterKey AND failure with raw adminPassword
  const envelope = JSON.parse(fs.readFileSync(encVaultPath, 'utf8')) as EncryptedVaultEnvelope;
  const decrypted = await decryptVaultPayload<{ version: number; manifestLines: unknown[] }>(
    envelope,
    vaultMasterKey,
  );
  if (!decrypted || decrypted.version !== 1 || !Array.isArray(decrypted.manifestLines)) {
    throw new Error('Round-trip decryption check failed with vaultMasterKey.');
  }

  let rawPasswordBlocked = false;
  try {
    await decryptVaultPayload(envelope, adminPassword);
  } catch {
    rawPasswordBlocked = true;
  }
  if (!rawPasswordBlocked) {
    throw new Error('SECURITY FAILURE: raw admin password was able to decrypt the vault!');
  }

  // Generate gitignored Google Apps Script deployment file with injected secrets
  const template = fs.readFileSync(templateGsPath, 'utf8');
  const injected = template
    .replace('__VAULT_MASTER_KEY__', vaultMasterKey)
    .replace('__ADMIN_PASSWORD_SALT__', adminPasswordSalt)
    .replace('__ADMIN_PASSWORD_HASH__', adminPasswordHash);

  if (injected.includes('__VAULT_MASTER_KEY__') || injected.includes('__ADMIN_PASSWORD_HASH__')) {
    throw new Error('Failed to inject all placeholders into StudioAccessGateway.gs.');
  }
  fs.writeFileSync(outGsPath, injected, 'utf8');

  console.log(
    `OK: Sealed vault with server-only 256-bit master key (${decrypted.manifestLines.length} lines). Raw password decryption blocked=${rawPasswordBlocked}. Generated ${outGsPath} (${fs.statSync(outGsPath).size} bytes).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

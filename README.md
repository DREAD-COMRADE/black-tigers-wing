# Black Tigers Wing (கரும்புலிகள் பிரிவு)

Independent 3D game studio based in Chennai, India.

- **Website:** https://dread-comrade.github.io/black-tigers-wing/
- **Android App (APK):** https://github.com/DREAD-COMRADE/black-tigers-wing/releases/download/android-latest/black-tigers-wing.apk

## Security Model

- The **Public** tab displays high-level studio information only.
- All internal financial, team, hardware, payroll, analytics, and planning data is encrypted at rest in `public/studio-vault.enc.json` using **PBKDF2-SHA256 (600,000 iterations) + AES-256-GCM**.
- No admin password, password hash, or plaintext studio dataset is stored in this repository or in the compiled web/Android bundle.
- Decryption happens strictly in memory upon entering the admin password and is wiped immediately when locked or when the tab closes.

## Development

```powershell
npm run dev
npm run typecheck
npm run test:run
npm run build
```

All automated tests run against synthetic fixture data (`src/tests/fixtureVault.ts`). To seal an updated local encrypted vault from a private `.vault-source/` folder:

```powershell
$env:STUDIO_VAULT_PASSWORD="<admin-password>"
npx tsx scripts/seal-vault.ts
Remove-Item Env:STUDIO_VAULT_PASSWORD
```

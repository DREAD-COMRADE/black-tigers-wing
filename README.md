# Black Tigers Wing (கரும்புலிகள் பிரிவு) — Studio Control Portal

Password-protected studio operations, finance, payroll, hardware cart, retention, and 5-year budget control portal.

- **Website (Click to Launch):** https://dread-comrade.github.io/black-tigers-wing/
- **Android App (Direct APK Download):** https://github.com/DREAD-COMRADE/black-tigers-wing/releases/download/android-latest/black-tigers-wing.apk
- **Android / iOS Instant Install (PWA):** Open the Website link in Chrome on Android and tap **Install app / Add to Home Screen** (runs standalone & offline with local IndexedDB storage).

## Run Locally

```powershell
npm run dev
```

## Checks

```powershell
npm run typecheck
npm run test:run
npm run build
```

## 5-Year Budget & 60-Month Runway Model (`Insights > Simulator`)

Open **Insights → Simulator → 5-Year Cash-Flow & XLSX Model** to access the Chennai 13-person 5-year cash-flow, GST-ITC, WDV depreciation, and 9-sheet XLSX export engine.

### Locked vs. Estimated Data

- **`LOCKED` (Sections 4–6):** All 52 Day-1 hardware manifest line items (`₹58,21,938` ex-GST / `₹68,60,887` inc-GST), all 13 Year-1 roles (`₹6,65,000/mo` gross, `₹87,76,464` annual CTC, `₹95,91,909` Year-1 people cost), and the Increment Policy notes. Locked records cannot be overwritten accidentally and preserve any source discrepancies under **Section 12 Known Issues** (`VERIFY_QUOTE`, `VERIFY_MODEL`, `CA CHECK`).
- **`ESTIMATE` / `PLACEHOLDER` / `TBD` (Sections 7 & 13):** Opening cash, funding tranches, revenue lines, office rent/deposit, monthly DCC/collaboration/legal/contingency running costs, prudent Y2–Y5 hardware reserve (`4%`), and tax/PF/bonus toggles (`PF_CAP`, statutory bonus ceiling, ITC eligible share, corporate tax rate).

### How to Edit Assumptions & Export XLSX

1. Use the top **Scenario Bar** in **Insights → Simulator** to toggle increment baselines (`+9/8/7/7%` vs flat `+15%`), hardware Y2–Y5 (`Manifest ₹0` vs `Prudent 4%`), statutory bonus basis (`actual basic` vs `₹7,000` ceiling), `PF_CAP`, and the Director step-up.
2. Open **Assumptions, Issues (12) & Questions (6)** to fill in opening cash, add funding tranches/revenue lines, edit monthly rent/software estimates, or review the 12 source data issues and 6 CA/human confirmation items. Edits persist in browser `localStorage` and recalculate all 60 months immediately.
3. Click **Export 9-Sheet XLSX** to download the full workbook (`Assumptions`, `Hardware`, `Payroll`, `Monthly`, `Annual`, `GST-ITC`, `Depreciation`, `Checks`, `Issues & Policy`).

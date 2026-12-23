import { useState } from 'react';
import { AccessSettingsPanel } from '../components/AccessSettingsPanel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import { ReadOnlyField } from '../components/ReadOnlyField';
import { useTheme } from '../components/ThemeContext';
import { DEFAULT_STUDIO_NAME } from '../db/seedData';
import { studioDb } from '../db/studioDb';
import type { ChangeLog, StudioBackupPayload, StudioSettings } from '../types/models';
import { downloadTextFile, hashPasscode } from '../utils/csv';
import { notify } from '../utils/feedback';
import {
  CODE_SEGMENT_PATTERN,
  type EmployeeDirectory,
  createDefaultEmployeeDirectory,
} from '../utils/employeeId';
import { formatDateDDMMMYYYY, formatINR, inrToPaise, paiseToInr } from '../utils/format';
import { useBeforeUnloadWarning } from '../utils/useUnsavedChanges';
import { encryptVaultPayload } from '../utils/vaultCrypto';
import { getRootUnlockedVault } from '../vault/runtimeVault';

interface SettingsScreenProps {
  settings: StudioSettings;
  changeLogs: ChangeLog[];
  onRefresh: () => void;
  onLockNow: () => void;
}

export function SettingsScreen({
  settings,
  changeLogs,
  onRefresh,
  onLockNow,
}: SettingsScreenProps) {
  const t = useTheme();
  const [tab, setTab] = useState<'general' | 'rates' | 'directory' | 'passcode' | 'access' | 'backup'>('general');
  const [editingGeneral, setEditingGeneral] = useState(false);
  const [editingRates, setEditingRates] = useState(false);
  const [editingDirectory, setEditingDirectory] = useState(false);
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);

  // General & Budgets
  const [studioName, setStudioName] = useState(settings.studioName);
  const [payDay, setPayDay] = useState(String(settings.payDay));
  const [newCategory, setNewCategory] = useState('');
  const [budgets, setBudgets] = useState<Record<string, string>>(
    Object.fromEntries(
      settings.categories.map((c) => [
        c,
        String(paiseToInr(settings.categoryBudgets[c] ?? 0)),
      ]),
    ),
  );

  // Rates
  const [effectiveFrom, setEffectiveFrom] = useState(settings.rates.effectiveFrom);
  const [basicPct, setBasicPct] = useState(String(settings.rates.defaultBasicPercent));
  const [pfCapInr, setPfCapInr] = useState(String(paiseToInr(settings.rates.pfWageCap)));
  const [empPfPct, setEmpPfPct] = useState(String(settings.rates.employeePfRate * 100));
  const [erPfPct, setErPfPct] = useState(String(settings.rates.employerPfRate * 100));
  const [tdsLimitInr, setTdsLimitInr] = useState(
    String(paiseToInr(settings.rates.tdsExemptAnnualLimit)),
  );

  // Studio Directory
  const currentDirectory = settings.employeeDirectory ?? createDefaultEmployeeDirectory();
  const [dirDraft, setDirDraft] = useState<EmployeeDirectory>(() =>
    structuredClone(currentDirectory),
  );
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptCode, setNewDeptCode] = useState('');
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleCode, setNewRoleCode] = useState('');

  // Passcode & Vault Re-encryption
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [vaultPwd, setVaultPwd] = useState('');
  const [confirmVaultPwd, setConfirmVaultPwd] = useState('');
  const [reencryptingVault, setReencryptingVault] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Reset confirmation
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetPhrase, setResetPhrase] = useState('');

  // Restore confirmation
  const [pendingRestore, setPendingRestore] = useState<StudioBackupPayload | null>(null);

  const isGeneralDirty = Boolean(
    editingGeneral &&
      (studioName.trim() !== settings.studioName ||
        Number(payDay || 0) !== settings.payDay ||
        settings.categories.some(
          (cat) => inrToPaise(Number(budgets[cat] || 0)) !== (settings.categoryBudgets[cat] ?? 0),
        )),
  );

  const isRatesDirty = Boolean(
    editingRates &&
      (effectiveFrom !== settings.rates.effectiveFrom ||
        Number(basicPct || 50) !== settings.rates.defaultBasicPercent ||
        inrToPaise(Number(pfCapInr || 25000)) !== settings.rates.pfWageCap ||
        Number(empPfPct || 12) !== settings.rates.employeePfRate * 100 ||
        Number(erPfPct || 13) !== settings.rates.employerPfRate * 100 ||
        inrToPaise(Number(tdsLimitInr || 1275000)) !== settings.rates.tdsExemptAnnualLimit),
  );

  const isDirectoryDirty = Boolean(
    editingDirectory &&
      JSON.stringify(dirDraft) !== JSON.stringify(currentDirectory),
  );

  useBeforeUnloadWarning(isGeneralDirty || isRatesDirty || isDirectoryDirty);

  function resetDraftFields() {
    setStudioName(settings.studioName);
    setPayDay(String(settings.payDay));
    setBudgets(
      Object.fromEntries(
        settings.categories.map((c) => [
          c,
          String(paiseToInr(settings.categoryBudgets[c] ?? 0)),
        ]),
      ),
    );
    setEffectiveFrom(settings.rates.effectiveFrom);
    setBasicPct(String(settings.rates.defaultBasicPercent));
    setPfCapInr(String(paiseToInr(settings.rates.pfWageCap)));
    setEmpPfPct(String(settings.rates.employeePfRate * 100));
    setErPfPct(String(settings.rates.employerPfRate * 100));
    setTdsLimitInr(String(paiseToInr(settings.rates.tdsExemptAnnualLimit)));
    setDirDraft(structuredClone(currentDirectory));
  }

  function guardUnsaved(action: () => void) {
    if (isGeneralDirty || isRatesDirty || isDirectoryDirty) {
      setPendingDiscard(() => action);
    } else {
      action();
    }
  }

  async function handleSaveDirectory(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    for (const [dept, code] of Object.entries(dirDraft.departments)) {
      if (!CODE_SEGMENT_PATTERN.test(code)) {
        setErrorMsg(`Department "${dept}" code must be 3 uppercase letters (A–Z).`);
        return;
      }
    }
    for (const [role, code] of Object.entries(dirDraft.roles)) {
      if (!CODE_SEGMENT_PATTERN.test(code)) {
        setErrorMsg(`Role "${role}" code must be 3 uppercase letters (A–Z).`);
        return;
      }
    }
    await studioDb.updateSettings({ employeeDirectory: dirDraft });
    setEditingDirectory(false);
    setStatusMsg('Official studio directory codes saved.');
    notify.success('Directory codes saved');
    onRefresh();
  }

  async function handleSaveGeneral(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg('');
    const parsedBudgets: Record<string, number> = {};
    for (const cat of settings.categories) {
      parsedBudgets[cat] = inrToPaise(Number(budgets[cat] || 0));
    }
    await studioDb.updateSettings({
      studioName: studioName.trim() || DEFAULT_STUDIO_NAME,
      payDay: Number(payDay || 0),
      categoryBudgets: parsedBudgets,
    });
    setEditingGeneral(false);
    setStatusMsg('Studio settings and category budgets saved.');
    notify.success('Studio settings saved');
    onRefresh();
  }

  async function handleAddCategory() {
    const trimmed = newCategory.trim();
    if (!trimmed || settings.categories.includes(trimmed)) return;
    await studioDb.updateSettings({
      categories: [...settings.categories, trimmed],
    });
    setNewCategory('');
    notify.success('Category added', trimmed);
    onRefresh();
  }

  async function handleSaveRates(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg('');
    const nextRates = {
      ...settings.rates,
      effectiveFrom,
      defaultBasicPercent: Number(basicPct || 50),
      pfWageCap: inrToPaise(Number(pfCapInr || 25000)),
      employeePfRate: Number(empPfPct || 12) / 100,
      employerPfRate: Number(erPfPct || 13) / 100,
      tdsExemptAnnualLimit: inrToPaise(Number(tdsLimitInr || 1275000)),
    };
    await studioDb.updateSettings({
      rates: nextRates,
      rateHistory: [...settings.rateHistory, nextRates],
    });
    setEditingRates(false);
    setStatusMsg('Statutory rates updated and appended to rate history.');
    notify.success('Statutory rates updated');
    onRefresh();
  }

  async function handleSetPasscode(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    if (newPin.trim().length < 4) {
      setErrorMsg('Passcode must be at least 4 characters.');
      return;
    }
    if (newPin !== confirmPin) {
      setErrorMsg('Passcodes do not match.');
      return;
    }
    const hash = await hashPasscode(newPin.trim());
    await studioDb.updateSettings({ passcodeHash: hash });
    setNewPin('');
    setConfirmPin('');
    setStatusMsg('Director screen lock passcode updated.');
    notify.success('Screen lock passcode updated');
    onRefresh();
  }

  async function handleClearPasscode() {
    await studioDb.updateSettings({ passcodeHash: null });
    setStatusMsg('Screen lock passcode removed.');
    notify.info('Screen lock passcode removed');
    onRefresh();
  }

  async function handleDownloadReencryptedVault(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    const activeVault = getRootUnlockedVault();
    if (!activeVault) {
      setErrorMsg('No unlocked vault is loaded in memory.');
      return;
    }
    const nextPassword = vaultPwd.trim();
    if (nextPassword.length < 12) {
      setErrorMsg('New vault password must be at least 12 characters.');
      return;
    }
    if (nextPassword !== confirmVaultPwd.trim()) {
      setErrorMsg('Vault passwords do not match.');
      return;
    }
    setReencryptingVault(true);
    try {
      const envelope = await encryptVaultPayload(activeVault, nextPassword);
      downloadTextFile(
        'studio-vault.enc.json',
        JSON.stringify(envelope, null, 2),
        'application/json',
      );
      setVaultPwd('');
      setConfirmVaultPwd('');
      setStatusMsg(
        'Encrypted vault downloaded as studio-vault.enc.json. Replace public/studio-vault.enc.json in your repo and push to activate the new password.',
      );
      notify.success('Encrypted vault generated', 'Replace public/studio-vault.enc.json in your repo');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to encrypt vault.');
    } finally {
      setReencryptingVault(false);
    }
  }

  async function handleExportBackup() {
    const payload = await studioDb.exportBackup();
    const dateSlug = payload.exportedAt.slice(0, 10);
    const filename = `dread-comrade-backup-${dateSlug}.json`;
    downloadTextFile(
      filename,
      JSON.stringify(payload, null, 2),
      'application/json',
    );
    setStatusMsg('Full studio backup downloaded (all records + attachments).');
    notify.success('Full backup exported', filename);
    onRefresh();
  }

  async function handleRestoreFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    setErrorMsg('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as StudioBackupPayload;
      if (parsed.version !== 1 || !Array.isArray(parsed.people)) {
        throw new Error('Selected file is not a valid Studio Control System backup.');
      }
      setPendingRestore(parsed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to parse backup file.');
    }
  }

  async function confirmRestore() {
    if (!pendingRestore) return;
    await studioDb.restoreBackup(pendingRestore, true);
    setPendingRestore(null);
    setStatusMsg('Backup restored successfully.');
    onRefresh();
  }

  async function confirmResetBaseline() {
    if (resetPhrase.trim().toUpperCase() !== 'RESET') {
      setErrorMsg('Type RESET to confirm baseline reset.');
      return;
    }
    await studioDb.resetToBaseline(true);
    setShowResetModal(false);
    setResetPhrase('');
    setStatusMsg('Studio data reset to starting baseline.');
    onRefresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['general', 'Categories, Pay Day & Budgets'],
            ['rates', 'Tax & Statutory Rates'],
            ['directory', 'Studio Directory (IDs)'],
            ['passcode', 'Security & Vault'],
            ['access', 'Access Settings'],
            ['backup', 'Backup, Restore & Audit'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() =>
              guardUnsaved(() => {
                setEditingGeneral(false);
                setEditingRates(false);
                setEditingDirectory(false);
                resetDraftFields();
                setTab(k);
                setStatusMsg('');
                setErrorMsg('');
              })
            }
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              tab === k ? t.tabActive : t.tabInactive
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {statusMsg && (
        <div className={`p-3 border rounded ${t.surfaceMuted} text-xs font-medium`}>
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className={`p-3 border rounded ${t.surface} text-xs font-medium underline`}>
          {errorMsg}
        </div>
      )}

      {tab === 'general' && !editingGeneral && (
        <div className={`border rounded p-4 ${t.surface} space-y-4 text-sm`}>
          <div className="flex items-center justify-between">
            <p className={`text-xs ${t.muted}`}>Read-only view. Click Edit to modify studio name, pay day, or category budgets.</p>
            <button
              type="button"
              onClick={() => {
                resetDraftFields();
                setEditingGeneral(true);
              }}
              className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Edit
            </button>
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
            <ReadOnlyField label="Studio Name" value={settings.studioName} />
            <ReadOnlyField
              label="Pay Day"
              value={settings.payDay === 0 ? 'Last working day' : `Day ${settings.payDay}`}
            />
          </dl>
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider mb-2">
              Expense Categories & Monthly Budgets
            </h4>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
              {settings.categories.map((cat) => (
                <ReadOnlyField
                  key={cat}
                  label={cat}
                  value={
                    settings.categoryBudgets[cat]
                      ? formatINR(settings.categoryBudgets[cat]!)
                      : 'No limit'
                  }
                  mono
                />
              ))}
            </dl>
          </div>
        </div>
      )}

      {tab === 'general' && editingGeneral && (
        <form onSubmit={handleSaveGeneral} className={`border rounded p-4 ${t.surface} space-y-4 text-sm`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Studio Name</label>
              <input
                type="text"
                value={studioName}
                onChange={(e) => setStudioName(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Pay Day (0 = Last working day, or 1–28)
              </label>
              <input
                type="number"
                min={0}
                max={28}
                value={payDay}
                onChange={(e) => setPayDay(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              />
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider">
              Expense Categories & Monthly Budgets (₹)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {settings.categories.map((cat) => (
                <div key={cat} className="flex items-center justify-between gap-2 text-xs">
                  <span>{cat}</span>
                  <input
                    type="number"
                    value={budgets[cat] ?? '0'}
                    onChange={(e) =>
                      setBudgets((prev) => ({ ...prev, [cat]: e.target.value }))
                    }
                    className={`w-32 px-2 py-1 rounded text-right font-mono ${t.input}`}
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-2">
              <input
                type="text"
                placeholder="New category name"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className={`px-2.5 py-1.5 text-xs rounded ${t.input}`}
              />
              <button
                type="button"
                onClick={handleAddCategory}
                className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
              >
                Add Category
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() =>
                guardUnsaved(() => {
                  resetDraftFields();
                  setEditingGeneral(false);
                })
              }
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Save
            </button>
          </div>
        </form>
      )}

      {tab === 'rates' && (
        <div className="space-y-4">
          {!editingRates ? (
            <div className={`border rounded p-4 ${t.surface} space-y-4 text-sm`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className={`text-xs ${t.muted}`}>
                  Note: A Chartered Accountant (CA) must confirm statutory rates before real payroll.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    resetDraftFields();
                    setEditingRates(true);
                  }}
                  className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
                >
                  Edit
                </button>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-1">
                <ReadOnlyField
                  label="Effective From"
                  value={formatDateDDMMMYYYY(settings.rates.effectiveFrom)}
                />
                <ReadOnlyField
                  label="Default Basic %"
                  value={`${settings.rates.defaultBasicPercent}%`}
                  mono
                />
                <ReadOnlyField
                  label="PF Wage Cap"
                  value={formatINR(settings.rates.pfWageCap)}
                  mono
                />
                <ReadOnlyField
                  label="Employee PF"
                  value={`${(settings.rates.employeePfRate * 100).toFixed(1)}%`}
                  mono
                />
                <ReadOnlyField
                  label="Employer PF + Charges"
                  value={`${(settings.rates.employerPfRate * 100).toFixed(1)}%`}
                  mono
                />
                <ReadOnlyField
                  label="TDS Exempt Annual Limit"
                  value={formatINR(settings.rates.tdsExemptAnnualLimit)}
                  mono
                />
              </dl>
            </div>
          ) : (
          <form onSubmit={handleSaveRates} className={`border rounded p-4 ${t.surface} space-y-3 text-sm`}>
            <p className={`text-xs ${t.muted}`}>
              Note: A Chartered Accountant (CA) must confirm statutory rates before real payroll.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Effective From</label>
                <input
                  type="date"
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Default Basic %</label>
                <input
                  type="number"
                  value={basicPct}
                  onChange={(e) => setBasicPct(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">PF Wage Cap (₹)</label>
                <input
                  type="number"
                  value={pfCapInr}
                  onChange={(e) => setPfCapInr(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Employee PF (%)</label>
                <input
                  type="number"
                  step="0.5"
                  value={empPfPct}
                  onChange={(e) => setEmpPfPct(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Employer PF + Charges (%)</label>
                <input
                  type="number"
                  step="0.5"
                  value={erPfPct}
                  onChange={(e) => setErPfPct(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">TDS Exempt Annual Limit (₹)</label>
                <input
                  type="number"
                  value={tdsLimitInr}
                  onChange={(e) => setTdsLimitInr(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded ${t.input}`}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() =>
                  guardUnsaved(() => {
                    resetDraftFields();
                    setEditingRates(false);
                  })
                }
                className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
              >
                Save
              </button>
            </div>
          </form>
          )}

          <div className={`border rounded p-4 ${t.surface} text-xs`}>
            <h4 className="font-semibold mb-2">Rate History</h4>
            <table className="w-full">
              <thead>
                <tr className={`border-b ${t.border} ${t.muted} text-left`}>
                  <th className="py-1.5">Effective</th>
                  <th className="py-1.5 text-right">Basic %</th>
                  <th className="py-1.5 text-right">PF Cap</th>
                  <th className="py-1.5 text-right">Emp / Er PF</th>
                </tr>
              </thead>
              <tbody>
                {settings.rateHistory.map((rh, i) => (
                  <tr key={i} className={`border-b ${t.border} last:border-b-0`}>
                    <td className="py-1.5">{formatDateDDMMMYYYY(rh.effectiveFrom)}</td>
                    <td className="py-1.5 text-right font-mono">{rh.defaultBasicPercent}%</td>
                    <td className="py-1.5 text-right font-mono">{formatINR(rh.pfWageCap)}</td>
                    <td className="py-1.5 text-right font-mono">
                      {(rh.employeePfRate * 100).toFixed(1)}% / {(rh.employerPfRate * 100).toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'directory' && (
        <div className="space-y-4">
          <div className={`${t.card} flex flex-wrap items-center justify-between gap-2 text-xs`}>
            <div>
              <p className="font-semibold text-sm">Official Black Tiger ID Format: BT-YY-DEPT-ROLE-SEQ</p>
              <p className={t.muted}>
                Example: BT-26-ART-EVA-007. Sequence numbers are stored in the database &amp; backups and are never reused.
              </p>
            </div>
            <div className="text-right">
              <p className={t.muted}>Last Issued Sequence</p>
              <p className="text-lg font-mono font-semibold">
                {String(settings.lastEmployeeSequence ?? 0).padStart(3, '0')}
              </p>
            </div>
          </div>

          {!editingDirectory ? (
            <div className={`${t.card} space-y-4 text-sm`}>
              <div className="flex items-center justify-between">
                <p className={`text-xs ${t.muted}`}>
                  Read-only directory. Click Edit to update 3-letter codes or add new departments and roles.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    resetDraftFields();
                    setEditingDirectory(true);
                  }}
                  className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
                >
                  Edit
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider mb-2">
                    Department Codes
                  </h4>
                  <dl className="space-y-1">
                    {Object.entries(currentDirectory.departments).map(([dept, code]) => (
                      <ReadOnlyField key={dept} label={dept} value={code} mono />
                    ))}
                  </dl>
                </div>
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider mb-2">
                    Job Role Codes
                  </h4>
                  <dl className="space-y-1">
                    {Object.entries(currentDirectory.roles).map(([role, code]) => (
                      <ReadOnlyField key={role} label={role} value={code} mono />
                    ))}
                  </dl>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveDirectory} className={`${t.card} space-y-5 text-xs`}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <h4 className="font-semibold uppercase tracking-wider">Department Codes (3 letters)</h4>
                  {Object.entries(dirDraft.departments).map(([dept, code]) => (
                    <div key={dept} className="flex items-center justify-between gap-2">
                      <span>{dept}</span>
                      <input
                        type="text"
                        maxLength={3}
                        value={code}
                        onChange={(e) =>
                          setDirDraft({
                            ...dirDraft,
                            departments: {
                              ...dirDraft.departments,
                              [dept]: e.target.value.toUpperCase(),
                            },
                          })
                        }
                        className={`w-20 px-2 py-1 rounded text-center font-mono uppercase ${t.input}`}
                        required
                      />
                    </div>
                  ))}
                  <div className="flex gap-2 pt-2">
                    <input
                      type="text"
                      placeholder="New department"
                      value={newDeptName}
                      onChange={(e) => setNewDeptName(e.target.value)}
                      className={`flex-1 px-2 py-1 rounded ${t.input}`}
                    />
                    <input
                      type="text"
                      maxLength={3}
                      placeholder="ABC"
                      value={newDeptCode}
                      onChange={(e) => setNewDeptCode(e.target.value.toUpperCase())}
                      className={`w-16 px-2 py-1 rounded text-center font-mono uppercase ${t.input}`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const d = newDeptName.trim();
                        const c = newDeptCode.trim().toUpperCase();
                        if (!d || !CODE_SEGMENT_PATTERN.test(c)) {
                          setErrorMsg('Enter a department name and a 3-letter uppercase code.');
                          return;
                        }
                        setErrorMsg('');
                        setDirDraft({
                          ...dirDraft,
                          departments: { ...dirDraft.departments, [d]: c },
                        });
                        setNewDeptName('');
                        setNewDeptCode('');
                      }}
                      className={`px-2.5 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                    >
                      Add
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="font-semibold uppercase tracking-wider">Job Role Codes (3 letters)</h4>
                  {Object.entries(dirDraft.roles).map(([role, code]) => (
                    <div key={role} className="flex items-center justify-between gap-2">
                      <span>{role}</span>
                      <input
                        type="text"
                        maxLength={3}
                        value={code}
                        onChange={(e) =>
                          setDirDraft({
                            ...dirDraft,
                            roles: {
                              ...dirDraft.roles,
                              [role]: e.target.value.toUpperCase(),
                            },
                          })
                        }
                        className={`w-20 px-2 py-1 rounded text-center font-mono uppercase ${t.input}`}
                        required
                      />
                    </div>
                  ))}
                  <div className="flex gap-2 pt-2">
                    <input
                      type="text"
                      placeholder="New role"
                      value={newRoleName}
                      onChange={(e) => setNewRoleName(e.target.value)}
                      className={`flex-1 px-2 py-1 rounded ${t.input}`}
                    />
                    <input
                      type="text"
                      maxLength={3}
                      placeholder="XYZ"
                      value={newRoleCode}
                      onChange={(e) => setNewRoleCode(e.target.value.toUpperCase())}
                      className={`w-16 px-2 py-1 rounded text-center font-mono uppercase ${t.input}`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const r = newRoleName.trim();
                        const c = newRoleCode.trim().toUpperCase();
                        if (!r || !CODE_SEGMENT_PATTERN.test(c)) {
                          setErrorMsg('Enter a role name and a 3-letter uppercase code.');
                          return;
                        }
                        setErrorMsg('');
                        setDirDraft({
                          ...dirDraft,
                          roles: { ...dirDraft.roles, [r]: c },
                        });
                        setNewRoleName('');
                        setNewRoleCode('');
                      }}
                      className={`px-2.5 py-1 rounded ${t.btnSecondary} cursor-pointer`}
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() =>
                    guardUnsaved(() => {
                      resetDraftFields();
                      setEditingDirectory(false);
                    })
                  }
                  className={`px-3 py-1.5 rounded ${t.btnSecondary} cursor-pointer`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-4 py-1.5 rounded ${t.btnPrimary} cursor-pointer`}
                >
                  Save
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {tab === 'passcode' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            onSubmit={handleDownloadReencryptedVault}
            className={`border rounded-xl p-4 ${t.surface} space-y-3 text-sm`}
          >
            <div className="space-y-1">
              <h4 className="text-sm font-semibold">Generate New Encrypted Vault</h4>
              <p className={`text-xs leading-relaxed ${t.muted}`}>
                Re-encrypts the active in-memory studio vault using AES-256-GCM + PBKDF2-SHA256
                (600,000 iterations) and downloads <code>studio-vault.enc.json</code>. Replace{' '}
                <code>public/studio-vault.enc.json</code> in the repo and push to rotate the admin
                password.
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">New Vault Password (min 12 chars)</label>
              <input
                type="password"
                value={vaultPwd}
                onChange={(e) => setVaultPwd(e.target.value)}
                autoComplete="new-password"
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Confirm Vault Password</label>
              <input
                type="password"
                value={confirmVaultPwd}
                onChange={(e) => setConfirmVaultPwd(e.target.value)}
                autoComplete="new-password"
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={reencryptingVault}
                className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
              >
                {reencryptingVault ? 'Encrypting...' : 'Download studio-vault.enc.json'}
              </button>
              <button
                type="button"
                onClick={onLockNow}
                className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
              >
                Lock &amp; Wipe RAM Now
              </button>
            </div>
          </form>

          <form onSubmit={handleSetPasscode} className={`border rounded-xl p-4 ${t.surface} space-y-3 text-sm`}>
            <div className="space-y-1">
              <h4 className="text-sm font-semibold">Local Quick-Lock Passcode (Optional)</h4>
              <p className={`text-xs leading-relaxed ${t.muted}`}>
                Local browser preference only—real zero-knowledge protection is enforced by the
                AES-256-GCM vault on the left. Status:{' '}
                <strong>{settings.passcodeHash ? 'Enabled' : 'Not set'}</strong>
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">New Passcode</label>
              <input
                type="password"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Confirm Passcode</label>
              <input
                type="password"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
              >
                Set Passcode
              </button>
              {settings.passcodeHash && (
                <button
                  type="button"
                  onClick={handleClearPasscode}
                  className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
                >
                  Remove Passcode
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {tab === 'access' && <AccessSettingsPanel />}

      {tab === 'backup' && (
        <div className="space-y-4">
          <div className={`border rounded p-4 ${t.surface} space-y-3 text-xs`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold">Single-File Studio Backup & Restore</h4>
                <p className={t.muted}>
                  Last backup:{' '}
                  {settings.lastBackupAt ? formatDateDDMMMYYYY(settings.lastBackupAt) : 'Never'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className={`px-3 py-1.5 rounded ${t.btnPrimary} cursor-pointer`}
                >
                  Export Full Backup (.json)
                </button>
                <label className={`px-3 py-1.5 rounded ${t.btnSecondary} cursor-pointer`}>
                  Restore from File
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleRestoreFileSelected}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setShowResetModal(true)}
                  className={`px-3 py-1.5 rounded ${t.btnDanger} cursor-pointer`}
                >
                  Reset to Baseline
                </button>
              </div>
            </div>
          </div>

          <div className={`border rounded p-4 ${t.surface} text-xs`}>
            <h4 className="text-sm font-semibold mb-2">
              Activity History (Latest {changeLogs.length})
            </h4>
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full">
                <thead>
                  <tr className={`border-b ${t.border} ${t.muted} text-left`}>
                    <th className="py-1.5">Time</th>
                    <th className="py-1.5">Record</th>
                    <th className="py-1.5">Field</th>
                    <th className="py-1.5">Old → New</th>
                  </tr>
                </thead>
                <tbody>
                  {changeLogs.map((log) => (
                    <tr key={log.id} className={`border-b ${t.border} last:border-b-0`}>
                      <td className="py-1.5 whitespace-nowrap">
                        {formatDateDDMMMYYYY(log.time)}
                      </td>
                      <td className="py-1.5 font-mono">{log.record}</td>
                      <td className="py-1.5">{log.field}</td>
                      <td className={`py-1.5 ${t.muted} break-all`}>
                        {log.oldValue.slice(0, 60)} → {log.newValue.slice(0, 60)}
                      </td>
                    </tr>
                  ))}
                  {changeLogs.length === 0 && (
                    <tr>
                      <td colSpan={4} className={`py-4 text-center ${t.muted}`}>
                        No edits logged since baseline seed.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Restore Confirmation Modal */}
      <Modal
        open={Boolean(pendingRestore)}
        title="Confirm Full Backup Restore"
        onClose={() => setPendingRestore(null)}
      >
        <div className="space-y-3 text-sm">
          <p className="text-xs">
            This will overwrite all current studio data with the backup exported on{' '}
            <strong>{formatDateDDMMMYYYY(pendingRestore?.exportedAt)}</strong> (
            {pendingRestore?.people.length} people, {pendingRestore?.assets.length} assets,{' '}
            {pendingRestore?.expenses.length} expenses).
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingRestore(null)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmRestore}
              className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Confirm Overwrite & Restore
            </button>
          </div>
        </div>
      </Modal>

      {/* Reset Baseline Confirmation Modal */}
      <Modal
        open={showResetModal}
        title="Confirm Reset to Baseline"
        onClose={() => setShowResetModal(false)}
      >
        <div className="space-y-3 text-sm">
          <p className="text-xs">
            Resetting clears all entered income, expenses, payroll runs, and defects, restoring the
            starting 13-person baseline. Type <strong>RESET</strong> to confirm.
          </p>
          <input
            type="text"
            value={resetPhrase}
            onChange={(e) => setResetPhrase(e.target.value)}
            placeholder="Type RESET"
            className={`w-full px-3 py-1.5 rounded ${t.input}`}
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowResetModal(false)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmResetBaseline}
              className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Reset Studio Data
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDiscard)}
        title="Discard Unsaved Changes?"
        message="You have unsaved changes in Settings. Leaving now will discard them."
        confirmLabel="Discard Changes"
        cancelLabel="Keep Editing"
        onCancel={() => setPendingDiscard(null)}
        onConfirm={() => {
          const fn = pendingDiscard;
          setPendingDiscard(null);
          fn?.();
        }}
      />
    </div>
  );
}

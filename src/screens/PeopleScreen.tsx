import {
  ID_PATTERN,
  type EmployeeDirectory,
  createDefaultEmployeeDirectory,
  isEligibleForOfficialId,
  nextEmployeeId,
} from '../utils/employeeId';
import { useMemo, useState } from 'react';
import { ArtGeneralistMatrixPanel } from '../components/ArtGeneralistMatrixPanel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DataTable, type ColumnDef, type FilterDef } from '../components/DataTable';
import { Modal } from '../components/Modal';
import { ReadOnlyField } from '../components/ReadOnlyField';
import { useTheme } from '../components/ThemeContext';
import { studioDb } from '../db/studioDb';
import type {
  Advance,
  Asset,
  Payslip,
  Person,
  PersonStatus,
  SalaryChange,
} from '../types/models';
import {
  ART_SPECIALIZATION_TAGS,
  isArtGeneralistSeat,
  validateArtCandidateSelection,
} from '../utils/artSpecializations';
import { formatDateDDMMMYYYY, formatINR, inrToPaise, paiseToInr } from '../utils/format';
import { notify } from '../utils/feedback';
import { calculateAnnualGratuityProvision } from '../calculations/payroll';
import { useBeforeUnloadWarning } from '../utils/useUnsavedChanges';

interface PeopleScreenProps {
  people: Person[];
  salaryChanges: SalaryChange[];
  payslips: Payslip[];
  assets: Asset[];
  advances: Advance[];
  directory: EmployeeDirectory;
  onRefresh: () => void;
}

type ProfileTab = 'details' | 'salary' | 'payslips' | 'assets' | 'advances';

export function PeopleScreen({
  people,
  salaryChanges,
  payslips,
  assets,
  advances,
  directory,
  onRefresh,
}: PeopleScreenProps) {
  const safeDirectory = directory ?? createDefaultEmployeeDirectory();
  const t = useTheme();
  const [peopleTab, setPeopleTab] = useState<'roster' | 'art-matrix'>('roster');
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [profileTab, setProfileTab] = useState<ProfileTab>('details');
  const [showAddModal, setShowAddModal] = useState(false);
  const [pendingDiscardAction, setPendingDiscardAction] = useState<(() => void) | null>(null);
  const [confirmIssueId, setConfirmIssueId] = useState(false);
  const [showArtSpecEditor, setShowArtSpecEditor] = useState(false);

  // Add person form state
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newDept, setNewDept] = useState('Programming');
  const [newJoinDate, setNewJoinDate] = useState(new Date().toISOString().slice(0, 10));
  const [newGrossInr, setNewGrossInr] = useState('45000');
  const [newStatus, setNewStatus] = useState<PersonStatus>('active');
  const [newLegacyRole, setNewLegacyRole] = useState('');
  const [newPrimarySpecs, setNewPrimarySpecs] = useState<string[]>([]);
  const [newSupportSpecs, setNewSupportSpecs] = useState<string[]>(['UV Mapping']);
  const [newSpecNotes, setNewSpecNotes] = useState('');
  const [formError, setFormError] = useState('');

  // Advance form state
  const [advAmountInr, setAdvAmountInr] = useState('');
  const [advRecoveryInr, setAdvRecoveryInr] = useState('');
  const [advNotes, setAdvNotes] = useState('');

  const assetById = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  const lastRaiseByPerson = useMemo(() => {
    const map = new Map<string, SalaryChange>();
    for (const sc of salaryChanges) {
      if (sc.status !== 'approved') continue;
      const existing = map.get(sc.person);
      if (!existing || sc.effectiveDate > existing.effectiveDate) {
        map.set(sc.person, sc);
      }
    }
    return map;
  }, [salaryChanges]);

  const selectedPerson = useMemo(
    () => people.find((p) => p.id === selectedPersonId) ?? null,
    [people, selectedPersonId],
  );

  // Editable details state for selected person
  const [editDraft, setEditDraft] = useState<Person | null>(null);

  const isDirty = Boolean(
    editing &&
      selectedPerson &&
      editDraft &&
      JSON.stringify(editDraft) !== JSON.stringify(selectedPerson),
  );

  useBeforeUnloadWarning(isDirty);

  function guardUnsaved(action: () => void) {
    if (isDirty) {
      setPendingDiscardAction(() => action);
    } else {
      action();
    }
  }

  function openProfile(person: Person) {
    setSelectedPersonId(person.id);
    setEditDraft({ ...person });
    setProfileTab('details');
    setEditing(false);
    setShowArtSpecEditor(
      isArtGeneralistSeat(person) ||
        Boolean(person.primarySpecializations?.length) ||
        Boolean(person.supportSpecializations?.length),
    );
    setFormError('');
  }

  function toggleDraftPrimarySpec(tag: string) {
    if (!editDraft) return;
    const prevPrim = editDraft.primarySpecializations ?? [];
    const prevSup = editDraft.supportSpecializations ?? [];
    const nextPrim = prevPrim.includes(tag)
      ? prevPrim.filter((x) => x !== tag)
      : [...prevPrim, tag];
    const nextSup = prevSup.filter((x) => x !== tag);
    setEditDraft({
      ...editDraft,
      primarySpecializations: nextPrim,
      supportSpecializations: nextSup,
    });
  }

  function toggleDraftSupportSpec(tag: string) {
    if (!editDraft) return;
    const prevPrim = editDraft.primarySpecializations ?? [];
    const prevSup = editDraft.supportSpecializations ?? [];
    const nextSup = prevSup.includes(tag)
      ? prevSup.filter((x) => x !== tag)
      : [...prevSup, tag];
    const nextPrim = prevPrim.filter((x) => x !== tag);
    setEditDraft({
      ...editDraft,
      primarySpecializations: nextPrim,
      supportSpecializations: nextSup,
    });
  }

  async function handleSaveDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!editDraft) return;
    setFormError('');
    try {
      await studioDb.updatePerson(editDraft.id, {
        name: editDraft.name.trim(),
        role: editDraft.role.trim(),
        department: editDraft.department.trim(),
        joinDate: editDraft.joinDate,
        exitDate: editDraft.exitDate || null,
        status: editDraft.status,
        monthlyGross: editDraft.monthlyGross,
        basicPercent: editDraft.basicPercent,
        tdsMonthly: editDraft.tdsMonthly,
        bankRefLast4: editDraft.bankRefLast4.trim(),
        pcAsset: editDraft.pcAsset || null,
        retentionPercent: editDraft.retentionPercent ?? 5,
        healthInsuranceAnnual: editDraft.healthInsuranceAnnual ?? inrToPaise(15000),
        legacyRole: editDraft.legacyRole?.trim() || undefined,
        primarySpecializations: editDraft.primarySpecializations ?? [],
        supportSpecializations: editDraft.supportSpecializations ?? [],
        specializationNotes: editDraft.specializationNotes?.trim() || undefined,
        notes: editDraft.notes,
      });
      setEditing(false);
      notify.success('Profile updated', editDraft.name.trim());
      onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save person.');
    }
  }

  async function handleAddPerson(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    try {
      const eligibility = isEligibleForOfficialId({
        name: newName,
        status: newStatus,
        joinDate: newJoinDate,
      });

      const tempSeatCode = `SEAT-${String(people.length + 1).padStart(3, '0')}_${Date.now().toString(36).slice(-3).toUpperCase()}`;
      let initialCode = tempSeatCode;

      if (eligibility.eligible) {
        // Validate directory codes exist before creating person
        const settings = await studioDb.getSettings();
        initialCode = nextEmployeeId(
          people.map((p) => p.employeeCode),
          newDept,
          newRole,
          newJoinDate,
          { directory: settings.employeeDirectory, minSequence: settings.lastEmployeeSequence },
        );
      }

      const isArtPerson = isArtGeneralistSeat({ department: newDept, role: newRole });
      await studioDb.createPerson({
        employeeCode: initialCode,
        name: newName.trim(),
        role: newRole.trim(),
        department: newDept.trim(),
        joinDate: newJoinDate,
        exitDate: null,
        status: newStatus,
        monthlyGross: inrToPaise(Number(newGrossInr || 0)),
        basicPercent: 50,
        tdsMonthly: 0,
        bankRefLast4: '',
        pcAsset: null,
        retentionPercent: 5,
        healthInsuranceAnnual: inrToPaise(15000),
        ...(isArtPerson || newPrimarySpecs.length > 0
          ? {
              legacyRole: newLegacyRole.trim() || undefined,
              primarySpecializations: newPrimarySpecs,
              supportSpecializations: newSupportSpecs,
              specializationNotes: newSpecNotes.trim() || undefined,
            }
          : {}),
      });
      setShowAddModal(false);
      notify.success('Team member added', newName.trim());
      setNewName('');
      setNewRole('');
      setNewLegacyRole('');
      setNewPrimarySpecs([]);
      setNewSupportSpecs(['UV Mapping']);
      setNewSpecNotes('');
      onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to add person.');
    }
  }

  async function handleIssueAdvance(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPerson) return;
    setFormError('');
    try {
      const amt = inrToPaise(Number(advAmountInr));
      const rec = inrToPaise(Number(advRecoveryInr));
      if (amt <= 0 || rec <= 0) {
        throw new Error('Advance amount and monthly recovery must be positive.');
      }
      await studioDb.createAdvance({
        person: selectedPerson.id,
        amount: amt,
        date: new Date().toISOString().slice(0, 10),
        monthlyRecovery: rec,
        balance: amt,
        notes: advNotes,
      });
      setAdvAmountInr('');
      setAdvRecoveryInr('');
      setAdvNotes('');
      notify.success('Salary advance issued', selectedPerson.name);
      onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create advance.');
    }
  }

  const columns: ColumnDef<Person>[] = [
    {
      key: 'name',
      header: 'Name',
      sortValue: (r) => r.name,
      csvValue: (r) => `${r.employeeCode} - ${r.name}`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.name}</p>
          <p className={`text-xs font-mono ${t.muted}`}>{r.employeeCode}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      sortValue: (r) => r.role,
      csvValue: (r) => r.role,
      render: (r) => (
        <div>
          <p>{r.role}</p>
          <p className={`text-xs ${t.muted}`}>
            {r.department}
            {r.legacyRole ? ` · was ${r.legacyRole}` : ''}
          </p>
          {r.primarySpecializations && r.primarySpecializations.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {r.primarySpecializations.map((tag) => (
                <span key={tag} className={`px-1.5 py-0.5 text-[10px] ${t.badgeBrand}`}>
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'gross',
      header: 'Monthly Gross',
      align: 'right',
      sortValue: (r) => r.monthlyGross,
      csvValue: (r) => paiseToInr(r.monthlyGross),
      render: (r) => <span className="font-mono">{formatINR(r.monthlyGross)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (r) => r.status,
      csvValue: (r) => r.status,
      render: (r) => (
        <span
          className={`px-2 py-0.5 text-xs ${
            r.status === 'active'
              ? t.badgeSuccess
              : r.status === 'exited'
                ? t.badgeDanger
                : t.badgeWarning
          }`}
        >
          {r.status}
        </span>
      ),
    },
    {
      key: 'pc',
      header: 'PC',
      sortValue: (r) => (r.pcAsset ? assetById.get(r.pcAsset)?.tag ?? r.pcAsset : ''),
      csvValue: (r) => (r.pcAsset ? assetById.get(r.pcAsset)?.tag ?? r.pcAsset : '—'),
      render: (r) => {
        const asset = r.pcAsset ? assetById.get(r.pcAsset) : null;
        return <span className="font-mono text-xs">{asset ? asset.tag : '—'}</span>;
      },
    },
    {
      key: 'lastRaise',
      header: 'Last Raise',
      sortValue: (r) => lastRaiseByPerson.get(r.id)?.effectiveDate ?? '',
      csvValue: (r) => lastRaiseByPerson.get(r.id)?.effectiveDate ?? 'None',
      render: (r) => {
        const sc = lastRaiseByPerson.get(r.id);
        return (
          <span className={`text-xs ${t.muted}`}>
            {sc ? formatDateDDMMMYYYY(sc.effectiveDate) : 'None'}
          </span>
        );
      },
    },
  ];

  const departments = Array.from(new Set(people.map((p) => p.department)));
  const filters: FilterDef<Person>[] = [
    {
      id: 'status',
      label: 'Status',
      options: [
        { value: 'active', label: 'Active' },
        { value: 'on_leave', label: 'On Leave' },
        { value: 'exited', label: 'Exited' },
        { value: 'planned', label: 'Planned' },
      ],
      match: (r, val) => r.status === val,
    },
    {
      id: 'dept',
      label: 'Department',
      options: departments.map((d) => ({ value: d, label: d })),
      match: (r, val) => r.department === val,
    },
  ];

  const totalMonthlyGross = people
    .filter((p) => !p.archived && p.status !== 'exited')
    .reduce((s, p) => s + p.monthlyGross, 0);

  return (
    <div className="space-y-4">
      <div className={`flex flex-wrap items-center justify-between gap-2 border-b ${t.border} pb-3`}>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPeopleTab('roster')}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              peopleTab === 'roster' ? t.tabActive : t.tabInactive
            }`}
          >
            Team Roster ({people.filter((p) => !p.archived).length})
          </button>
          <button
            type="button"
            onClick={() => setPeopleTab('art-matrix')}
            className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
              peopleTab === 'art-matrix' ? t.tabActive : t.tabInactive
            }`}
          >
            3D Generalist Matrix (9-Tag)
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError('');
            setShowAddModal(true);
          }}
          className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
        >
          + Add Person
        </button>
      </div>

      {peopleTab === 'art-matrix' ? (
        <ArtGeneralistMatrixPanel people={people} onEditPerson={openProfile} />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className={`p-4 border rounded ${t.surface}`}>
              <p className={`text-xs uppercase tracking-wider ${t.muted}`}>Active Headcount</p>
              <p className="text-2xl font-semibold mt-1">
                {people.filter((p) => !p.archived && p.status === 'active').length}
              </p>
            </div>
            <div className={`p-4 border rounded ${t.surface}`}>
              <p className={`text-xs uppercase tracking-wider ${t.muted}`}>Total Monthly Gross</p>
              <p className="text-2xl font-semibold mt-1 font-mono">{formatINR(totalMonthlyGross)}</p>
            </div>
            <div className={`p-4 border rounded ${t.surface}`}>
              <p className={`text-xs uppercase tracking-wider ${t.muted}`}>
                Annual Gratuity Provision (Est.)
              </p>
              <p className="text-2xl font-semibold mt-1 font-mono">
                {formatINR(
                  people
                    .filter((p) => !p.archived && p.status !== 'exited')
                    .reduce(
                      (s, p) => s + calculateAnnualGratuityProvision(p.monthlyGross, p.basicPercent),
                      0,
                    ),
                  { showDecimals: 'never' },
                )}
              </p>
            </div>
          </div>

          <DataTable
            title="Team Roster (click a row to open profile)"
            rows={people}
            columns={columns}
            searchPlaceholder="Search name, code, role, or 9-tag specialty..."
            searchText={(r) =>
              `${r.employeeCode} ${r.name} ${r.role} ${r.department} ${r.legacyRole ?? ''} ${(r.primarySpecializations ?? []).join(' ')} ${(r.supportSpecializations ?? []).join(' ')} ${r.specializationNotes ?? ''}`
            }
            filters={filters}
            onAdd={() => {
              setFormError('');
              setShowAddModal(true);
            }}
            addLabel="+ Add Person"
            onEdit={(r) => openProfile(r)}
            onRowClick={(r) => openProfile(r)}
            onArchiveToggle={async (r) => {
              await studioDb.updatePerson(r.id, { archived: !r.archived });
              onRefresh();
            }}
            csvFilename="studio-people.csv"
          />
        </>
      )}

      {/* Profile Modal with 5 Tabs */}
      <Modal
        open={Boolean(selectedPerson && editDraft)}
        title={selectedPerson ? `${selectedPerson.name} (${selectedPerson.employeeCode})` : ''}
        subtitle={selectedPerson ? `${selectedPerson.role} · ${selectedPerson.department}` : ''}
        onClose={() =>
          guardUnsaved(() => {
            setSelectedPersonId(null);
            setEditDraft(null);
            setEditing(false);
          })
        }
        maxWidth="max-w-3xl"
      >
        {selectedPerson && editDraft && (
          <div className="space-y-4">
            <div className={`flex flex-wrap gap-1 border-b ${t.border} pb-2`}>
              {(
                [
                  ['details', 'Details'],
                  ['salary', 'Salary History'],
                  ['payslips', 'Payslips'],
                  ['assets', 'Assets'],
                  ['advances', 'Advances'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    guardUnsaved(() => {
                      setEditing(false);
                      setEditDraft({ ...selectedPerson });
                      setProfileTab(key);
                    })
                  }
                  className={`px-3 py-1.5 text-xs rounded cursor-pointer ${
                    profileTab === key ? t.tabActive : t.tabInactive
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {profileTab === 'details' && !editing && (
              <div className="space-y-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className={`text-xs ${t.muted}`}>Read-only view. Click Edit to make changes.</p>
                  <div className="flex gap-2">
                    {!ID_PATTERN.test(selectedPerson.employeeCode) && (() => {
                      const elig = isEligibleForOfficialId(selectedPerson);
                      return (
                        <button
                          type="button"
                          disabled={!elig.eligible}
                          title={elig.reason ?? 'Issue official Black Tiger employee ID'}
                          onClick={() => setConfirmIssueId(true)}
                          className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer disabled:opacity-40`}
                        >
                          Issue Official ID
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => {
                        setEditDraft({ ...selectedPerson });
                        setFormError('');
                        setEditing(true);
                      }}
                      className={`px-3 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
                    >
                      Edit
                    </button>
                  </div>
                </div>
                {!ID_PATTERN.test(selectedPerson.employeeCode) && !isEligibleForOfficialId(selectedPerson).eligible && (
                  <p className={`text-xs ${t.muted}`}>
                    {isEligibleForOfficialId(selectedPerson).reason}
                  </p>
                )}

                {formError && <p className="text-xs font-medium underline">{formError}</p>}

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
                  <ReadOnlyField label="Employee Code" value={selectedPerson.employeeCode} mono />
                  <ReadOnlyField label="Full Name" value={selectedPerson.name} />
                  <ReadOnlyField label="Role" value={selectedPerson.role} />
                  <ReadOnlyField label="Department" value={selectedPerson.department} />
                  <ReadOnlyField
                    label="Monthly Gross"
                    value={formatINR(selectedPerson.monthlyGross)}
                    mono
                  />
                  <ReadOnlyField label="Basic %" value={`${selectedPerson.basicPercent}%`} mono />
                  <ReadOnlyField
                    label="Monthly TDS"
                    value={formatINR(selectedPerson.tdsMonthly)}
                    mono
                  />
                  <ReadOnlyField
                    label="Retention Cut (12m Lock)"
                    value={`${selectedPerson.retentionPercent ?? 5}% (${formatINR(Math.round((selectedPerson.monthlyGross * (selectedPerson.retentionPercent ?? 5)) / 100))}/mo)`}
                    mono
                  />
                  <ReadOnlyField
                    label="Health Insurance / yr"
                    value={formatINR(selectedPerson.healthInsuranceAnnual ?? inrToPaise(15000))}
                    mono
                  />
                  <ReadOnlyField label="Status" value={selectedPerson.status} />
                  <ReadOnlyField
                    label="Join Date"
                    value={formatDateDDMMMYYYY(selectedPerson.joinDate)}
                  />
                  <ReadOnlyField
                    label="Exit Date"
                    value={selectedPerson.exitDate ? formatDateDDMMMYYYY(selectedPerson.exitDate) : '—'}
                  />
                  <ReadOnlyField
                    label="Bank Ref (Last 4 digits)"
                    value={selectedPerson.bankRefLast4 ? `****${selectedPerson.bankRefLast4}` : '—'}
                    mono
                  />
                  <ReadOnlyField
                    label="Assigned Workstation"
                    value={
                      selectedPerson.pcAsset
                        ? (() => {
                            const pc = assetById.get(selectedPerson.pcAsset);
                            return pc ? `${pc.tag} — ${pc.model}` : selectedPerson.pcAsset;
                          })()
                        : 'None'
                    }
                  />
                  {selectedPerson.legacyRole && (
                    <ReadOnlyField label="Legacy Title" value={selectedPerson.legacyRole} />
                  )}
                  {(isArtGeneralistSeat(selectedPerson) ||
                    (selectedPerson.primarySpecializations?.length ?? 0) > 0 ||
                    (selectedPerson.supportSpecializations?.length ?? 0) > 0) && (
                    <>
                      <ReadOnlyField
                        label="Primary Specializations"
                        value={
                          selectedPerson.primarySpecializations?.length
                            ? selectedPerson.primarySpecializations.join(', ')
                            : 'None assigned'
                        }
                      />
                      <ReadOnlyField
                        label="Support / Working Knowledge"
                        value={
                          selectedPerson.supportSpecializations?.length
                            ? selectedPerson.supportSpecializations.join(', ')
                            : 'None assigned'
                        }
                      />
                      {selectedPerson.specializationNotes && (
                        <ReadOnlyField
                          label="Specialization Focus"
                          value={selectedPerson.specializationNotes}
                          span={2}
                        />
                      )}
                    </>
                  )}
                  <ReadOnlyField label="Notes" value={selectedPerson.notes} span={2} />
                </dl>
              </div>
            )}

            {profileTab === 'details' && editing && (
              <form onSubmit={handleSaveDetails} className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className={`text-xs ${t.muted}`}>Editing profile details</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Employee Code</label>
                    <p className={`px-3 py-1.5 text-sm font-mono rounded border ${t.surfaceMuted}`}>
                      {editDraft.employeeCode}
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Full Name</label>
                    <input
                      type="text"
                      value={editDraft.name}
                      onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })}
                      className={`w-full px-3 py-1.5 rounded ${t.input}`}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Role</label>
                    <input
                      type="text"
                      value={editDraft.role}
                      onChange={(e) => setEditDraft({ ...editDraft, role: e.target.value })}
                      className={`w-full px-3 py-1.5 rounded ${t.input}`}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Department</label>
                    <input
                      type="text"
                      value={editDraft.department}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, department: e.target.value })
                      }
                      className={`w-full px-3 py-1.5 rounded ${t.input}`}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Monthly Gross (₹)</label>
                    <input
                      type="number"
                      value={paiseToInr(editDraft.monthlyGross)}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          monthlyGross: inrToPaise(Number(e.target.value || 0)),
                        })
                      }
                      className={`w-full px-3 py-1.5 rounded ${t.input}`}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Basic %</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={editDraft.basicPercent}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          basicPercent: Number(e.target.value || 50),
                        })
                      }
                      className={`w-full px-3 py-1.5 rounded ${t.input}`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Monthly TDS (₹)</label>
                    <input
                      type="number"
                      value={paiseToInr(editDraft.tdsMonthly)}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          tdsMonthly: inrToPaise(Number(e.target.value || 0)),
                        })
                      }
                      className={`w-full px-3 py-1.5 rounded ${t.input}`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      Retention Cut % (12-Month Holdback)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      step="0.5"
                      value={editDraft.retentionPercent ?? 5}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          retentionPercent: Number(e.target.value || 0),
                        })
                      }
                      className={`w-full px-3 py-1.5 rounded ${t.input}`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      Health Insurance / yr (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={paiseToInr(editDraft.healthInsuranceAnnual ?? inrToPaise(15000))}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          healthInsuranceAnnual: inrToPaise(Number(e.target.value || 0)),
                        })
                      }
                      className={`w-full px-3 py-1.5 rounded ${t.input}`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Status</label>
                    <select
                      value={editDraft.status}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          status: e.target.value as PersonStatus,
                        })
                      }
                      className={`w-full px-3 py-1.5 rounded ${t.input}`}
                    >
                      <option value="active">Active</option>
                      <option value="on_leave">On Leave</option>
                      <option value="exited">Exited</option>
                      <option value="planned">Planned</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Join Date</label>
                    <input
                      type="date"
                      value={editDraft.joinDate}
                      onChange={(e) => setEditDraft({ ...editDraft, joinDate: e.target.value })}
                      className={`w-full px-3 py-1.5 rounded ${t.input}`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Exit Date</label>
                    <input
                      type="date"
                      value={editDraft.exitDate ?? ''}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, exitDate: e.target.value || null })
                      }
                      className={`w-full px-3 py-1.5 rounded ${t.input}`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      Bank Ref (Last 4 digits only)
                    </label>
                    <input
                      type="text"
                      maxLength={4}
                      value={editDraft.bankRefLast4}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, bankRefLast4: e.target.value })
                      }
                      placeholder="1234"
                      className={`w-full px-3 py-1.5 rounded ${t.input}`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Assigned Workstation</label>
                    <select
                      value={editDraft.pcAsset ?? ''}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, pcAsset: e.target.value || null })
                      }
                      className={`w-full px-3 py-1.5 rounded ${t.input}`}
                    >
                      <option value="">None</option>
                      {assets
                        .filter((a) => a.type === 'workstation')
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.tag} — {a.model}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-medium">
                      3D Art 9-Tag Specializations
                    </label>
                    {!isArtGeneralistSeat(editDraft) && (
                      <button
                        type="button"
                        onClick={() => setShowArtSpecEditor((v) => !v)}
                        className={`text-[11px] underline ${t.muted} cursor-pointer`}
                      >
                        {showArtSpecEditor ? 'Hide Art Tags' : 'Assign 3D Art Tags'}
                      </button>
                    )}
                  </div>
                  {(showArtSpecEditor || isArtGeneralistSeat(editDraft)) && (() => {
                    const prim = editDraft.primarySpecializations ?? [];
                    const sup = editDraft.supportSpecializations ?? [];
                    const ruleEval = validateArtCandidateSelection({
                      primary: prim,
                      support: sup,
                      isSenior: editDraft.role.toLowerCase().includes('senior'),
                    });
                    return (
                      <div className={`p-3 border rounded ${t.surfaceMuted} space-y-3 text-xs`}>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium mb-1">
                              Legacy Role (Optional)
                            </label>
                            <input
                              type="text"
                              value={editDraft.legacyRole ?? ''}
                              onChange={(e) =>
                                setEditDraft({ ...editDraft, legacyRole: e.target.value })
                              }
                              placeholder="e.g. Technical Artist"
                              className={`w-full px-2.5 py-1 rounded ${t.input}`}
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium mb-1">
                              Specialization Focus / Sub-Notes
                            </label>
                            <input
                              type="text"
                              value={editDraft.specializationNotes ?? ''}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  specializationNotes: e.target.value,
                                })
                              }
                              placeholder="e.g. Weapons/Vehicles & Trim Sheets"
                              className={`w-full px-2.5 py-1 rounded ${t.input}`}
                            />
                          </div>
                        </div>

                        <div>
                          <p className={`mb-1 font-medium ${t.muted}`}>
                            Primary Specializations ({prim.length} selected):
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {ART_SPECIALIZATION_TAGS.map((tag) => (
                              <button
                                key={`edit-prim-${tag}`}
                                type="button"
                                onClick={() => toggleDraftPrimarySpec(tag)}
                                className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                                  prim.includes(tag) ? t.tabActive : t.tabInactive
                                }`}
                              >
                                {tag}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <p className={`mb-1 font-medium ${t.muted}`}>
                            Generalist Support Tags ({sup.length} selected):
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {ART_SPECIALIZATION_TAGS.map((tag) => (
                              <button
                                key={`edit-sup-${tag}`}
                                type="button"
                                onClick={() => toggleDraftSupportSpec(tag)}
                                className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                                  sup.includes(tag) ? t.tabActive : t.tabInactive
                                }`}
                              >
                                {tag}
                              </button>
                            ))}
                          </div>
                        </div>

                        <p className={t.muted}>
                          {ruleEval.validForCandidate
                            ? 'Rules 1–3 Check: Valid (Primary, 2–4 Working Knowledge, UV Baseline).'
                            : `Rules Check: ${ruleEval.warnings.join(' ')}`}
                        </p>
                      </div>
                    );
                  })()}
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={editDraft.notes}
                    onChange={(e) => setEditDraft({ ...editDraft, notes: e.target.value })}
                    className={`w-full px-3 py-1.5 rounded ${t.input}`}
                  />
                </div>
                {formError && <p className="text-xs font-medium underline">{formError}</p>}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      guardUnsaved(() => {
                        setEditDraft({ ...selectedPerson });
                        setEditing(false);
                        setFormError('');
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

            {profileTab === 'salary' && (
              <div className="space-y-3 text-sm">
                <p className={`text-xs ${t.muted}`}>
                  Salary changes are managed in Raises and Bonus; approved changes are logged below.
                </p>
                <table className="w-full text-xs">
                  <thead>
                    <tr className={`border-b ${t.border} ${t.muted} text-left`}>
                      <th className="py-2">Effective</th>
                      <th className="py-2 text-right">Old</th>
                      <th className="py-2 text-right">New</th>
                      <th className="py-2 pl-3">Reason</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {salaryChanges
                      .filter((s) => s.person === selectedPerson.id)
                      .map((s) => (
                        <tr key={s.id} className={`border-b ${t.border}`}>
                          <td className="py-2">{formatDateDDMMMYYYY(s.effectiveDate)}</td>
                          <td className="py-2 text-right font-mono">{formatINR(s.oldGross)}</td>
                          <td className="py-2 text-right font-mono">{formatINR(s.newGross)}</td>
                          <td className="py-2 pl-3">{s.reason}</td>
                          <td className="py-2">{s.status}</td>
                        </tr>
                      ))}
                    {salaryChanges.filter((s) => s.person === selectedPerson.id).length === 0 && (
                      <tr>
                        <td colSpan={5} className={`py-4 text-center ${t.muted}`}>
                          No salary changes recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {profileTab === 'payslips' && (
              <table className="w-full text-xs">
                <thead>
                  <tr className={`border-b ${t.border} ${t.muted} text-left`}>
                    <th className="py-2">Due Date</th>
                    <th className="py-2 text-right">Earned</th>
                    <th className="py-2 text-right">PF + PT + TDS</th>
                    <th className="py-2 text-right">Net</th>
                    <th className="py-2 pl-3">Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {payslips
                    .filter((ps) => ps.person === selectedPerson.id)
                    .map((ps) => (
                      <tr key={ps.id} className={`border-b ${t.border}`}>
                        <td className="py-2">{formatDateDDMMMYYYY(ps.dueDate)}</td>
                        <td className="py-2 text-right font-mono">{formatINR(ps.earnedGross)}</td>
                        <td className="py-2 text-right font-mono">
                          {formatINR(ps.employeePF + ps.professionalTax + ps.TDS)}
                        </td>
                        <td className="py-2 text-right font-mono">{formatINR(ps.net)}</td>
                        <td className="py-2 pl-3">
                          {ps.paidDate ? formatDateDDMMMYYYY(ps.paidDate) : 'Unpaid'}
                        </td>
                      </tr>
                    ))}
                  {payslips.filter((ps) => ps.person === selectedPerson.id).length === 0 && (
                    <tr>
                      <td colSpan={5} className={`py-4 text-center ${t.muted}`}>
                        No payslips generated yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {profileTab === 'assets' && (
              <table className="w-full text-xs">
                <thead>
                  <tr className={`border-b ${t.border} ${t.muted} text-left`}>
                    <th className="py-2">Tag</th>
                    <th className="py-2">Type</th>
                    <th className="py-2">Model</th>
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {assets
                    .filter((a) => a.assignedTo === selectedPerson.id)
                    .map((a) => (
                      <tr key={a.id} className={`border-b ${t.border}`}>
                        <td className="py-2 font-mono">{a.tag}</td>
                        <td className="py-2">{a.type}</td>
                        <td className="py-2">{a.model}</td>
                        <td className="py-2">{a.status}</td>
                        <td className="py-2 text-right font-mono">
                          {formatINR(a.unitPrice * a.quantity)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}

            {profileTab === 'advances' && (
              <div className="space-y-4 text-xs">
                <form
                  onSubmit={handleIssueAdvance}
                  className={`p-3 border rounded ${t.surfaceMuted} grid grid-cols-1 sm:grid-cols-4 gap-2 items-end`}
                >
                  <div>
                    <label className="block mb-1">Advance (₹)</label>
                    <input
                      type="number"
                      value={advAmountInr}
                      onChange={(e) => setAdvAmountInr(e.target.value)}
                      className={`w-full px-2 py-1.5 rounded ${t.input}`}
                      required
                    />
                  </div>
                  <div>
                    <label className="block mb-1">Monthly Recovery (₹)</label>
                    <input
                      type="number"
                      value={advRecoveryInr}
                      onChange={(e) => setAdvRecoveryInr(e.target.value)}
                      className={`w-full px-2 py-1.5 rounded ${t.input}`}
                      required
                    />
                  </div>
                  <div>
                    <label className="block mb-1">Notes</label>
                    <input
                      type="text"
                      value={advNotes}
                      onChange={(e) => setAdvNotes(e.target.value)}
                      className={`w-full px-2 py-1.5 rounded ${t.input}`}
                    />
                  </div>
                  <button
                    type="submit"
                    className={`px-3 py-1.5 rounded ${t.btnPrimary} cursor-pointer`}
                  >
                    Issue Advance
                  </button>
                </form>

                <table className="w-full">
                  <thead>
                    <tr className={`border-b ${t.border} ${t.muted} text-left`}>
                      <th className="py-2">Date</th>
                      <th className="py-2 text-right">Amount</th>
                      <th className="py-2 text-right">Monthly Recovery</th>
                      <th className="py-2 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {advances
                      .filter((a) => a.person === selectedPerson.id)
                      .map((a) => (
                        <tr key={a.id} className={`border-b ${t.border}`}>
                          <td className="py-2">{formatDateDDMMMYYYY(a.date)}</td>
                          <td className="py-2 text-right font-mono">{formatINR(a.amount)}</td>
                          <td className="py-2 text-right font-mono">
                            {formatINR(a.monthlyRecovery)}
                          </td>
                          <td className="py-2 text-right font-mono">{formatINR(a.balance)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Add Person Modal */}
      <Modal
        open={showAddModal}
        title="Add Team Member"
        onClose={() => setShowAddModal(false)}
      >
        <form onSubmit={handleAddPerson} className="space-y-3 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Employee ID</label>
              <p className={`text-xs ${t.muted}`}>
                {isEligibleForOfficialId({ name: newName || 'New', status: newStatus, joinDate: newJoinDate }).eligible
                  ? 'Official BT ID will be issued automatically on save.'
                  : 'Temporary seat code will be used until they join.'}
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Name</label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Role (Studio Directory)</label>
              <input
                type="text"
                list="studio-role-list"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                placeholder="Select or enter role"
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
              <datalist id="studio-role-list">
                {Object.keys(safeDirectory.roles).map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Department (Studio Directory)</label>
              <input
                type="text"
                list="studio-dept-list"
                value={newDept}
                onChange={(e) => setNewDept(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
              <datalist id="studio-dept-list">
                {Object.keys(safeDirectory.departments).map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Join Date</label>
              <input
                type="date"
                value={newJoinDate}
                onChange={(e) => setNewJoinDate(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Monthly Gross (₹)</label>
              <input
                type="number"
                value={newGrossInr}
                onChange={(e) => setNewGrossInr(e.target.value)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status</label>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as PersonStatus)}
                className={`w-full px-3 py-1.5 rounded ${t.input}`}
              >
                <option value="active">Active</option>
                <option value="planned">Planned</option>
                <option value="on_leave">On Leave</option>
              </select>
            </div>
          </div>

          {isArtGeneralistSeat({ department: newDept, role: newRole }) && (() => {
            const ruleEval = validateArtCandidateSelection({
              primary: newPrimarySpecs,
              support: newSupportSpecs,
              isSenior: newRole.toLowerCase().includes('senior'),
            });
            return (
              <div className={`p-3 border rounded ${t.surfaceMuted} space-y-2.5 text-xs`}>
                <p className="font-semibold">
                  3D Generalist Candidate Application Tags (Rules 1–3)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] mb-1">Legacy Role (Optional)</label>
                    <input
                      type="text"
                      value={newLegacyRole}
                      onChange={(e) => setNewLegacyRole(e.target.value)}
                      placeholder="e.g. Environment Artist"
                      className={`w-full px-2 py-1 rounded ${t.input}`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] mb-1">Specialization Focus</label>
                    <input
                      type="text"
                      value={newSpecNotes}
                      onChange={(e) => setNewSpecNotes(e.target.value)}
                      placeholder="e.g. Architecture/Kits & Level Art"
                      className={`w-full px-2 py-1 rounded ${t.input}`}
                    />
                  </div>
                </div>
                <div>
                  <p className={`mb-1 ${t.muted}`}>
                    Rule 1 — Primary Specializations (1–2): {newPrimarySpecs.length} selected
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {ART_SPECIALIZATION_TAGS.map((tag) => (
                      <button
                        key={`new-prim-${tag}`}
                        type="button"
                        onClick={() => {
                          setNewPrimarySpecs((prev) =>
                            prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag],
                          );
                          setNewSupportSpecs((prev) => prev.filter((x) => x !== tag));
                        }}
                        className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                          newPrimarySpecs.includes(tag) ? t.tabActive : t.tabInactive
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className={`mb-1 ${t.muted}`}>
                    Rule 2 &amp; 3 — Working Knowledge (2–4, incl. UV Mapping): {newSupportSpecs.length} selected
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {ART_SPECIALIZATION_TAGS.map((tag) => (
                      <button
                        key={`new-sup-${tag}`}
                        type="button"
                        onClick={() => {
                          setNewSupportSpecs((prev) =>
                            prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag],
                          );
                          setNewPrimarySpecs((prev) => prev.filter((x) => x !== tag));
                        }}
                        className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                          newSupportSpecs.includes(tag) ? t.tabActive : t.tabInactive
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
                <p className={t.muted}>
                  {ruleEval.validForCandidate
                    ? 'Candidate Screening: PASS (Rules 1, 2 & 3 satisfied).'
                    : `Candidate Screening: ${ruleEval.warnings.join(' ')}`}
                </p>
              </div>
            );
          })()}

          {formError && <p className="text-xs font-medium underline">{formError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className={`px-3 py-1.5 text-xs rounded ${t.btnSecondary} cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-1.5 text-xs rounded ${t.btnPrimary} cursor-pointer`}
            >
              Create Person
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDiscardAction)}
        title="Discard Unsaved Changes?"
        message="You have unsaved edits on this person's profile. Leaving now will discard them."
        confirmLabel="Discard Changes"
        cancelLabel="Keep Editing"
        onCancel={() => setPendingDiscardAction(null)}
        onConfirm={() => {
          const fn = pendingDiscardAction;
          setPendingDiscardAction(null);
          fn?.();
        }}
      />

      <ConfirmDialog
        open={confirmIssueId}
        title="Issue Official Employee ID?"
        message="Issue an official ID only once this person has actually joined, with the correct joining date saved. Sequence numbers cannot be reused."
        confirmLabel="Issue Official ID"
        onCancel={() => setConfirmIssueId(false)}
        onConfirm={async () => {
          setConfirmIssueId(false);
          if (!selectedPerson || !editDraft) return;
          try {
            const { code } = await studioDb.issueOfficialEmployeeId(selectedPerson.id);
            setEditDraft({ ...editDraft, employeeCode: code });
            notify.success('Official Black Tiger ID issued', code);
            onRefresh();
          } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Unable to issue ID.');
          }
        }}
      />
    </div>
  );
}

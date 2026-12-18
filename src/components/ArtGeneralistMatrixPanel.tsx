import { useMemo, useState } from 'react';
import type { Person } from '../types/models';
import {
  ART_CANDIDATE_RULES,
  ART_MONTHLY_POOL_INR,
  ART_SPECIALIZATION_MASTER_LIST,
  ART_SPECIALIZATION_TAGS,
  evaluateArtCoverage,
  validateArtCandidateSelection,
} from '../utils/artSpecializations';
import { formatINR, inrToPaise, paiseToInr } from '../utils/format';
import { useTheme } from './ThemeContext';

interface ArtGeneralistMatrixPanelProps {
  people: Person[];
  onEditPerson: (person: Person) => void;
}

export function ArtGeneralistMatrixPanel({
  people,
  onEditPerson,
}: ArtGeneralistMatrixPanelProps) {
  const t = useTheme();
  const coverage = useMemo(() => evaluateArtCoverage(people), [people]);
  const targetPoolPaise = inrToPaise(ART_MONTHLY_POOL_INR);
  const poolDeltaPaise = coverage.monthlyPoolPaise - targetPoolPaise;

  // Interactive Candidate Application Screener state (Section 4)
  const [candIsSenior, setCandIsSenior] = useState(false);
  const [candPrimary, setCandPrimary] = useState<string[]>(['HSM', 'Texturing']);
  const [candSupport, setCandSupport] = useState<string[]>([
    'UV Mapping',
    'Material Creation',
  ]);

  const candValidation = useMemo(
    () =>
      validateArtCandidateSelection({
        primary: candPrimary,
        support: candSupport,
        isSenior: candIsSenior,
      }),
    [candPrimary, candSupport, candIsSenior],
  );

  function toggleCandPrimary(tag: string) {
    setCandPrimary((prev) =>
      prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag],
    );
    setCandSupport((prev) => prev.filter((x) => x !== tag));
  }

  function toggleCandSupport(tag: string) {
    setCandSupport((prev) =>
      prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag],
    );
    setCandPrimary((prev) => prev.filter((x) => x !== tag));
  }

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`p-4 border rounded ${t.surface}`}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>
            3D Generalist Art Seats
          </p>
          <p className="text-2xl font-semibold mt-1">{coverage.artPeople.length}</p>
          <p className={`text-xs mt-1 ${t.muted}`}>T-Shaped Unified Art Team</p>
        </div>

        <div className={`p-4 border rounded ${t.surface}`}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>
            Monthly Art Pool (Target {formatINR(targetPoolPaise)})
          </p>
          <p className="text-2xl font-semibold mt-1 font-mono">
            {formatINR(coverage.monthlyPoolPaise)}
          </p>
          <p className={`text-xs mt-1 font-mono ${t.muted}`}>
            {poolDeltaPaise === 0
              ? `Exact Match (${formatINR(targetPoolPaise)}/mo)`
              : `${poolDeltaPaise > 0 ? '+' : ''}${formatINR(poolDeltaPaise)} vs pool target`}
          </p>
        </div>

        <div className={`p-4 border rounded ${t.surface}`}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>
            9-Tag Coverage Gate
          </p>
          <p className="text-2xl font-semibold mt-1 font-mono">
            {coverage.coveredTagsCount} / {ART_SPECIALIZATION_TAGS.length}
          </p>
          <p className={`text-xs mt-1 ${t.muted}`}>
            {coverage.gatePassed
              ? 'Pass: All 9 pipeline tags owned'
              : 'Gap: Check uncovered pipeline tags below'}
          </p>
        </div>

        <div className={`p-4 border rounded ${t.surface}`}>
          <p className={`text-xs uppercase tracking-wider ${t.muted}`}>
            UV Mapping Baseline
          </p>
          <p className="text-2xl font-semibold mt-1 font-mono">
            {coverage.uvBaselineArtistsCount} / {coverage.artPeople.length}
          </p>
          <p className={`text-xs mt-1 ${t.muted}`}>
            {coverage.uvBaselineArtistsCount === coverage.artPeople.length &&
            coverage.artPeople.length > 0
              ? 'All artists meet UV baseline'
              : 'Every artist must carry UV Mapping'}
          </p>
        </div>
      </div>

      {/* Section 2: Rebalanced 3D Generalist Roster & Budget */}
      <div className={`border rounded p-4 ${t.surface} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">
              Rebalanced 3D Generalist Roster &amp; Budget ({formatINR(coverage.monthlyPoolPaise)} / Month)
            </h3>
            <p className={`text-xs ${t.muted}`}>
              Replaces siloed legacy art titles with T-shaped 3D Generalists. Click any artist to edit salaries or 9-tag specializations.
            </p>
          </div>
          <span className={`px-2 py-0.5 text-xs rounded ${coverage.gatePassed ? t.badgeStrong : t.badge}`}>
            {coverage.gatePassed ? 'GATE PASSED' : 'NEEDS REVIEW'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className={`border-b ${t.border} ${t.muted} text-left`}>
                <th className="py-2 pr-3">Seat Code</th>
                <th className="py-2 pr-3">Legacy Role</th>
                <th className="py-2 pr-3">Unified Title &amp; Artist</th>
                <th className="py-2 pr-3 text-right">Monthly Gross</th>
                <th className="py-2 pr-3">Primary Specializations (Lead)</th>
                <th className="py-2 pr-3">Generalist Support Tags</th>
                <th className="py-2 pr-3">Rules</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {coverage.artPeople.map((person) => {
                const prim = person.primarySpecializations ?? [];
                const sup = person.supportSpecializations ?? [];
                const isSenior = person.role.toLowerCase().includes('senior');
                const ruleCheck = validateArtCandidateSelection({
                  primary: prim,
                  support: sup,
                  isSenior,
                });
                return (
                  <tr
                    key={person.id}
                    className={`border-b ${t.border} ${
                      t.dark ? 'hover:bg-zinc-800/40' : 'hover:bg-zinc-100'
                    } cursor-pointer`}
                    onClick={() => onEditPerson(person)}
                  >
                    <td className="py-2.5 pr-3 font-mono whitespace-nowrap">
                      {person.employeeCode}
                    </td>
                    <td className={`py-2.5 pr-3 ${t.muted}`}>
                      {person.legacyRole || '—'}
                    </td>
                    <td className="py-2.5 pr-3">
                      <p className="font-medium">{person.role}</p>
                      <p className={`text-[11px] ${t.muted}`}>{person.name}</p>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono whitespace-nowrap">
                      {formatINR(person.monthlyGross)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex flex-wrap gap-1">
                        {prim.length > 0 ? (
                          prim.map((tag) => (
                            <span
                              key={tag}
                              className={`px-1.5 py-0.5 text-[11px] rounded ${t.badgeStrong}`}
                            >
                              {tag}
                            </span>
                          ))
                        ) : (
                          <span className={t.muted}>Unassigned</span>
                        )}
                      </div>
                      {person.specializationNotes && (
                        <p className={`text-[11px] mt-1 ${t.muted}`}>
                          {person.specializationNotes}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex flex-wrap gap-1">
                        {sup.length > 0 ? (
                          sup.map((tag) => (
                            <span
                              key={tag}
                              className={`px-1.5 py-0.5 text-[11px] rounded ${t.badge}`}
                            >
                              {tag}
                            </span>
                          ))
                        ) : (
                          <span className={t.muted}>—</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span
                        className={`px-1.5 py-0.5 text-[11px] rounded ${
                          ruleCheck.validForCandidate ? t.badgeStrong : t.badge
                        }`}
                        title={
                          ruleCheck.validForCandidate
                            ? 'Satisfies Rules 1, 2 & 3'
                            : ruleCheck.warnings.join(' ')
                        }
                      >
                        {ruleCheck.validForCandidate ? 'OK' : 'Check'}
                      </span>
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditPerson(person);
                        }}
                        className={`px-2 py-1 text-[11px] rounded ${t.btnSecondary} cursor-pointer`}
                      >
                        Edit Tags
                      </button>
                    </td>
                  </tr>
                );
              })}
              {coverage.artPeople.length === 0 && (
                <tr>
                  <td colSpan={8} className={`py-6 text-center ${t.muted}`}>
                    No active Art / 3D Generalist seats found.
                  </td>
                </tr>
              )}
            </tbody>
            {coverage.artPeople.length > 0 && (
              <tfoot>
                <tr className={`border-t-2 ${t.border} font-semibold`}>
                  <td className="py-2 pr-3" colSpan={3}>
                    Total ({coverage.artPeople.length} Art Seats · T-Shaped Generalists)
                  </td>
                  <td className="py-2 pr-3 text-right font-mono">
                    {formatINR(coverage.monthlyPoolPaise)}
                  </td>
                  <td className="py-2 pr-3" colSpan={4}>
                    {coverage.coveredTagsCount}/9 Tags Covered · Target Pool {formatINR(targetPoolPaise)}/mo
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Section 3: Studio Coverage Gate (Hiring Checklist) */}
      <div className={`border rounded p-4 ${t.surface} space-y-3`}>
        <div>
          <h3 className="text-sm font-semibold">
            Studio Coverage Gate (Hiring &amp; Offer Checklist)
          </h3>
          <p className={`text-xs ${t.muted}`}>
            Before extending final offers, verify all 9 tags are covered cleanly with zero single points of failure and 100% UV Mapping baseline.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className={`border-b ${t.border} ${t.muted} text-left`}>
                <th className="py-2 pr-2">#</th>
                <th className="py-2 pr-3">Specialization Tag</th>
                {coverage.artPeople.map((p) => (
                  <th key={p.id} className="py-2 px-2 text-center whitespace-nowrap">
                    <div className="font-mono">{p.employeeCode}</div>
                    <div className="text-[10px] font-normal">
                      ₹{Math.round(paiseToInr(p.monthlyGross) / 1000)}k
                    </div>
                  </th>
                ))}
                <th className="py-2 pl-3">Coverage Status</th>
              </tr>
            </thead>
            <tbody>
              {coverage.rows.map((row) => (
                <tr key={row.spec.tag} className={`border-b ${t.border}`}>
                  <td className={`py-2 pr-2 font-mono ${t.muted}`}>{row.spec.id}</td>
                  <td className="py-2 pr-3 font-medium whitespace-nowrap">
                    {row.spec.shortLabel}
                  </td>
                  {coverage.artPeople.map((p) => {
                    const isPrim = (p.primarySpecializations ?? []).includes(row.spec.tag);
                    const isSup = (p.supportSpecializations ?? []).includes(row.spec.tag);
                    return (
                      <td key={p.id} className="py-2 px-2 text-center">
                        {isPrim ? (
                          <span className={`px-1.5 py-0.5 text-[11px] rounded ${t.badgeStrong}`}>
                            Primary
                          </span>
                        ) : isSup ? (
                          <span className={`px-1.5 py-0.5 text-[11px] rounded ${t.badge}`}>
                            Support
                          </span>
                        ) : (
                          <span className={t.muted}>—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="py-2 pl-3 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 text-[11px] rounded ${
                        row.status === 'covered' ? t.badgeStrong : t.badge
                      }`}
                    >
                      {row.status === 'covered' ? 'PASS' : 'GAP'} · {row.statusLabel}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 1 + Section 4: Master 9-Tag List & Candidate Application Rule Screener */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`border rounded p-4 ${t.surface} space-y-3`}>
          <div>
            <h3 className="text-sm font-semibold">Final 9-Tag Specialization Master List</h3>
            <p className={`text-xs ${t.muted}`}>
              Standardized capability taxonomy used on all 3D Generalist seats and hiring tests.
            </p>
          </div>
          <ol className="space-y-2 text-xs">
            {ART_SPECIALIZATION_MASTER_LIST.map((item) => (
              <li key={item.id} className={`p-2 border rounded ${t.surfaceMuted}`}>
                <span className="font-mono mr-1.5">{item.id}.</span>
                <span className="font-semibold">{item.fullName}</span>
                <span className={`block mt-0.5 ${t.muted}`}>{item.scope}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className={`border rounded p-4 ${t.surface} space-y-4`}>
          <div>
            <h3 className="text-sm font-semibold">Candidate Application Form Rules &amp; Screener</h3>
            <p className={`text-xs ${t.muted}`}>
              Prevents applicants from checking only popular boxes while leaving technical pipeline needs empty.
            </p>
          </div>

          <div className="space-y-2 text-xs">
            {ART_CANDIDATE_RULES.map((rule) => (
              <div key={rule.id} className={`p-2.5 border rounded ${t.surfaceMuted}`}>
                <p className="font-semibold">{rule.title}</p>
                <p className={`mt-0.5 ${t.muted}`}>{rule.prompt}</p>
              </div>
            ))}
          </div>

          <div className={`border rounded p-3 ${t.surfaceMuted} space-y-3 text-xs`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">Live Candidate Rule Tester</span>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={candIsSenior}
                  onChange={(e) => setCandIsSenior(e.target.checked)}
                />
                <span>Senior Seat (allow up to 3 Primary)</span>
              </label>
            </div>

            <div>
              <p className={`mb-1.5 font-medium ${t.muted}`}>
                Primary Specializations ({candPrimary.length} selected):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {ART_SPECIALIZATION_TAGS.map((tag) => {
                  const active = candPrimary.includes(tag);
                  return (
                    <button
                      key={`cand-prim-${tag}`}
                      type="button"
                      onClick={() => toggleCandPrimary(tag)}
                      className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                        active ? t.tabActive : t.tabInactive
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className={`mb-1.5 font-medium ${t.muted}`}>
                Secondary / Working Knowledge ({candSupport.length} selected):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {ART_SPECIALIZATION_TAGS.map((tag) => {
                  const active = candSupport.includes(tag);
                  return (
                    <button
                      key={`cand-sup-${tag}`}
                      type="button"
                      onClick={() => toggleCandSupport(tag)}
                      className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                        active ? t.tabActive : t.tabInactive
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={`p-2.5 border rounded ${t.surface}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">Application Screening Result:</span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] ${
                    candValidation.validForCandidate ? t.badgeStrong : t.badge
                  }`}
                >
                  {candValidation.validForCandidate ? 'ELIGIBLE' : 'INCOMPLETE'}
                </span>
              </div>
              {candValidation.validForCandidate ? (
                <p className={`mt-1 ${t.muted}`}>
                  Passes Rule 1 (Primary), Rule 2 (Working Knowledge), and Rule 3 (UV Mapping baseline).
                </p>
              ) : (
                <ul className="mt-1 list-disc list-inside space-y-0.5">
                  {candValidation.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

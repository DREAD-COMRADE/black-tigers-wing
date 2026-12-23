import { Compass, Layers, Lock, PieChart, ShieldCheck, Sparkles, Target, Wrench } from 'lucide-react';
import { useTheme } from '../components/ThemeContext';
import { DEFAULT_STUDIO_NAME, STUDIO_TAMIL_NAME } from '../db/seedData';

interface PublicScreenProps {
  isAdmin: boolean;
  onOpenAdminLogin: () => void;
  onOpenAdminWorkspace?: () => void;
  onOpenPublicAllocations?: () => void;
}

const WHAT_WE_DO = [
  {
    icon: Sparkles,
    title: 'Original Game Craft',
    description:
      'Focused on building tightly scoped, memorable interactive worlds with strong art direction and tactile gameplay.',
  },
  {
    icon: Layers,
    title: '3D Art & Environment',
    description:
      'Modular pipelines across character, prop, environment, and lighting disciplines designed for cohesive visual storytelling.',
  },
  {
    icon: Wrench,
    title: 'Core Engineering',
    description:
      'Reliable gameplay systems, tooling, and performance-conscious architecture built to ship cleanly across platforms.',
  },
  {
    icon: Compass,
    title: 'Level & Systems Design',
    description:
      'Playtest-driven pacing, spatial clarity, and encounter loops shaped iteratively from early vertical slices.',
  },
];

const ROADMAP_STAGES = [
  {
    stage: 'Stage 01',
    title: 'Foundation & Prototype',
    status: 'Current Phase',
    summary:
      'Establishing the studio workspace, core team culture, production tooling, and a playable vertical slice to validate direction.',
  },
  {
    stage: 'Stage 02',
    title: 'Full Production',
    status: 'Planned',
    summary:
      'Scaling content creation across environments, gameplay systems, audio, and internal QA toward feature completion.',
  },
  {
    stage: 'Stage 03',
    title: 'Polish & Release',
    status: 'Planned',
    summary:
      'Optimization, certification readiness, player testing, launch execution, and post-launch live support.',
  },
];

const PRINCIPLES = [
  {
    icon: Target,
    title: 'Focused Scope',
    description: 'Clear milestones, disciplined iteration, and quality over feature sprawl.',
  },
  {
    icon: ShieldCheck,
    title: 'Private by Default',
    description:
      'Internal budgets, team records, and procurement details are sealed with client-side encryption and never exposed publicly.',
  },
  {
    icon: Lock,
    title: 'Owner Controlled',
    description:
      'Decryption happens locally in memory only after entering the studio admin password—nothing sensitive lives in plaintext.',
  },
];

export function PublicScreen({
  isAdmin,
  onOpenAdminLogin,
  onOpenAdminWorkspace,
  onOpenPublicAllocations,
}: PublicScreenProps) {
  const t = useTheme();

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Hero Banner */}
      <section className={`border rounded-2xl p-6 sm:p-10 ${t.surface} relative overflow-hidden`}>
        <div className="flex flex-col md:flex-row md:items-center gap-6 md:gap-8">
          <div className="shrink-0 flex justify-center md:justify-start">
            <img
              src="./splash-black-tigers.png"
              alt={STUDIO_TAMIL_NAME ? `${DEFAULT_STUDIO_NAME} (${STUDIO_TAMIL_NAME})` : DEFAULT_STUDIO_NAME}
              className="h-24 w-24 sm:h-28 sm:w-28 rounded-2xl object-cover bg-black border border-zinc-800 shadow-lg"
            />
          </div>

          <div className="flex-1 space-y-3 text-center md:text-left min-w-0">
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
              <span className={`px-2.5 py-0.5 text-[11px] ${t.badgeSuccess}`}>
                Active Development
              </span>
              <span className={`px-2.5 py-0.5 text-[11px] ${t.badge}`}>
                Chennai, India
              </span>
              <span className={`px-2.5 py-0.5 text-[11px] ${t.badge}`}>
                Public Overview
              </span>
            </div>

            <div>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
                {DEFAULT_STUDIO_NAME}
              </h2>
              {STUDIO_TAMIL_NAME && (
                <p className={`text-sm sm:text-base mt-0.5 ${t.muted}`}>
                  {STUDIO_TAMIL_NAME}
                </p>
              )}
            </div>

            <p className={`text-sm leading-relaxed max-w-2xl mx-auto md:mx-0 ${t.muted}`}>
              An independent game development studio focused on disciplined craft, strong world-building,
              and clean production execution. This public page shares a light overview of who we are and
              where we are headed. Detailed studio operations remain encrypted and private.
            </p>

            <div className="pt-1 flex flex-wrap items-center justify-center md:justify-start gap-2.5">
              {isAdmin ? (
                <button
                  type="button"
                  onClick={onOpenAdminWorkspace}
                  className={`px-4 py-2 text-xs ${t.btnPrimary} cursor-pointer`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Open Admin Workspace</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAdminLogin}
                  className={`px-4 py-2 text-xs ${t.btnPrimary} cursor-pointer`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Admin Login</span>
                </button>
              )}
              {onOpenPublicAllocations && (
                <button
                  type="button"
                  onClick={onOpenPublicAllocations}
                  className={`px-4 py-2 text-xs ${t.btnSecondary} cursor-pointer`}
                >
                  <PieChart className="w-3.5 h-3.5" />
                  <span>View Allocations (%)</span>
                </button>
              )}
              <span className={`text-[11px] ${t.muted}`}>
                {isAdmin
                  ? 'Vault unlocked in memory · Click Lock anytime to clear'
                  : 'Admin vault encrypted with AES-256-GCM'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* What We Do */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wider">What We Do</h3>
          <span className={`text-[11px] ${t.muted}`}>Core disciplines</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {WHAT_WE_DO.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className={`border rounded-xl p-4 ${t.surface} space-y-2.5 transition-colors`}
              >
                <div
                  className={`h-8 w-8 rounded-lg border flex items-center justify-center ${t.surfaceMuted}`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <h4 className="text-sm font-semibold">{item.title}</h4>
                <p className={`text-xs leading-relaxed ${t.muted}`}>{item.description}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Studio Plan Roadmap */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wider">Studio Plan Roadmap</h3>
          <span className={`text-[11px] ${t.muted}`}>High-level milestones only</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {ROADMAP_STAGES.map((stage) => (
            <div
              key={stage.stage}
              className={`border rounded-xl p-5 ${t.surface} flex flex-col justify-between gap-3`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] font-mono ${t.muted}`}>{stage.stage}</span>
                  <span
                    className={`px-2 py-0.5 text-[10px] ${
                      stage.status === 'Current Phase' ? t.badgeSuccess : t.badge
                    }`}
                  >
                    {stage.status}
                  </span>
                </div>
                <h4 className="text-base font-semibold tracking-tight">{stage.title}</h4>
                <p className={`text-xs leading-relaxed ${t.muted}`}>{stage.summary}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Operating Principles */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wider">Operating Principles</h3>
          <span className={`text-[11px] ${t.muted}`}>How we work &amp; protect data</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {PRINCIPLES.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className={`border rounded-xl p-4 ${t.surfaceMuted} space-y-2`}>
                <div className="flex items-center gap-2">
                  <Icon className="w-4 h-4 shrink-0" />
                  <h4 className="text-xs font-semibold uppercase tracking-wider">{item.title}</h4>
                </div>
                <p className={`text-xs leading-relaxed ${t.muted}`}>{item.description}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

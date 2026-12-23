import { useEffect, useRef, useState } from 'react';
import {
  loadAccessConfig,
  submitAccessDecision,
  type AccessDecisionParams,
  type AccessDecisionResult,
} from '../utils/accessGateway';
import { formatUtcZTime } from '../utils/accessEmailTemplate';

interface AccessDecisionScreenProps {
  decision: AccessDecisionParams;
  onDone: () => void;
}

type ViewState =
  | { kind: 'loading' }
  | { kind: 'done'; result: AccessDecisionResult }
  | { kind: 'error'; message: string };

export function AccessDecisionScreen({ decision, onDone }: AccessDecisionScreenProps) {
  const ranRef = useRef(false);
  const [state, setState] = useState<ViewState>(() =>
    decision.isTest
      ? {
          kind: 'done',
          result: {
            ok: true,
            outcome: decision.action === 'approve' ? 'approved' : 'denied',
            authCode: 'AUTH-SEC // TEST',
            station: 'TERMINAL-04',
            method: 'TEST LINK VERIFIED',
            timeZ: formatUtcZTime(),
            message:
              'Test link routed through the studio portal cleanly. Real approval emails will authorize or deny live requests on this screen.',
          },
        }
      : { kind: 'loading' },
  );

  useEffect(() => {
    if (decision.isTest || ranRef.current) return;
    ranRef.current = true;

    let cancelled = false;
    (async () => {
      try {
        const cfg = await loadAccessConfig();
        if (!cfg.gatewayUrl) {
          if (!cancelled) {
            setState({
              kind: 'error',
              message: 'Approval gateway URL is not configured in access-config.json.',
            });
          }
          return;
        }
        const res = await submitAccessDecision(
          cfg.gatewayUrl,
          decision.action,
          decision.id,
          decision.token,
        );
        if (cancelled) return;
        if (!res.ok && !res.outcome) {
          setState({
            kind: 'error',
            message: res.error || 'Unable to process verification decision.',
          });
          return;
        }
        setState({ kind: 'done', result: res });
      } catch (err) {
        if (!cancelled) {
          setState({
            kind: 'error',
            message:
              err instanceof Error
                ? err.message
                : 'Unable to reach approval gateway. Please try again.',
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [decision]);

  const isLoading = state.kind === 'loading';
  const result = state.kind === 'done' ? state.result : null;

  let title = 'PROCESSING...';
  let subtitle = 'VERIFYING AUTHORIZATION TOKEN';
  let statusLine = 'STATUS: CONTACTING GATEWAY';
  let statusColor = 'text-zinc-300';
  let message = 'Please wait while your approval decision is recorded.';

  if (state.kind === 'error') {
    title = 'VERIFICATION ERROR';
    subtitle = 'GATEWAY REQUEST FAILED';
    statusLine = 'STATUS: ERROR // NO CHANGE APPLIED';
    statusColor = 'text-zinc-200';
    message = state.message;
  } else if (result) {
    if (result.outcome === 'approved') {
      title = decision.isTest ? 'TEST LINK VERIFIED' : 'ACCESS AUTHORIZED';
      subtitle = decision.isTest ? 'APPROVE ROUTE WORKING' : 'ONE-TIME VAULT KEY RELEASED';
      statusLine = decision.isTest
        ? 'STATUS: TEST OK // AUTHORIZE BUTTON'
        : 'STATUS: APPROVED // SESSION ACTIVE';
      statusColor = 'text-emerald-300';
      message =
        result.message ||
        'Authorization recorded. The waiting terminal will decrypt and unlock automatically within a few seconds. You may close this tab.';
    } else if (result.outcome === 'denied') {
      title = decision.isTest ? 'TEST LINK VERIFIED' : 'ACCESS DENIED';
      subtitle = decision.isTest ? 'DENY ROUTE WORKING' : 'VERIFICATION REJECTED';
      statusLine = decision.isTest
        ? 'STATUS: TEST OK // DENY BUTTON'
        : 'STATUS: DENIED // VAULT SEALED';
      statusColor = 'text-zinc-200';
      message =
        result.message ||
        'Request rejected. No decryption key was released and the waiting terminal has been blocked.';
    } else if (result.outcome === 'expired') {
      title = 'REQUEST EXPIRED';
      subtitle = 'VERIFICATION WINDOW CLOSED';
      statusLine = 'STATUS: EXPIRED // NO KEY RELEASED';
      statusColor = 'text-zinc-400';
      message =
        result.message ||
        'This approval link has expired or was already processed. Ask the requester to submit a new request.';
    } else {
      title = 'INVALID REQUEST';
      subtitle = 'TOKEN VERIFICATION FAILED';
      statusLine = 'STATUS: REJECTED // CHECK LINK';
      statusColor = 'text-zinc-400';
      message = result.message || 'This verification link is invalid or was already consumed.';
    }
  }

  return (
    <div className="min-h-screen bg-[#0A0C0F] text-zinc-100 flex items-center justify-center p-4 sm:p-6">
      <div className="relative w-full max-w-md bg-[#181A1F] border border-zinc-700/80 p-6 sm:p-8 shadow-2xl">
        {/* Tactical corner brackets */}
        <span className="pointer-events-none absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t-2 border-l-2 border-zinc-500" />
        <span className="pointer-events-none absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t-2 border-r-2 border-zinc-500" />
        <span className="pointer-events-none absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b-2 border-l-2 border-zinc-500" />
        <span className="pointer-events-none absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b-2 border-r-2 border-zinc-500" />

        <div className="flex items-center justify-between gap-2 mb-5 font-mono text-[10px] tracking-[0.14em] text-zinc-400">
          <span>GAME DEVELOPMENT STUDIO</span>
          <span>{result?.authCode || (decision.isTest ? 'AUTH-SEC // TEST' : 'AUTH-SEC // --')}</span>
        </div>

        <div className="flex flex-col items-center text-center space-y-2">
          <img
            src="./icons/auth-shield.png"
            alt="Security Shield"
            className="w-12 h-12 object-contain mb-1"
          />
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-[0.14em] uppercase">
            {title}
          </h1>
          <p className="font-mono text-[11px] tracking-[0.16em] text-zinc-400 uppercase">
            {subtitle}
          </p>
        </div>

        <div className="mt-6 border-t border-zinc-800 divide-y divide-zinc-800 font-mono text-xs">
          <div className="py-3 flex items-center gap-3">
            <span className="text-zinc-400 w-24 shrink-0 text-[11px] tracking-wider">
              &bull; STATION:
            </span>
            <span className="text-zinc-100 font-semibold truncate">
              {result?.station || (isLoading ? 'VERIFYING...' : 'UNKNOWN')}
            </span>
          </div>
          <div className="py-3 flex items-center gap-3">
            <span className="text-zinc-400 w-24 shrink-0 text-[11px] tracking-wider">
              &bull; METHOD:
            </span>
            <span className="text-zinc-100 font-semibold">
              {result?.method || decision.action.toUpperCase()}
            </span>
          </div>
          <div className="py-3 flex items-center gap-3">
            <span className="text-zinc-400 w-24 shrink-0 text-[11px] tracking-wider">
              &bull; TIME:
            </span>
            <span className="text-zinc-100 font-semibold">
              {result?.timeZ || formatUtcZTime()}
            </span>
          </div>
        </div>

        <div
          className={`mt-5 px-3 py-2.5 border border-zinc-800 bg-zinc-950 font-mono text-[10px] tracking-[0.14em] text-center flex items-center justify-center gap-2 ${statusColor}`}
        >
          {isLoading && (
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          )}
          <span>{statusLine}</span>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-zinc-400 text-center">{message}</p>

        <button
          type="button"
          onClick={onDone}
          className="mt-6 w-full py-2.5 text-xs font-mono uppercase tracking-[0.14em] bg-zinc-100 text-zinc-950 hover:bg-white font-semibold transition-colors cursor-pointer"
        >
          Open Studio Portal
        </button>
      </div>
    </div>
  );
}

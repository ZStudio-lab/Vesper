import React, { useEffect, useState } from 'react';
import { ArrowRight, Loader2, Menu, Minus, Square, X } from 'lucide-react';
import { CloudUserInfo } from '../../shared/types';
import { VesperMark } from './VesperMark';

interface AuthGateProps {
  onSignedIn: (user: CloudUserInfo) => void;
  onContinueOffline: () => void;
}

const GitHubMark: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.11.78-.25.78-.55 0-.27-.01-1.17-.02-2.12-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a10.98 10.98 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.8-.01 3.18 0 .31.21.67.79.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
  </svg>
);

export const AuthGate: React.FC<AuthGateProps> = ({ onSignedIn, onContinueOffline }) => {
  const [step, setStep] = useState<'welcome' | 'signin'>('welcome');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    window.vesper.setWindowMode('auth');
  }, []);

  const handleGitHubSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      const user = await window.vesper.githubOAuthLogin();
      onSignedIn(user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'GitHub sign-in failed or was cancelled.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dark relative h-screen w-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] select-none overflow-hidden">
      {/* Frameless title bar */}
      <div className="relative z-10 h-10 flex items-center justify-between px-3 shrink-0 drag-region">
        <div className="flex items-center gap-1 no-drag">
          <button
            type="button"
            onClick={() => setStep('welcome')}
            title={step === 'signin' ? 'Back to welcome' : 'Vesper'}
            className="v-icon-btn !w-8 !h-7 !rounded-md"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-0.5 no-drag">
          <button
            type="button"
            onClick={() => window.vesper.windowControl('minimize')}
            className="v-icon-btn !w-9 !h-7 !rounded-md"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => window.vesper.windowControl('maximize')}
            className="v-icon-btn !w-9 !h-7 !rounded-md"
            title="Maximize"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => window.vesper.windowControl('close')}
            className="v-icon-btn !w-9 !h-7 !rounded-md hover:!bg-[#e5484d] hover:!text-white"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main content */}
      <div className="relative flex-1 flex flex-col items-center justify-center px-6 pb-8">
        <div className="pointer-events-none absolute inset-0 v-home-glow" />
        <div className="pointer-events-none absolute inset-0 v-grid-bg" />

        {step === 'welcome' ? (
          <div className="relative w-full max-w-[400px] flex flex-col items-center text-center">
            <div className="mb-7 w-16 h-16 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-panel)] flex items-center justify-center">
              <VesperMark size={34} />
            </div>

            <div className="v-eyebrow mb-3">Open-source AI workspace</div>

            <h1 className="font-display text-[34px] leading-[1.08] font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
              Vesper for Windows
            </h1>

            <p className="mt-3 text-[13.5px] leading-relaxed text-[var(--text-secondary)] max-w-[300px]">
              Chat, code, and build artifacts with your own model providers. Local-first and private
              by design.
            </p>

            <button
              type="button"
              onClick={() => setStep('signin')}
              className="mt-9 w-full h-[44px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--on-accent)] text-[13.5px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Get started</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="mt-5 flex items-center gap-4 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-faint)]">
              <span>BYOK</span>
              <span className="w-1 h-1 rounded-full bg-[var(--text-faint)]" />
              <span>GPL-3.0</span>
              <span className="w-1 h-1 rounded-full bg-[var(--text-faint)]" />
              <span>Local-first</span>
            </div>
          </div>
        ) : (
          <div className="relative w-full max-w-[360px] flex flex-col items-center">
            <div className="v-eyebrow mb-2">Account</div>
            <h1 className="font-display text-[26px] leading-tight font-semibold tracking-[-0.025em] text-[var(--text-primary)] mb-6">
              Sign in to Vesper
            </h1>

            <div className="w-full rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-5 shadow-[var(--shadow-panel)] space-y-3">
              <button
                type="button"
                disabled={busy}
                onClick={handleGitHubSignIn}
                className="w-full h-[42px] rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-[var(--text-primary)] text-[13.5px] font-medium flex items-center justify-center gap-2.5 transition-colors disabled:opacity-55 cursor-pointer"
              >
                {busy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Connecting to GitHub…</span>
                  </>
                ) : (
                  <>
                    <GitHubMark className="w-4 h-4" />
                    <span>Continue with GitHub</span>
                  </>
                )}
              </button>

              {error && (
                <div className="rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/25 px-3 py-2 text-[11.5px] text-[var(--danger)] leading-relaxed">
                  {error}
                </div>
              )}

              <div className="flex items-center gap-3 py-0.5">
                <div className="h-px flex-1 bg-[var(--border-subtle)]" />
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                  or
                </span>
                <div className="h-px flex-1 bg-[var(--border-subtle)]" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={onContinueOffline}
                className="w-full h-[42px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--on-accent)] text-[13.5px] font-semibold transition-colors disabled:opacity-55 cursor-pointer"
              >
                Continue with local BYOK
              </button>

              <p className="text-[11.5px] leading-relaxed text-[var(--text-muted)] text-center pt-1">
                GitHub sign-in syncs your profile. All chats and keys stay on this device.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

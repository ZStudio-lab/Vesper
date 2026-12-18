import React, { useEffect, useState } from 'react';
import {
  Loader2,
  Menu,
  Minus,
  Square,
  X,
} from 'lucide-react';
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

export const AuthGate: React.FC<AuthGateProps> = ({
  onSignedIn,
  onContinueOffline,
}) => {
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
      setError(
        err instanceof Error ? err.message : 'GitHub sign-in failed or was cancelled.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative h-screen w-screen flex flex-col bg-[#161614] text-[#ecebe4] select-none overflow-hidden">
      {/* Minimal Claude-style Frameless Title Bar */}
      <div className="relative z-10 h-10 flex items-center justify-between px-3 shrink-0 drag-region">
        <div className="flex items-center gap-1 no-drag">
          <button
            type="button"
            onClick={() => setStep('welcome')}
            title={step === 'signin' ? 'Back to welcome' : 'Vesper'}
            className="w-8 h-7 flex items-center justify-center rounded-md hover:bg-white/8 text-[#9e9c94] hover:text-[#ecebe4] transition-colors cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-0.5 no-drag">
          <button
            type="button"
            onClick={() => window.vesper.windowControl('minimize')}
            className="w-9 h-7 flex items-center justify-center rounded-md hover:bg-white/8 text-[#9e9c94] hover:text-[#ecebe4] transition-colors cursor-pointer"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => window.vesper.windowControl('maximize')}
            className="w-9 h-7 flex items-center justify-center rounded-md hover:bg-white/8 text-[#9e9c94] hover:text-[#ecebe4] transition-colors cursor-pointer"
            title="Maximize"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => window.vesper.windowControl('close')}
            className="w-9 h-7 flex items-center justify-center rounded-md hover:bg-[#c42b1c] hover:text-white text-[#9e9c94] transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 pb-8">
        {step === 'welcome' ? (
          <div className="w-full max-w-[380px] flex flex-col items-center text-center">
            <div className="mb-8">
              <VesperMark size={56} boxed />
            </div>

            <h1 className="font-serif-claude text-[34px] leading-tight font-normal tracking-[-0.015em] text-[#ecebe4]">
              Vesper <span className="italic font-normal">for</span> Windows
            </h1>

            <p className="mt-2.5 text-[13.5px] text-[#9e9c94] tracking-[-0.005em]">
              The fastest way to talk with Vesper
            </p>

            <button
              type="button"
              onClick={() => setStep('signin')}
              className="mt-10 w-full h-[42px] rounded-[9px] bg-[#ecebe4] hover:bg-white text-[#141413] text-[13.5px] font-medium transition-colors cursor-pointer shadow-sm"
            >
              Get started
            </button>
          </div>
        ) : (
          <div className="w-full max-w-[356px] flex flex-col items-center">
            <h1 className="font-serif-claude text-[32px] leading-tight font-normal tracking-[-0.015em] text-[#ecebe4] mb-6">
              Sign In
            </h1>

            <div className="w-full rounded-[16px] bg-[#1e1e1c] border border-[#292926] p-5 shadow-[0_18px_50px_rgba(0,0,0,0.45)] space-y-3.5">
              <button
                type="button"
                disabled={busy}
                onClick={handleGitHubSignIn}
                className="w-full h-[40px] rounded-[8px] bg-[#2f2f2c] hover:bg-[#383835] border border-[#3d3d39] text-[#ecebe4] text-[13.5px] font-medium flex items-center justify-center gap-2.5 transition-colors disabled:opacity-55 cursor-pointer"
              >
                {busy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Connecting to GitHub...</span>
                  </>
                ) : (
                  <>
                    <GitHubMark className="w-4 h-4" />
                    <span>Continue with GitHub</span>
                  </>
                )}
              </button>

              {error && (
                <div className="rounded-lg bg-red-500/10 border border-red-500/25 px-3 py-2 text-[11.5px] text-red-300 leading-relaxed">
                  {error}
                </div>
              )}

              <div className="flex items-center gap-3 py-0.5">
                <div className="h-px flex-1 bg-[#2b2b28]" />
                <span className="text-[10.5px] uppercase tracking-wider text-[#7a7972]">or</span>
                <div className="h-px flex-1 bg-[#2b2b28]" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={onContinueOffline}
                className="w-full h-[40px] rounded-[8px] bg-[#ecebe4] hover:bg-white text-[#141413] text-[13.5px] font-medium transition-colors disabled:opacity-55 cursor-pointer"
              >
                Continue with local BYOK
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

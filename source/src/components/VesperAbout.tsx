import React from 'react';
import { VesperMark } from './VesperMark';

interface VesperAboutProps {
  appVersion: string;
}

const openUrl = (url: string) => {
  void window.vesper.openExternal(url);
};

const OpenCodeLogo: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    role="img"
    aria-label="OpenCode logo"
    className={className}
  >
    <path d="M22 24H2V0h20zM17 4.8H7v14.4h10z" />
  </svg>
);

const DeepSeekLogo: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    role="img"
    aria-label="DeepSeek logo"
    className={className}
  >
    <path d="M23.748 4.651c-.254-.124-.364.113-.512.233-.051.04-.094.09-.137.137-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.155-.708-.311-.955-.65-.172-.24-.219-.509-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.094.172.187.129.323-.082.28-.18.553-.266.833-.055.179-.137.218-.328.14a5.5 5.5 0 0 1-1.737-1.179c-.857-.828-1.631-1.743-2.597-2.46a12 12 0 0 0-.689-.47c-.985-.957.13-1.743.387-1.836.27-.098.094-.433-.778-.428-.872.003-1.67.295-2.687.685a3 3 0 0 1-.465.136 9.6 9.6 0 0 0-2.883-.101c-1.885.21-3.39 1.1-4.497 2.622C.082 8.776-.231 10.854.152 13.02c.403 2.284 1.568 4.175 3.36 5.653 1.857 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.132-.284 4.994-1.86.47.234.962.328 1.78.398.629.058 1.235-.031 1.705-.129.735-.155.684-.836.418-.961-2.155-1.004-1.682-.595-2.112-.926 1.095-1.295 2.768-3.598 3.284-6.733.05-.346.115-.834.108-1.114-.004-.171.035-.238.23-.257a4.2 4.2 0 0 0 1.545-.475c1.397-.763 1.96-2.016 2.093-3.517.02-.23-.004-.467-.247-.588M11.58 18.168c-2.088-1.642-3.101-2.183-3.52-2.16-.39.024-.32.472-.234.763.09.288.207.487.371.74.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.168-1.361-.801-2.5-1.86-3.301-3.306-.775-1.393-1.225-2.888-1.299-4.482-.02-.385.094-.522.477-.592a4.7 4.7 0 0 1 1.53-.038c2.131.311 3.946 1.264 5.467 2.774.868.86 1.525 1.887 2.202 2.89.72 1.066 1.494 2.082 2.48 2.915.348.291.626.513.892.677-.802.09-2.14.109-3.055-.615zm1.001-6.44a.306.306 0 0 1 .415-.287.3.3 0 0 1 .113.074.3.3 0 0 1 .086.214c0 .17-.136.307-.308.307a.303.303 0 0 1-.306-.307m3.11 1.596c-.2.081-.4.151-.591.16a1.25 1.25 0 0 1-.798-.254c-.274-.23-.47-.358-.551-.758a1.7 1.7 0 0 1 .015-.588c.07-.327-.007-.537-.238-.727-.188-.156-.426-.199-.689-.199a.6.6 0 0 1-.254-.078.253.253 0 0 1-.114-.358 1 1 0 0 1 .192-.21c.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.392.451.462.576.685.915.176.264.336.536.446.848.066.194-.02.353-.25.45" />
  </svg>
);

const NvidiaLogo: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    role="img"
    aria-label="NVIDIA logo"
    className={className}
  >
    <path d="M8.948 8.798v-1.43a6.7 6.7 0 0 1 .424-.018c3.922-.124 6.493 3.374 6.493 3.374s-2.774 3.851-5.75 3.851c-.398 0-.787-.062-1.158-.185v-4.346c1.528.185 1.837.857 2.747 2.385l2.04-1.714s-1.492-1.952-4-1.952a6.016 6.016 0 0 0-.796.035m0-4.735v2.138l.424-.027c5.45-.185 9.01 4.47 9.01 4.47s-4.08 4.964-8.33 4.964c-.37 0-.733-.035-1.095-.097v1.325c.3.035.61.062.91.062 3.957 0 6.82-2.023 9.593-4.408.459.371 2.34 1.263 2.73 1.652-2.633 2.208-8.772 3.984-12.253 3.984-.335 0-.653-.018-.971-.053v1.864H24V4.063zm0 10.326v1.131c-3.657-.654-4.673-4.46-4.673-4.46s1.758-1.944 4.673-2.262v1.237H8.94c-1.528-.186-2.73 1.245-2.73 1.245s.68 2.412 2.739 3.11M2.456 10.9s2.164-3.197 6.5-3.533V6.201C4.153 6.59 0 10.653 0 10.653s2.35 6.802 8.948 7.42v-1.237c-4.84-.6-6.492-5.936-6.492-5.936z" />
  </svg>
);

export const ZerithSignature: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 136 92"
    fill="none"
    role="img"
    aria-label="Zerith signature"
    className={className}
  >
    <path d="M11.44 60.48Q10.01 60.48 8.43 59.86Q6.85 59.24 5.77 57.91Q4.68 56.57 4.68 54.59Q4.68 52.17 6.33 50.75Q7.97 49.32 10.63 49.32Q13.18 49.32 16.18 50.72Q19.19 52.11 22.54 54.28Q24.4 52.42 26.51 49.94Q28.61 47.46 30.78 44.76Q32.95 42.07 34.97 39.49Q36.98 36.92 38.72 34.81Q44.24 28.12 48.8 23.62Q53.35 19.13 56.82 16.27Q53.04 15.22 48.14 14.45Q43.25 13.67 36.98 13.67Q32.71 13.67 29.58 14.85Q26.44 16.03 24.74 17.82Q23.03 19.62 23.03 21.54Q23.03 23.28 24.12 24.21Q25.2 25.14 26.01 25.7Q26.75 26.13 26.75 26.44Q26.75 26.88 26.01 26.88Q24.71 26.88 23.56 25.88Q22.41 24.89 21.67 23.37Q20.93 21.85 20.93 20.24Q20.93 17.08 23.03 14.85Q25.14 12.62 28.55 11.47Q31.96 10.32 35.87 10.32Q39.77 10.32 43.68 11.19Q47.59 12.06 51.24 13.21Q54.9 14.35 58 15.34Q59.06 14.54 60.48 13.45Q61.91 12.37 63.68 11.53Q65.44 10.69 67.43 10.69Q69.1 10.69 70.09 11.53Q71.08 12.37 71.08 13.61Q71.08 15.53 69.44 16.71Q67.8 17.89 65.57 17.89Q64.2 17.89 62.56 17.61Q60.92 17.33 59.06 16.89Q57.38 18.38 55.37 20.77Q53.35 23.16 51.21 25.98Q49.07 28.8 47 31.56Q44.92 34.32 43.12 36.55Q39.65 40.83 36.12 44.39Q32.58 47.96 29.42 50.68Q26.26 53.41 23.96 55.27Q26.63 56.76 30.07 58.84Q33.51 60.91 37.29 62.93Q41.08 64.94 44.83 66.28Q48.58 67.61 51.8 67.61Q54.84 67.61 57.66 67.08Q60.48 66.56 62.44 65.16Q64.39 63.77 64.76 61.22Q64.95 59.8 65.57 59.8Q65.88 59.8 66.12 60.26Q66.37 60.73 66.25 62.09Q66.19 63.02 65.57 64.51Q64.95 66 63.43 67.52Q61.91 69.04 59.18 70.09Q56.45 71.14 52.11 71.14Q48.33 71.14 44.77 69.94Q41.2 68.73 37.91 66.84Q34.63 64.94 31.78 62.9Q28.92 60.85 26.63 59.08Q24.34 57.32 22.72 56.39Q19.44 58.74 16.49 59.61Q13.55 60.48 11.44 60.48ZM65.69 16.96Q67.12 16.96 68.2 16.27Q69.29 15.59 69.29 14.04Q69.29 13.17 68.6 12.62Q67.92 12.06 66.93 12.06Q65.57 12.06 63.86 13.08Q62.16 14.1 59.99 15.9Q61.66 16.34 63.09 16.65Q64.51 16.96 65.69 16.96ZM12.99 58.5Q15.16 58.5 17.48 57.41Q19.81 56.33 21.17 55.15Q21.17 55.15 20.55 54.71Q19.93 54.28 19.44 54.03Q17.14 52.61 15.28 52.02Q13.42 51.43 12.18 51.43Q9.89 51.43 8.71 52.48Q7.53 53.54 7.53 54.78Q7.53 56.14 8.9 57.32Q10.26 58.5 12.99 58.5Z M54.34 58.25Q52.05 58.25 50.22 56.76Q48.39 55.27 48.39 52.23Q48.39 49.69 49.54 46.84Q50.69 43.99 52.58 41.48Q54.47 38.97 56.79 37.39Q59.12 35.8 61.47 35.8Q62.65 35.8 63.77 36.49Q64.88 37.17 64.88 38.84Q64.88 40.39 63.71 42.25Q62.53 44.11 60.36 45.72Q59.43 46.41 58 47.03Q56.58 47.65 55.15 48.05Q53.72 48.45 52.79 48.45Q52.48 49.2 52.2 50.44Q51.93 51.68 51.93 52.98Q51.93 54.53 52.55 55.77Q53.17 57.01 54.84 57.01Q56.89 57.01 58.65 55.83Q60.42 54.65 61.81 52.85Q63.21 51.06 64.2 49.2Q65.19 47.34 65.75 46.03Q66.5 46.03 66.5 46.59Q65.69 48.33 64.67 50.37Q63.64 52.42 62.25 54.19Q60.85 55.95 58.9 57.1Q56.95 58.25 54.34 58.25ZM53.23 47.34Q54.1 47.34 56.14 46.69Q58.19 46.03 59.86 44.61Q61.47 43.18 62.34 41.48Q63.21 39.77 63.21 38.59Q63.21 37.23 62.22 37.23Q61.47 37.23 60.17 38.22Q58.87 39.21 56.95 41.57Q55.77 43.06 54.72 44.79Q53.66 46.53 53.23 47.34Z M65.81 45.85Q66.31 44.79 67.12 42.47Q67.92 40.14 68.79 37.29Q69.66 34.44 70.09 31.9Q70.28 30.91 70.77 30.44Q71.27 29.98 71.83 29.98Q72.63 29.98 73.32 30.75Q74 31.53 74 32.95Q74 34.69 72.97 35.93Q71.95 37.17 70.46 38.28Q71.08 38.35 71.77 38.38Q72.45 38.41 73.25 38.41Q76.17 38.41 79.02 38.04Q79.14 38.41 79.14 38.59Q79.14 39.4 78.68 40.64Q78.21 41.88 77.72 42.87Q77.47 43.43 76.73 44.89Q75.98 46.34 75.11 48.17Q74.25 50 73.66 51.77Q73.07 53.54 73.07 54.78Q73.07 56.39 74.31 56.39Q75.49 56.39 77.59 53.63Q79.7 50.87 81.81 46.03Q82.55 46.03 82.55 46.59Q81.87 48.27 80.85 50.25Q79.83 52.23 78.59 54Q77.35 55.77 75.92 56.91Q74.49 58.06 72.94 58.06Q71.77 58.06 70.59 57.1Q69.41 56.14 69.41 53.97Q69.41 52.05 70.15 50.22Q70.9 48.39 71.83 46.78Q72.76 45.17 73.5 43.93Q74.25 42.69 74.25 41.94Q74.25 40.83 72.85 40.33Q71.46 39.83 69.22 39.77Q68.11 42.62 67.55 43.99Q66.99 45.35 66.5 46.59Q65.5 46.59 65.81 45.85Z M83.55 58Q81.25 58 80.32 56.67Q79.39 55.33 79.39 53.6Q79.39 52.67 79.61 51.71Q79.83 50.75 80.14 49.94L84.29 39.34Q84.48 38.84 84.48 38.47Q84.48 37.85 84.17 37.39Q83.86 36.92 83.73 36.73L87.14 36.61Q88.07 36.55 88.47 36.83Q88.88 37.11 88.88 37.48Q88.88 37.85 88.44 38.84Q87.82 40.33 86.77 42.56Q85.72 44.79 84.69 47.15Q83.67 49.51 82.96 51.55Q82.24 53.6 82.24 54.71Q82.24 55.52 82.65 56.08Q83.05 56.64 84.04 56.64Q85.34 56.64 86.61 55.61Q87.89 54.59 89 52.98Q90.12 51.37 91.08 49.51Q92.04 47.65 92.72 46.03Q93.47 46.03 93.47 46.59Q92.85 48.14 91.85 50.13Q90.86 52.11 89.59 53.88Q88.32 55.64 86.8 56.82Q85.28 58 83.55 58ZM89.06 32.77Q88.26 32.77 87.67 32.15Q87.08 31.53 87.08 30.66Q87.08 29.6 87.95 28.77Q88.82 27.93 89.87 27.93Q90.74 27.93 91.36 28.49Q91.98 29.05 91.98 29.91Q91.98 31.03 91.11 31.9Q90.24 32.77 89.06 32.77Z M105.56 25.26Q104.75 26.44 103.76 28.24Q102.77 30.04 101.93 31.71Q101.09 33.39 100.66 34.25H106.36Q106.36 34.5 106.14 35.06Q105.93 35.62 105.31 35.87H99.91Q99.17 37.54 98.21 39.9Q97.25 42.25 96.35 44.79Q95.45 47.34 94.86 49.54Q94.27 51.74 94.27 53.1Q94.27 54.96 94.77 55.86Q95.26 56.76 96.57 56.76Q98.24 56.76 99.79 55.12Q101.34 53.47 102.73 50.99Q104.13 48.51 105.18 46.03Q105.93 46.03 105.93 46.59Q105.25 48.27 104.25 50.25Q103.26 52.23 101.99 54.06Q100.72 55.89 99.14 57.04Q97.56 58.19 95.64 58.19Q93.03 58.19 92.1 56.73Q91.17 55.27 91.17 52.98Q91.17 51.3 91.79 48.92Q92.41 46.53 93.31 43.99Q94.21 41.45 95.08 39.24Q95.95 37.04 96.44 35.87H92.47Q92.47 35.37 92.91 34.81Q93.34 34.25 93.84 34.25H97.12Q97.62 33.26 98.27 31.77Q98.92 30.29 100.04 28.49Q100.97 27 102.42 26.13Q103.88 25.26 105.56 25.26Z M99.17 58.5Q101.77 53.16 104.59 47.3Q107.42 41.45 110.39 35.49Q113.37 29.54 116.28 24.15Q117.34 22.29 118.23 21.23Q119.13 20.18 120.62 20.18Q121.18 20.18 121.92 20.37Q122.67 20.55 123.35 20.43Q122.54 21.3 121.15 23.47Q119.75 25.64 118.05 28.67Q116.34 31.71 114.45 35.22Q112.56 38.72 110.73 42.28Q108.9 45.85 107.35 48.95Q108.59 47.34 109.9 45.91Q111.2 44.48 112.44 43.43Q113.8 42.19 115.88 40.83Q117.96 39.46 120.03 38.47Q122.11 37.48 123.35 37.48Q123.78 37.48 123.97 37.54Q123.97 37.54 123.29 38.78Q122.61 40.02 121.58 41.94Q120.56 43.86 119.47 46.1Q118.39 48.33 117.58 50.34Q116.78 52.36 116.53 53.66Q116.34 54.65 116.34 55.33Q116.34 56.33 116.72 56.67Q117.09 57.01 117.52 57.01Q118.58 57.01 119.78 55.92Q120.99 54.84 122.17 53.16Q123.35 51.49 124.37 49.6Q125.4 47.71 126.02 46.03Q126.76 46.03 126.76 46.59Q126.08 48.27 125.06 50.28Q124.03 52.3 122.73 54.09Q121.43 55.89 119.88 57.07Q118.33 58.25 116.59 58.25Q115.35 58.25 114.05 57.38Q112.75 56.51 112.75 54.22Q112.75 53.54 112.87 52.76Q113 51.99 113.31 50.99Q113.68 49.75 114.55 48.23Q115.41 46.72 116.78 44.42Q117.4 43.37 117.4 42.75Q117.4 42 116.65 42Q116.03 42 114.98 42.62Q113.93 43.24 112.31 44.79Q110.76 46.28 108.47 49.13Q106.18 51.99 103.57 57.13Q103.14 57.94 102.61 57.97Q102.08 58 101.22 58.06Q100.66 58.12 100.1 58.16Q99.54 58.19 99.17 58.5Z" fill="currentColor" />
    <path
      d="M5 81 C45 73.5 88 77 132 67.5"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

const CREDITS: Array<{
  name: string;
  role: string;
  url: string;
  Logo: React.FC<{ className?: string }>;
  logoClass: string;
}> = [
  {
    name: 'OpenCode',
    role: 'Coding agent & design inspiration',
    url: 'https://opencode.ai',
    Logo: OpenCodeLogo,
    logoClass: 'h-6 w-6',
  },
  {
    name: 'DeepSeek',
    role: 'Reasoning models',
    url: 'https://www.deepseek.com',
    Logo: DeepSeekLogo,
    logoClass: 'h-6 w-6',
  },
  {
    name: 'NVIDIA',
    role: 'NIM inference & accelerated models',
    url: 'https://www.nvidia.com',
    Logo: NvidiaLogo,
    logoClass: 'h-5 w-auto',
  },
];

const CREDITS_NOTE: Array<{ label: string; url: string }> = [
  { label: 'GitHub', url: 'https://github.com/ZStudio-lab/Vesper' },
  { label: 'Source code', url: 'https://github.com/ZStudio-lab/Vesper/tree/main/source' },
  { label: 'Documentation', url: 'https://zstudio-lab.github.io/Vesper/support/' },
];

export const VesperAbout: React.FC<VesperAboutProps> = ({ appVersion }) => {
  const version = appVersion || '1.2.4';
  const website = 'https://zstudio-lab.github.io/Vesper/';

  return (
    <div className="flex flex-col items-center px-2 pb-4 pt-5 text-center select-text">
      <div className="font-mono-claude text-[12px] text-[var(--text-muted)]">Version {version}</div>
      <button
        type="button"
        onClick={() => openUrl('https://github.com/ZStudio-lab/Vesper/blob/main/LICENSE')}
        className="mt-1 text-[12px] text-[var(--text-secondary)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline"
      >
        Released under the GNU GPL v3.0 or later
      </button>

      <div className="mt-6 flex flex-col items-center gap-2.5">
        <VesperMark size={50} />
        <div className="font-serif-claude text-[32px] leading-none tracking-[-0.03em] text-[var(--text-primary)]">
          Vesper
        </div>
        <div className="font-mono-claude text-[10px] uppercase tracking-[0.22em] text-[var(--text-muted)]">
          Open-source AI workspace
        </div>
      </div>

      <div className="mt-6 max-w-[440px] space-y-1.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
        <p className="text-[var(--text-primary)]">Written by Zerith and the Vesper contributors.</p>
        <p>Inspired by the open-source community and the tools that came before it.</p>
        <p>First published in 2026</p>
        <button
          type="button"
          onClick={() => openUrl(website)}
          className="font-mono-claude text-[12px] text-[var(--text-secondary)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline"
        >
          zstudio-lab.github.io/Vesper
        </button>
      </div>

      <div className="mt-5 max-w-[460px] space-y-1.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
        <p>Vesper, the open-source AI workspace for Windows, Android, and the terminal.</p>
        <p>Free software under the GNU General Public License v3.0 or later. Free as in freedom.</p>
        <p className="text-[11px] text-[var(--text-muted)]">
          Typeset in Inter, JetBrains Mono, and Newsreader.
        </p>
        <button
          type="button"
          onClick={() => openUrl('https://github.com/ZStudio-lab/Vesper/blob/main/source/README.md')}
          className="text-[11.5px] text-[var(--text-secondary)] underline underline-offset-2 hover:text-[var(--text-primary)]"
        >
          Third-party notices &amp; build documentation
        </button>
      </div>

      <div className="mt-7 w-full max-w-[520px]">
        <div className="font-mono-claude text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]">
          Built with &amp; inspired by
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2.5">
          {CREDITS.map(({ name, role, url, Logo, logoClass }) => (
            <button
              key={name}
              type="button"
              onClick={() => openUrl(url)}
              title={`${name} — ${role}`}
              className="group flex flex-col items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-3.5 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
            >
              <span className="flex h-7 items-center justify-center text-[var(--text-primary)] opacity-90 transition-opacity group-hover:opacity-100">
                <Logo className={logoClass} />
              </span>
              <span className="text-[11.5px] font-semibold leading-none text-[var(--text-primary)]">
                {name}
              </span>
              <span className="text-[9.5px] leading-tight text-[var(--text-muted)]">{role}</span>
            </button>
          ))}
        </div>
      </div>

      <p className="mt-7 font-serif-claude text-[14px] italic text-[var(--text-secondary)]">
        Software is better when it&rsquo;s built in the open.
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono-claude text-[10px] text-[var(--text-secondary)]">
          GPL-3.0-or-later
        </span>
        {CREDITS_NOTE.map(({ label, url }) => (
          <button
            key={label}
            type="button"
            onClick={() => openUrl(url)}
            className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono-claude text-[10px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-6 text-[11px] text-[var(--text-muted)]">
        &copy; 2026 Zerith &middot; Vesper contributors
      </div>
      <ZerithSignature className="mt-1 h-[78px] w-[116px] text-[var(--text-secondary)] opacity-90" />
    </div>
  );
};

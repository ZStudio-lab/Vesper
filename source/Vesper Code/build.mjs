import esbuild from 'esbuild';

const electronStubPlugin = {
  name: 'electron-cli-stub',
  setup(build) {
    build.onResolve({ filter: /^electron$/ }, () => ({
      path: 'electron-stub',
      namespace: 'electron-stub',
    }));
    build.onLoad({ filter: /.*/, namespace: 'electron-stub' }, () => ({
      contents: `
        import os from 'os';
        import path from 'path';
        export const app = {
          getPath(name) {
            if (name === 'userData') {
              return process.platform === 'win32'
                ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'vesper-desktop')
                : path.join(os.homedir(), '.config', 'vesper-desktop');
            }
            return os.tmpdir();
          },
          getVersion() { return '1.0.0'; }
        };
        export default { app };
      `,
      loader: 'js',
    }));
  },
};

await esbuild.build({
  entryPoints: ['src/cli.tsx'],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  outfile: 'dist/vesper.mjs',
  packages: 'external',
  plugins: [electronStubPlugin],
  banner: {
    js: "#!/usr/bin/env node\nimport { createRequire } from 'module';\nconst require = createRequire(import.meta.url);\n",
  },
});

console.log('Built dist/vesper.mjs');

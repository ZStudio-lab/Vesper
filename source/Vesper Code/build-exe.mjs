// Builds a standalone Windows executable (dist/vesper.exe) with Bun's compiler.
// Run with: bun build-exe.mjs   (or: npm run build:exe)
import path from 'path';

function stubPlugin(name, contents) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const namespace = `stub-${name}`;
  return {
    name: `stub-${name}`,
    setup(build) {
      build.onResolve({ filter: new RegExp(`^${escaped}$`) }, () => ({
        path: name,
        namespace,
      }));
      build.onLoad({ filter: /.*/, namespace }, () => ({
        contents,
        loader: 'js',
      }));
    },
  };
}

// The CLI reuses Electron-side provider/config helpers; this mirrors the esbuild
// stub from build.mjs so they resolve to plain Node paths inside the EXE.
const electronPlugin = stubPlugin(
  'electron',
  `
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
      getVersion() { return '1.2.0'; }
    };
    export default { app };
  `
);

// Ink optionally imports react-devtools-core in development; it is not installed
// for the CLI and must not be required at runtime.
const devtoolsPlugin = stubPlugin(
  'react-devtools-core',
  `
    export default { initialize() {}, connectToDevTools() {} };
    export function initialize() {}
    export function connectToDevTools() {}
  `
);

const outfile = path.resolve('dist/vesper.exe');
// Windows executable icon: Vesper's logo from the shared resources directory.
// (resources/vesper-valid.ico is the real ICO container; resources/icon.ico is PNG data.)
const iconPath = path.resolve('../resources/vesper-valid.ico');
const result = await Bun.build({
  entrypoints: ['./src/cli.tsx'],
  compile: {
    outfile,
    windows: {
      icon: iconPath,
      title: 'Vesper Code',
      publisher: 'Vesper',
      version: '1.2.0.0',
      description: 'Vesper Code — Terminal AI coding agent powered by Vesper Cowork',
      copyright: 'Vesper',
    },
  },
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [electronPlugin, devtoolsPlugin],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
console.log(`Built ${path.relative(process.cwd(), outfile)}`);

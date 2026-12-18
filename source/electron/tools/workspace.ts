import { exec, execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  McpToolInfo,
  WorkspaceCommandResult,
  WorkspaceDirtyFile,
  WorkspaceNode,
  WorkspaceSnapshot,
} from '../../shared/types';

export const BUILTIN_WORKSPACE_SERVER = 'vesper-workspace';
export const BUILTIN_MEMORY_SERVER = 'vesper-memory';
export const BUILTIN_PLAN_SERVER = 'vesper-plan';

export const PLAN_TOOLS: McpToolInfo[] = [
  {
    serverName: BUILTIN_PLAN_SERVER,
    name: 'update_task_plan',
    description:
      'Create or update a concise step-by-step execution plan and verification checklist before coding edits or complex multi-criteria decisions.',
    inputSchema: {
      type: 'object',
      properties: {
        goal: { type: 'string', description: 'Short 1-sentence goal or decision summary' },
        steps: {
          type: 'array',
          description: 'Ordered checklist of 2-8 concrete steps',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              status: { type: 'string', enum: ['pending', 'in_progress', 'done', 'failed'] },
            },
            required: ['title', 'status'],
          },
        },
      },
      required: ['goal', 'steps'],
    },
  },
];

export const WORKSPACE_TOOLS: McpToolInfo[] = [
  {
    serverName: BUILTIN_WORKSPACE_SERVER,
    name: 'list_directory',
    description: 'List files and subdirectories inside the active local workspace folder.',
    inputSchema: {
      type: 'object',
      properties: {
        relativePath: {
          type: 'string',
          description: 'Relative subfolder path (leave empty for workspace root)',
        },
      },
    },
  },
  {
    serverName: BUILTIN_WORKSPACE_SERVER,
    name: 'glob_files',
    description:
      'Find file paths inside the workspace matching a substring or extension pattern (e.g. ".tsx", "components/", "package.json").',
    inputSchema: {
      type: 'object',
      properties: {
        pattern: {
          type: 'string',
          description: 'Case-insensitive path/filename pattern (supports * wildcards)',
        },
      },
      required: ['pattern'],
    },
  },
  {
    serverName: BUILTIN_WORKSPACE_SERVER,
    name: 'read_workspace_file',
    description:
      'Read a text file inside the active workspace folder, with optional 1-based startLine and endLine range.',
    inputSchema: {
      type: 'object',
      properties: {
        relativePath: { type: 'string', description: 'Path relative to workspace root' },
        startLine: { type: 'number', description: 'Optional 1-based start line' },
        endLine: { type: 'number', description: 'Optional 1-based end line (inclusive)' },
      },
      required: ['relativePath'],
    },
  },
  {
    serverName: BUILTIN_WORKSPACE_SERVER,
    name: 'write_workspace_file',
    description: 'Create or overwrite a file inside the active workspace folder.',
    inputSchema: {
      type: 'object',
      properties: {
        relativePath: { type: 'string', description: 'Path relative to workspace root' },
        content: { type: 'string', description: 'Full file content' },
      },
      required: ['relativePath', 'content'],
    },
  },
  {
    serverName: BUILTIN_WORKSPACE_SERVER,
    name: 'edit_workspace_file',
    description: 'Replace an exact unique text snippet inside an existing workspace file.',
    inputSchema: {
      type: 'object',
      properties: {
        relativePath: { type: 'string', description: 'Path relative to workspace root' },
        target: { type: 'string', description: 'Exact existing text to replace' },
        replacement: { type: 'string', description: 'Replacement text' },
      },
      required: ['relativePath', 'target', 'replacement'],
    },
  },
  {
    serverName: BUILTIN_WORKSPACE_SERVER,
    name: 'search_workspace',
    description: 'Search for a text query across files in the workspace folder.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Case-insensitive text to search for' },
        filePattern: {
          type: 'string',
          description: 'Optional filename/path filter (e.g. ".ts", "src/")',
        },
      },
      required: ['query'],
    },
  },
  {
    serverName: BUILTIN_WORKSPACE_SERVER,
    name: 'git_status',
    description: 'Check current Git branch and changed/untracked files in the workspace.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    serverName: BUILTIN_WORKSPACE_SERVER,
    name: 'git_diff',
    description: 'View Git unified diff for the workspace or a specific file.',
    inputSchema: {
      type: 'object',
      properties: {
        relativePath: { type: 'string', description: 'Optional file path relative to workspace root' },
      },
    },
  },
  {
    serverName: BUILTIN_WORKSPACE_SERVER,
    name: 'run_workspace_command',
    description: 'Run a terminal command inside the active workspace folder.',
    inputSchema: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Shell command to execute' },
      },
      required: ['command'],
    },
  },
];

export const MEMORY_TOOLS: McpToolInfo[] = [
  {
    serverName: BUILTIN_MEMORY_SERVER,
    name: 'save_memory',
    description:
      'Save a concise, durable fact or user preference to long-term Vesper memory across future conversations.',
    inputSchema: {
      type: 'object',
      properties: {
        fact: { type: 'string', description: 'Concise fact or preference to remember' },
      },
      required: ['fact'],
    },
  },
];

function isPathInside(root: string, target: string): boolean {
  const norm = (p: string) => (process.platform === 'win32' ? p.toLowerCase() : p);
  const r = norm(root);
  const t = norm(target);
  return t === r || t.startsWith(r.endsWith(path.sep) ? r : `${r}${path.sep}`);
}

function resolveSafePath(workspaceRoot: string, relativePath = ''): string {
  const rootAbs = path.resolve(workspaceRoot);
  let rootReal = rootAbs;
  try {
    rootReal = fs.realpathSync.native(rootAbs);
  } catch {
    // keep lexical root if it cannot be resolved
  }
  const target = path.resolve(rootReal, relativePath || '.');
  if (!isPathInside(rootReal, target)) {
    throw new Error('Access denied: path escapes selected workspace folder.');
  }

  // Resolve symlinks on the target (or its nearest existing ancestor) so a
  // symlink inside the workspace cannot point reads/writes outside the root.
  let existing = target;
  const tail: string[] = [];
  while (!fs.existsSync(existing)) {
    const parent = path.dirname(existing);
    if (parent === existing) break;
    tail.unshift(path.basename(existing));
    existing = parent;
  }
  let realExisting = existing;
  try {
    realExisting = fs.realpathSync.native(existing);
  } catch {
    // keep fallback path
  }
  const resolvedTarget = tail.length ? path.resolve(realExisting, ...tail) : realExisting;
  if (!isPathInside(rootReal, resolvedTarget)) {
    throw new Error('Access denied: path escapes selected workspace folder.');
  }
  return target;
}

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-electron',
  '.next',
  'target',
  '.turbo',
  '__pycache__',
]);

function execPromise(
  cmd: string,
  cwd: string,
  timeout = 45_000
): Promise<WorkspaceCommandResult> {
  const start = Date.now();
  return new Promise((resolve) => {
    exec(cmd, { cwd, timeout, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({
        exitCode: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
        stdout: (stdout || '').slice(0, 16_000),
        stderr: (stderr || (!stdout && err ? err.message : '')).slice(0, 8_000),
        durationMs: Date.now() - start,
      });
    });
  });
}

function execFilePromise(
  file: string,
  args: string[],
  cwd: string,
  timeout = 8_000
): Promise<WorkspaceCommandResult> {
  const start = Date.now();
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { cwd, timeout, maxBuffer: 2 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        resolve({
          exitCode: err ? (typeof (err as { code?: unknown }).code === 'number' ? Number((err as { code?: unknown }).code) : 1) : 0,
          stdout: (stdout || '').slice(0, 16_000),
          stderr: (stderr || (!stdout && err ? err.message : '')).slice(0, 8_000),
          durationMs: Date.now() - start,
        });
      }
    );
  });
}

function globToRegex(pattern: string): RegExp {
  const normalized = pattern.replace(/\\/g, '/').trim();
  const escaped = normalized
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(escaped, 'i');
}

function buildTree(root: string, dir: string, depth: number, budget: { count: number }): WorkspaceNode[] {
  if (depth > 3 || budget.count >= 220) return [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  entries.sort((a, b) => {
    if (a.isDirectory() && !b.isDirectory()) return -1;
    if (!a.isDirectory() && b.isDirectory()) return 1;
    return a.name.localeCompare(b.name);
  });

  const nodes: WorkspaceNode[] = [];
  for (const ent of entries) {
    if (budget.count >= 220) break;
    if (ent.isDirectory() && IGNORED_DIRS.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    const rel = path.relative(root, full).replace(/\\/g, '/');
    budget.count += 1;

    if (ent.isDirectory()) {
      nodes.push({
        name: ent.name,
        relativePath: rel,
        type: 'dir',
        children: depth < 3 ? buildTree(root, full, depth + 1, budget) : [],
      });
    } else {
      let size: number | undefined;
      try {
        size = fs.statSync(full).size;
      } catch {
        // ignore
      }
      nodes.push({
        name: ent.name,
        relativePath: rel,
        type: 'file',
        size,
      });
    }
  }
  return nodes;
}

export async function getWorkspaceSnapshot(workspaceRoot: string | null | undefined): Promise<WorkspaceSnapshot> {
  if (!workspaceRoot || !fs.existsSync(workspaceRoot)) {
    return { folder: null, gitBranch: null, dirtyFiles: [], tree: [] };
  }

  const tree = buildTree(workspaceRoot, workspaceRoot, 0, { count: 0 });
  let gitBranch: string | null = null;
  const dirtyFiles: WorkspaceDirtyFile[] = [];

  const gitRes = await execPromise('git status --porcelain=v1 -b', workspaceRoot, 5_000);
  if (gitRes.exitCode === 0 && gitRes.stdout.trim()) {
    const lines = gitRes.stdout.split(/\r?\n/).filter(Boolean);
    for (const line of lines) {
      if (line.startsWith('## ')) {
        gitBranch = line.slice(3).split('...')[0].trim() || null;
      } else if (line.length >= 4) {
        const status = line.slice(0, 2).trim() || 'M';
        const filePath = line.slice(3).trim().replace(/^"|"$/g, '');
        dirtyFiles.push({ path: filePath, status });
      }
    }
  }

  return { folder: workspaceRoot, gitBranch, dirtyFiles, tree };
}

export function readWorkspaceFileRaw(workspaceRoot: string, relativePath: string): string {
  const file = resolveSafePath(workspaceRoot, relativePath);
  const stat = fs.statSync(file);
  if (stat.size > 400_000) {
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(400_000);
      const bytes = fs.readSync(fd, buf, 0, buf.length, 0);
      return (
        buf.subarray(0, bytes).toString('utf-8') +
        '\n\n... (file truncated at 400 KB)'
      );
    } finally {
      fs.closeSync(fd);
    }
  }
  return fs.readFileSync(file, 'utf-8');
}

export async function getWorkspaceGitDiff(
  workspaceRoot: string,
  relativePath?: string
): Promise<string> {
  const safeRel = relativePath || '';
  const diffRes = await execFilePromise(
    'git',
    safeRel ? ['diff', '--', safeRel] : ['diff'],
    workspaceRoot,
    8_000
  );
  if (diffRes.stdout.trim()) return diffRes.stdout;

  // Fallback for staged or untracked file preview
  const staged = await execFilePromise(
    'git',
    safeRel ? ['diff', '--cached', '--', safeRel] : ['diff', '--cached'],
    workspaceRoot,
    8_000
  );
  if (staged.stdout.trim()) return staged.stdout;
  return '(No unstaged or staged diff for this target.)';
}

export async function runWorkspaceShell(
  workspaceRoot: string,
  command: string
): Promise<WorkspaceCommandResult> {
  return execPromise(command, workspaceRoot, 45_000);
}

/**
 * Compact pre-flight workspace manifest so smaller/cheaper models start with grounded project facts.
 */
export async function getWorkspaceContextManifest(workspaceRoot: string): Promise<string> {
  if (!workspaceRoot || !fs.existsSync(workspaceRoot)) return '';
  const parts: string[] = [];

  try {
    const entries = fs.readdirSync(workspaceRoot, { withFileTypes: true }).slice(0, 35);
    const list = entries.map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).join(', ');
    if (list) parts.push(`Top-level entries: ${list}`);
  } catch {
    // ignore
  }

  const pkgPath = path.join(workspaceRoot, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {
        name?: string;
        scripts?: Record<string, string>;
        dependencies?: Record<string, string>;
      };
      const scriptNames = pkg.scripts ? Object.keys(pkg.scripts).slice(0, 12).join(', ') : '';
      if (pkg.name) parts.push(`Package: ${pkg.name}`);
      if (scriptNames) parts.push(`npm scripts: ${scriptNames}`);
    } catch {
      // ignore malformed package.json
    }
  } else if (fs.existsSync(path.join(workspaceRoot, 'pyproject.toml'))) {
    parts.push('Project type: Python (pyproject.toml)');
  } else if (fs.existsSync(path.join(workspaceRoot, 'Cargo.toml'))) {
    parts.push('Project type: Rust (Cargo.toml)');
  } else if (fs.existsSync(path.join(workspaceRoot, 'go.mod'))) {
    parts.push('Project type: Go (go.mod)');
  }

  const snap = await getWorkspaceSnapshot(workspaceRoot);
  if (snap.gitBranch) {
    parts.push(`Git branch: ${snap.gitBranch}`);
  }
  if (snap.dirtyFiles.length > 0) {
    const summary = snap.dirtyFiles
      .slice(0, 12)
      .map((f) => `${f.status} ${f.path}`)
      .join(', ');
    parts.push(`Git dirty (${snap.dirtyFiles.length}): ${summary}`);
  }

  return parts.join('\n');
}

function findSimilarPaths(workspaceRoot: string, query: string): string[] {
  const base = path.basename(query).toLowerCase();
  const hits: string[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 5 || hits.length >= 6) return;
    let ents: fs.Dirent[];
    try {
      ents = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of ents) {
      if (hits.length >= 6) break;
      if (ent.isDirectory()) {
        if (!IGNORED_DIRS.has(ent.name)) walk(path.join(dir, ent.name), depth + 1);
      } else if (ent.name.toLowerCase().includes(base)) {
        hits.push(path.relative(workspaceRoot, path.join(dir, ent.name)).replace(/\\/g, '/'));
      }
    }
  };
  if (base) walk(workspaceRoot, 0);
  return hits;
}

export async function runWorkspaceTool(
  workspaceRoot: string,
  toolName: string,
  args: Record<string, unknown>
): Promise<{ result: string; isError: boolean }> {
  try {
    if (!workspaceRoot || !fs.existsSync(workspaceRoot)) {
      return {
        result: 'No workspace folder selected. Ask the user to select a folder first.',
        isError: true,
      };
    }

    if (toolName === 'list_directory') {
      const dir = resolveSafePath(workspaceRoot, String(args.relativePath || ''));
      const entries = fs.readdirSync(dir, { withFileTypes: true }).slice(0, 150);
      const lines = entries.map((e) => {
        if (e.isDirectory()) return `[DIR]  ${e.name}/`;
        const size = fs.statSync(path.join(dir, e.name)).size;
        return `[FILE] ${e.name} (${size} B)`;
      });
      return { result: lines.join('\n') || '(empty directory)', isError: false };
    }

    if (toolName === 'glob_files') {
      const pattern = String(args.pattern || '').trim();
      if (!pattern) return { result: 'Missing pattern.', isError: true };
      const re = globToRegex(pattern);
      const matches: string[] = [];
      const walk = (dir: string, depth: number) => {
        if (depth > 6 || matches.length >= 120) return;
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          if (matches.length >= 120) break;
          if (ent.isDirectory()) {
            if (!IGNORED_DIRS.has(ent.name)) walk(path.join(dir, ent.name), depth + 1);
          } else {
            const rel = path.relative(workspaceRoot, path.join(dir, ent.name)).replace(/\\/g, '/');
            if (re.test(rel)) matches.push(rel);
          }
        }
      };
      walk(workspaceRoot, 0);
      return {
        result: matches.join('\n') || `No files matched "${pattern}".`,
        isError: false,
      };
    }

    if (toolName === 'read_workspace_file') {
      const rel = String(args.relativePath || '');
      const file = resolveSafePath(workspaceRoot, rel);
      if (!fs.existsSync(file)) {
        const similar = findSimilarPaths(workspaceRoot, rel);
        return {
          result:
            `File not found: ${rel}.` +
            (similar.length ? ` Closest files: ${similar.join(', ')}` : ''),
          isError: true,
        };
      }
      const content = fs.readFileSync(file, 'utf-8');
      const lines = content.split(/\r?\n/);
      const start = Math.max(1, Number(args.startLine) || 1);
      const end = Math.min(lines.length, Number(args.endLine) || start + 499);
      const slice = lines.slice(start - 1, end);
      const numbered = slice.map((l, i) => `${start + i}: ${l}`).join('\n');
      const suffix =
        end < lines.length ? `\n... (${lines.length - end} more lines; total ${lines.length})` : '';
      return { result: numbered + suffix, isError: false };
    }

    if (toolName === 'write_workspace_file') {
      const file = resolveSafePath(workspaceRoot, String(args.relativePath || ''));
      const content = String(args.content ?? '');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content, 'utf-8');
      const lineCount = content.split(/\r?\n/).length;
      return { result: `Wrote ${args.relativePath} (${lineCount} lines).`, isError: false };
    }

    if (toolName === 'edit_workspace_file') {
      const rel = String(args.relativePath || '');
      const file = resolveSafePath(workspaceRoot, rel);
      if (!fs.existsSync(file)) {
        const similar = findSimilarPaths(workspaceRoot, rel);
        return {
          result:
            `File not found: ${rel}.` +
            (similar.length ? ` Closest files: ${similar.join(', ')}` : ''),
          isError: true,
        };
      }
      const existing = fs.readFileSync(file, 'utf-8');
      const target = String(args.target || '');
      const replacement = String(args.replacement ?? '');
      if (!target) {
        return { result: 'Target snippet cannot be empty.', isError: true };
      }

      // 1. Exact match
      const firstIdx = existing.indexOf(target);
      if (firstIdx !== -1) {
        if (existing.indexOf(target, firstIdx + 1) !== -1) {
          return {
            result: `Target snippet matched multiple locations in ${rel}. Include more surrounding context to make it unique.`,
            isError: true,
          };
        }
        const updated = existing.slice(0, firstIdx) + replacement + existing.slice(firstIdx + target.length);
        fs.writeFileSync(file, updated, 'utf-8');
        return {
          result: `Edited ${rel} (-${target.split(/\r?\n/).length} / +${replacement.split(/\r?\n/).length} lines).`,
          isError: false,
        };
      }

      // 2. CRLF/LF normalized recovery (critical on Windows)
      const useCrlf = existing.includes('\r\n');
      const normExisting = existing.replace(/\r\n/g, '\n');
      const normTarget = target.replace(/\r\n/g, '\n');
      const normReplacement = replacement.replace(/\r\n/g, '\n');
      const normIdx = normExisting.indexOf(normTarget);
      if (normIdx !== -1 && normExisting.indexOf(normTarget, normIdx + 1) === -1) {
        let updated =
          normExisting.slice(0, normIdx) +
          normReplacement +
          normExisting.slice(normIdx + normTarget.length);
        if (useCrlf) updated = updated.replace(/\n/g, '\r\n');
        fs.writeFileSync(file, updated, 'utf-8');
        return {
          result: `Edited ${rel} (normalized line endings; -${normTarget.split('\n').length} / +${normReplacement.split('\n').length} lines).`,
          isError: false,
        };
      }

      // 3. Diagnostic recovery: find closest matching line & return numbered context so even small models succeed on retry
      const fileLines = normExisting.split('\n');
      const anchor = normTarget
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l.length >= 4);
      let hint = '';
      if (anchor) {
        const hitLine = fileLines.findIndex((l) => l.includes(anchor));
        if (hitLine !== -1) {
          const from = Math.max(0, hitLine - 4);
          const to = Math.min(fileLines.length, hitLine + 10);
          const snippet = fileLines
            .slice(from, to)
            .map((l, idx) => `${from + idx + 1}: ${l}`)
            .join('\n');
          hint = `\nClosest section around line ${hitLine + 1}:\n${snippet}`;
        }
      }
      return {
        result: `Target snippet not found in ${rel}. Re-read the target lines and pass the exact text.${hint}`,
        isError: true,
      };
    }

    if (toolName === 'search_workspace') {
      const query = String(args.query || '').toLowerCase();
      if (!query) return { result: 'Missing search query.', isError: true };
      const fileFilter = args.filePattern ? String(args.filePattern).toLowerCase() : '';
      const hits: string[] = [];
      const walk = (dir: string, depth: number) => {
        if (depth > 6 || hits.length >= 80) return;
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          if (hits.length >= 80) break;
          if (ent.isDirectory()) {
            if (!IGNORED_DIRS.has(ent.name)) walk(path.join(dir, ent.name), depth + 1);
          } else {
            const full = path.join(dir, ent.name);
            const rel = path.relative(workspaceRoot, full).replace(/\\/g, '/');
            if (fileFilter && !rel.toLowerCase().includes(fileFilter)) continue;
            try {
              const stat = fs.statSync(full);
              if (stat.size > 350_000) continue;
              const text = fs.readFileSync(full, 'utf-8');
              const lines = text.split(/\r?\n/);
              for (let i = 0; i < lines.length; i++) {
                if (lines[i].toLowerCase().includes(query)) {
                  hits.push(`${rel}:${i + 1}: ${lines[i].trim().slice(0, 140)}`);
                  if (hits.length >= 80) break;
                }
              }
            } catch {
              // ignore binary/unreadable files
            }
          }
        }
      };
      walk(workspaceRoot, 0);
      return { result: hits.join('\n') || `No matches found for "${query}".`, isError: false };
    }

    if (toolName === 'git_status') {
      const res = await execPromise('git status --short --branch', workspaceRoot, 8_000);
      return {
        result: (res.stdout || res.stderr || 'Not a git repository.').trim(),
        isError: res.exitCode !== 0,
      };
    }

    if (toolName === 'git_diff') {
      const rel = args.relativePath ? String(args.relativePath) : undefined;
      const diff = await getWorkspaceGitDiff(workspaceRoot, rel);
      return { result: diff.slice(0, 16_000), isError: false };
    }

    if (toolName === 'run_workspace_command') {
      const cmd = String(args.command || '').trim();
      if (!cmd) return { result: 'Empty command.', isError: true };
      const res = await execPromise(cmd, workspaceRoot, 45_000);
      const out = [res.stdout, res.stderr].filter(Boolean).join('\n').slice(0, 14_000);
      if (res.exitCode !== 0) {
        return { result: `Exit ${res.exitCode}:\n${out || '(command failed)'}`, isError: true };
      }
      return { result: out || '(command exited 0 with no output)', isError: false };
    }

    return { result: `Unknown workspace tool: ${toolName}`, isError: true };
  } catch (err) {
    return { result: err instanceof Error ? err.message : String(err), isError: true };
  }
}

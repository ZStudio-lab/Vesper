import fs from 'fs';
import os from 'os';
import path from 'path';
import { McpToolInfo } from '../../shared/types';

export const BUILTIN_EXTRA_SERVER = 'vesper-code-extra';

export const EXTRA_CODE_TOOLS: McpToolInfo[] = [
  {
    serverName: BUILTIN_EXTRA_SERVER,
    name: 'glob_files',
    description:
      'Discover files across nested workspace directories matching a glob pattern (e.g. "**/*.ts", "src/**/*.tsx").',
    inputSchema: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Glob pattern like **/*.ts or *.json' },
        limit: { type: 'number', description: 'Max results (default 100)' },
      },
      required: ['pattern'],
    },
  },
  {
    serverName: BUILTIN_EXTRA_SERVER,
    name: 'move_file',
    description: 'Rename or move a file or directory within the workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        fromPath: { type: 'string', description: 'Source relative path' },
        toPath: { type: 'string', description: 'Destination relative path' },
      },
      required: ['fromPath', 'toPath'],
    },
  },
  {
    serverName: BUILTIN_EXTRA_SERVER,
    name: 'save_memory',
    description:
      'Save a durable project or user fact/convention to MEMORY.md so it persists across sessions.',
    inputSchema: {
      type: 'object',
      properties: {
        note: { type: 'string', description: 'Concise fact or convention to remember' },
        scope: { type: 'string', enum: ['project', 'user'], description: 'Memory scope (default project)' },
      },
      required: ['note'],
    },
  },
  {
    serverName: BUILTIN_EXTRA_SERVER,
    name: 'spawn_subagent',
    description:
      'Delegate an isolated research or verification subtask to a child agent with its own context window and return its summary.',
    inputSchema: {
      type: 'object',
      properties: {
        role: { type: 'string', description: 'Short role title e.g. "Codebase Researcher"' },
        prompt: { type: 'string', description: 'Clear task description and what to return' },
        readOnly: { type: 'boolean', description: 'Restrict subagent to read-only tools (default true)' },
      },
      required: ['role', 'prompt'],
    },
  },
];

function globToRegex(pattern: string): RegExp {
  const normalized = pattern.replace(/\\/g, '/').replace(/^\.\//, '');
  let regex = '^';
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized[i];
    if (c === '*' && normalized[i + 1] === '*') {
      if (normalized[i + 2] === '/') {
        regex += '(?:.*/)?';
        i += 2;
      } else {
        regex += '.*';
        i += 1;
      }
    } else if (c === '*') {
      regex += '[^/]*';
    } else if (c === '?') {
      regex += '[^/]';
    } else if ('.+^${}()|[]\\'.includes(c)) {
      regex += '\\' + c;
    } else {
      regex += c;
    }
  }
  regex += '$';
  return new RegExp(regex, 'i');
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'dist-electron', 'build', 'release', '.next']);

export function runGlobFiles(workspaceRoot: string, pattern: string, limit = 100): string[] {
  const re = globToRegex(pattern);
  const results: string[] = [];

  const walk = (dir: string) => {
    if (results.length >= limit) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= limit) break;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) {
          walk(path.join(dir, entry.name));
        }
      } else {
        const rel = path.relative(workspaceRoot, path.join(dir, entry.name)).replace(/\\/g, '/');
        if (re.test(rel)) {
          results.push(rel);
        }
      }
    }
  };

  walk(workspaceRoot);
  return results;
}

export function runMoveFile(
  workspaceRoot: string,
  fromPath: string,
  toPath: string
): { result: string; isError: boolean } {
  const root = path.resolve(workspaceRoot);
  const src = path.resolve(root, fromPath);
  const dst = path.resolve(root, toPath);
  if (!src.startsWith(root) || !dst.startsWith(root)) {
    return { result: 'Path escapes workspace root.', isError: true };
  }
  if (!fs.existsSync(src)) {
    return { result: `Source not found: ${fromPath}`, isError: true };
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.renameSync(src, dst);
  return { result: `Moved ${fromPath} -> ${toPath}`, isError: false };
}

export function getMemoryFilePaths(workspaceRoot: string): { projectMemory: string; userMemory: string } {
  return {
    projectMemory: path.join(workspaceRoot, '.vesper-code', 'MEMORY.md'),
    userMemory: path.join(os.homedir(), '.vesper-code', 'MEMORY.md'),
  };
}

export function saveMemoryNote(
  workspaceRoot: string,
  note: string,
  scope: 'project' | 'user' = 'project'
): string {
  const paths = getMemoryFilePaths(workspaceRoot);
  const target = scope === 'user' ? paths.userMemory : paths.projectMemory;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const existing = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '# Vesper Memory\n\n';
  const line = `- ${note.trim()}\n`;
  fs.writeFileSync(target, existing.endsWith('\n') ? `${existing}${line}` : `${existing}\n${line}`, 'utf8');
  return `Saved to ${target}`;
}

export function loadHierarchicalMemory(workspaceRoot: string): string {
  const parts: string[] = [];
  const candidates = [
    { label: 'User CLAUDE.md', path: path.join(os.homedir(), '.claude', 'CLAUDE.md') },
    { label: 'User MEMORY.md', path: path.join(os.homedir(), '.vesper-code', 'MEMORY.md') },
    { label: 'Project AGENTS.md', path: path.join(workspaceRoot, 'AGENTS.md') },
    { label: 'Project MEMORY.md', path: path.join(workspaceRoot, '.vesper-code', 'MEMORY.md') },
  ];
  for (const c of candidates) {
    if (fs.existsSync(c.path)) {
      try {
        const text = fs.readFileSync(c.path, 'utf8').trim();
        if (text) parts.push(`## ${c.label}\n${text.slice(0, 6000)}`);
      } catch {}
    }
  }
  return parts.join('\n\n');
}

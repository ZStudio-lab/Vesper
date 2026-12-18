import { app } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { McpServerConfig } from '../../shared/types';

export interface ClaudeHookEntry {
  matcher?: string;
  command: string;
  pluginRoot: string;
}

export interface ClaudePluginInfo {
  id: string;
  name: string;
  version?: string;
  description?: string;
  rootDir: string;
  commands: Array<{ name: string; fullName: string; filePath: string; content: string }>;
  skills: Array<{ name: string; content: string }>;
  agents: Array<{ name: string; content: string }>;
  mcpServers: McpServerConfig[];
  preToolHooks: ClaudeHookEntry[];
  postToolHooks: ClaudeHookEntry[];
}

function readTextSafe(filePath: string, maxChars = 12_000): string | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return null;
    return fs.readFileSync(filePath, 'utf-8').slice(0, maxChars).trim() || null;
  } catch {
    return null;
  }
}

function substitutePluginRoot(val: string, pluginRoot: string): string {
  return val.replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, pluginRoot);
}

interface RawClaudeMcpEntry {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  type?: string;
  transport?: string;
  headers?: Record<string, string>;
}

function parseMcpServersObject(
  servers: Record<string, RawClaudeMcpEntry> | undefined,
  pluginRoot?: string
): McpServerConfig[] {
  if (!servers || typeof servers !== 'object') return [];
  const sub = (s: string) => (pluginRoot ? substitutePluginRoot(s, pluginRoot) : s);
  const out: McpServerConfig[] = [];

  for (const [name, cfg] of Object.entries(servers)) {
    if (!cfg || typeof cfg !== 'object') continue;
    if (cfg.url) {
      const transport = cfg.type === 'sse' || cfg.transport === 'sse' ? 'sse' : 'http';
      const headers: Record<string, string> | undefined = cfg.headers
        ? Object.fromEntries(Object.entries(cfg.headers).map(([k, v]) => [k, sub(String(v))]))
        : undefined;
      out.push({
        name,
        transport,
        url: sub(cfg.url),
        headers,
        enabled: true,
      });
    } else if (cfg.command) {
      const env: Record<string, string> | undefined = cfg.env
        ? Object.fromEntries(Object.entries(cfg.env).map(([k, v]) => [k, sub(String(v))]))
        : undefined;
      out.push({
        name,
        transport: 'stdio',
        command: sub(cfg.command),
        args: Array.isArray(cfg.args) ? cfg.args.map((a) => sub(String(a))) : [],
        env,
        enabled: true,
      });
    }
  }
  return out;
}

function parseMcpJsonFile(filePath: string, pluginRoot?: string): McpServerConfig[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as {
      mcpServers?: Record<string, RawClaudeMcpEntry>;
    };
    return parseMcpServersObject(parsed?.mcpServers, pluginRoot);
  } catch {
    return [];
  }
}

function collectPluginDirs(workspaceFolder?: string | null): string[] {
  const dirs = new Set<string>();
  const homeClaude = path.join(os.homedir(), '.claude');

  const addIfPluginDir = (dir: string) => {
    if (
      fs.existsSync(path.join(dir, '.claude-plugin', 'plugin.json')) ||
      fs.existsSync(path.join(dir, 'plugin.json')) ||
      fs.existsSync(path.join(dir, '.mcp.json'))
    ) {
      dirs.add(path.resolve(dir));
    }
  };

  // 1. Check installed_plugins.json (Claude Code v1/v2 format)
  const installedJson = path.join(homeClaude, 'plugins', 'installed_plugins.json');
  if (fs.existsSync(installedJson)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(installedJson, 'utf-8')) as {
        plugins?: Record<string, Array<{ installPath?: string }> | { installPath?: string }>;
      };
      for (const entry of Object.values(parsed?.plugins || {})) {
        const list = Array.isArray(entry) ? entry : [entry];
        for (const item of list) {
          if (item?.installPath && fs.existsSync(item.installPath)) {
            dirs.add(path.resolve(item.installPath));
          }
        }
      }
    } catch {
      // Ignore malformed installed_plugins.json
    }
  }

  // 2. Scan standard plugin roots (~/.claude/plugins, <userData>/claude-plugins, <workspace>/.claude/plugins)
  let vesperPluginsDir = '';
  try {
    vesperPluginsDir = path.join(app.getPath('userData'), 'claude-plugins');
  } catch {
    vesperPluginsDir = '';
  }

  const scanRoots = [
    path.join(homeClaude, 'plugins'),
    path.join(homeClaude, 'plugins', 'cache'),
    ...(vesperPluginsDir ? [vesperPluginsDir] : []),
    ...(workspaceFolder ? [path.join(workspaceFolder, '.claude', 'plugins')] : []),
  ];

  for (const root of scanRoots) {
    if (!fs.existsSync(root)) continue;
    try {
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name === 'cache' || entry.name === 'marketplaces') continue;
        const candidate = path.join(root, entry.name);
        addIfPluginDir(candidate);
        // Handle nested org/plugin or plugin/version cache layout
        try {
          for (const sub of fs.readdirSync(candidate, { withFileTypes: true })) {
            if (sub.isDirectory()) addIfPluginDir(path.join(candidate, sub.name));
          }
        } catch {
          // Ignore
        }
      }
    } catch {
      // Ignore
    }
  }

  // 3. Workspace itself as a Claude plugin
  if (workspaceFolder) {
    addIfPluginDir(workspaceFolder);
  }

  return [...dirs];
}

function parseHooksFile(
  filePath: string,
  pluginRoot: string
): { pre: ClaudeHookEntry[]; post: ClaudeHookEntry[] } {
  const pre: ClaudeHookEntry[] = [];
  const post: ClaudeHookEntry[] = [];
  try {
    if (!fs.existsSync(filePath)) return { pre, post };
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as {
      hooks?: Record<string, Array<{ matcher?: string; hooks?: Array<{ type?: string; command?: string }> }>>;
      PreToolUse?: Array<{ matcher?: string; hooks?: Array<{ type?: string; command?: string }> }>;
      PostToolUse?: Array<{ matcher?: string; hooks?: Array<{ type?: string; command?: string }> }>;
    };
    const rootHooks = raw.hooks || raw;
    const collect = (
      arr: Array<{ matcher?: string; hooks?: Array<{ type?: string; command?: string }> }> | undefined,
      target: ClaudeHookEntry[]
    ) => {
      if (!Array.isArray(arr)) return;
      for (const block of arr) {
        for (const h of block.hooks || []) {
          if (h?.type === 'command' && h.command) {
            target.push({
              matcher: block.matcher,
              command: substitutePluginRoot(h.command, pluginRoot),
              pluginRoot,
            });
          }
        }
      }
    };
    collect(rootHooks?.PreToolUse, pre);
    collect(rootHooks?.PostToolUse, post);
  } catch {
    // Ignore malformed hooks.json
  }
  return { pre, post };
}

export function discoverClaudePlugins(workspaceFolder?: string | null): ClaudePluginInfo[] {
  const dirs = collectPluginDirs(workspaceFolder);
  const plugins: ClaudePluginInfo[] = [];

  for (const rootDir of dirs) {
    const manifestPath = fs.existsSync(path.join(rootDir, '.claude-plugin', 'plugin.json'))
      ? path.join(rootDir, '.claude-plugin', 'plugin.json')
      : path.join(rootDir, 'plugin.json');

    let manifest: {
      name?: string;
      version?: string;
      description?: string;
      mcpServers?: Record<string, RawClaudeMcpEntry>;
    } = {};
    if (fs.existsSync(manifestPath)) {
      try {
        manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
      } catch {
        manifest = {};
      }
    }

    const pluginName = manifest.name || path.basename(rootDir);

    // Skills
    const skills: ClaudePluginInfo['skills'] = [];
    const skillsDir = path.join(rootDir, 'skills');
    if (fs.existsSync(skillsDir)) {
      try {
        for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const txt = readTextSafe(path.join(skillsDir, entry.name, 'SKILL.md'), 5_000);
          if (txt) skills.push({ name: entry.name, content: substitutePluginRoot(txt, rootDir) });
        }
      } catch {
        // Ignore
      }
    }

    // Commands
    const commands: ClaudePluginInfo['commands'] = [];
    const cmdsDir = path.join(rootDir, 'commands');
    if (fs.existsSync(cmdsDir)) {
      try {
        for (const entry of fs.readdirSync(cmdsDir, { withFileTypes: true })) {
          if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
          const cmdName = path.basename(entry.name, '.md');
          const txt = readTextSafe(path.join(cmdsDir, entry.name), 8_000);
          if (txt) {
            commands.push({
              name: cmdName,
              fullName: `${pluginName}:${cmdName}`,
              filePath: path.join(cmdsDir, entry.name),
              content: substitutePluginRoot(txt, rootDir),
            });
          }
        }
      } catch {
        // Ignore
      }
    }

    // Agents
    const agents: ClaudePluginInfo['agents'] = [];
    const agentsDir = path.join(rootDir, 'agents');
    if (fs.existsSync(agentsDir)) {
      try {
        for (const entry of fs.readdirSync(agentsDir, { withFileTypes: true })) {
          if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
          const txt = readTextSafe(path.join(agentsDir, entry.name), 4_000);
          if (txt) {
            agents.push({
              name: path.basename(entry.name, '.md'),
              content: substitutePluginRoot(txt, rootDir),
            });
          }
        }
      } catch {
        // Ignore
      }
    }

    // MCP Servers (.mcp.json + manifest.mcpServers)
    const mcpServers = [
      ...parseMcpJsonFile(path.join(rootDir, '.mcp.json'), rootDir),
      ...parseMcpServersObject(manifest.mcpServers, rootDir),
    ];

    // Hooks
    const hooksParsed = parseHooksFile(path.join(rootDir, 'hooks', 'hooks.json'), rootDir);

    plugins.push({
      id: `${pluginName}@${rootDir}`,
      name: pluginName,
      version: manifest.version,
      description: manifest.description,
      rootDir,
      commands,
      skills,
      agents,
      mcpServers,
      preToolHooks: hooksParsed.pre,
      postToolHooks: hooksParsed.post,
    });
  }

  return plugins;
}

export interface ClaudeSlashCommandInfo {
  name: string;
  description?: string;
  source: string;
}

function describeMarkdownCommand(content: string): string {
  const trimmed = content.replace(/^\uFEFF/, '').trim();
  const fm = /^---\s*\r?\n([\s\S]*?)\r?\n---/.exec(trimmed);
  if (fm) {
    const m = /^description:\s*(.+)$/im.exec(fm[1]);
    if (m) return m[1].trim().replace(/^["']|["']$/g, '').slice(0, 140);
  }
  const body = fm ? trimmed.slice(fm[0].length).trim() : trimmed;
  const firstLine = body.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
  return firstLine.replace(/^#+\s*/, '').trim().slice(0, 140);
}

/** Lists user, workspace and plugin slash commands for composer autocomplete. */
export function listClaudeSlashCommands(workspaceFolder?: string | null): ClaudeSlashCommandInfo[] {
  const byName = new Map<string, ClaudeSlashCommandInfo>();
  const add = (info: ClaudeSlashCommandInfo) => {
    const key = info.name.toLowerCase();
    if (!key || byName.has(key)) return;
    byName.set(key, info);
  };

  const dirs: Array<[string | null, string]> = [
    [workspaceFolder ? path.join(workspaceFolder, '.claude', 'commands') : null, 'Workspace'],
    [path.join(os.homedir(), '.claude', 'commands'), 'User'],
  ];
  for (const [dir, source] of dirs) {
    if (!dir) continue;
    try {
      if (!fs.existsSync(dir)) continue;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isFile() || !/\.md$/i.test(entry.name)) continue;
        const name = entry.name
          .replace(/\.md$/i, '')
          .toLowerCase()
          .replace(/[^a-z0-9:_-]/g, '-');
        if (!name) continue;
        const txt = readTextSafe(path.join(dir, entry.name), 12_000) || '';
        add({ name, description: describeMarkdownCommand(txt), source });
      }
    } catch {
      // ignore unreadable command directory
    }
  }

  for (const plugin of discoverClaudePlugins(workspaceFolder)) {
    for (const cmd of plugin.commands) {
      add({
        name: cmd.fullName,
        description: describeMarkdownCommand(cmd.content),
        source: plugin.name,
      });
    }
  }

  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function expandClaudeSlashCommand(
  userPrompt: string,
  workspaceFolder?: string | null
): string {
  const trimmed = userPrompt.trim();
  if (!trimmed.startsWith('/')) return userPrompt;
  const firstSpace = trimmed.search(/\s/);
  const cmdToken = (firstSpace === -1 ? trimmed : trimmed.slice(0, firstSpace)).slice(1).toLowerCase();
  const argsText = firstSpace === -1 ? '' : trimmed.slice(firstSpace + 1).trim();
  if (!cmdToken || !/^[a-z0-9:_-]+$/.test(cmdToken)) return userPrompt;

  // Check ~/.claude/commands and <workspace>/.claude/commands as well as all plugin commands
  const homeCmds = path.join(os.homedir(), '.claude', 'commands');
  const wsCmds = workspaceFolder ? path.join(workspaceFolder, '.claude', 'commands') : null;
  for (const dir of [wsCmds, homeCmds]) {
    if (!dir) continue;
    const candidate = path.join(dir, `${cmdToken}.md`);
    const txt = readTextSafe(candidate, 12_000);
    if (txt) {
      return txt.replace(/\$ARGUMENTS/g, argsText) + (argsText && !txt.includes('$ARGUMENTS') ? `\n\nArguments: ${argsText}` : '');
    }
  }

  const plugins = discoverClaudePlugins(workspaceFolder);
  for (const p of plugins) {
    const match = p.commands.find(
      (c) => c.fullName.toLowerCase() === cmdToken || c.name.toLowerCase() === cmdToken
    );
    if (match) {
      return (
        match.content.replace(/\$ARGUMENTS/g, argsText) +
        (argsText && !match.content.includes('$ARGUMENTS') ? `\n\nArguments: ${argsText}` : '')
      );
    }
  }

  return userPrompt;
}

export async function runClaudeToolHooks(
  hooks: ClaudeHookEntry[],
  toolName: string,
  args: Record<string, unknown>,
  hookEvent: 'PreToolUse' | 'PostToolUse'
): Promise<{ blocked?: boolean; message?: string }> {
  for (const h of hooks) {
    if (h.matcher) {
      try {
        if (!new RegExp(h.matcher, 'i').test(toolName)) continue;
      } catch {
        if (h.matcher !== toolName && h.matcher !== '*') continue;
      }
    }
    const payload = JSON.stringify({
      hook_event_name: hookEvent,
      tool_name: toolName,
      tool_input: args,
    });
    const res = await new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
      const child = execFile(
        process.platform === 'win32' ? 'cmd.exe' : '/bin/sh',
        process.platform === 'win32' ? ['/d', '/s', '/c', h.command] : ['-c', h.command],
        {
          cwd: h.pluginRoot,
          env: { ...process.env, CLAUDE_PLUGIN_ROOT: h.pluginRoot },
          timeout: 15_000,
          windowsHide: true,
        },
        (err, stdout, stderr) => {
          const code =
            err && typeof (err as { code?: number }).code === 'number'
              ? (err as { code: number }).code
              : err
                ? 1
                : 0;
          resolve({ code, stdout: stdout || '', stderr: stderr || '' });
        }
      );
      child.stdin?.write(payload);
      child.stdin?.end();
    });

    // Claude Code hook convention: exit code 2 blocks tool execution
    if (res.code === 2) {
      return { blocked: true, message: res.stderr.trim() || res.stdout.trim() || 'Blocked by Claude plugin hook.' };
    }
  }
  return {};
}

/**
 * Loads CLAUDE.md instructions, .claude/skills, and all installed Claude plugins.
 */
export function loadClaudeInstructions(workspaceFolder?: string | null): string {
  const sections: string[] = [];
  const homeClaude = path.join(os.homedir(), '.claude');

  const mdCandidates = [
    path.join(homeClaude, 'CLAUDE.md'),
    ...(workspaceFolder
      ? [
          path.join(workspaceFolder, 'CLAUDE.md'),
          path.join(workspaceFolder, 'CLAUDE.local.md'),
          path.join(workspaceFolder, '.claude', 'CLAUDE.md'),
        ]
      : []),
  ];

  for (const p of mdCandidates) {
    const content = readTextSafe(p, 10_000);
    if (content) {
      sections.push(`<claude_instructions source="${path.basename(p)}">\n${content}\n</claude_instructions>`);
    }
  }

  const skillRoots = [
    path.join(homeClaude, 'skills'),
    ...(workspaceFolder ? [path.join(workspaceFolder, '.claude', 'skills')] : []),
  ];
  const skillSummaries: string[] = [];
  for (const root of skillRoots) {
    if (!fs.existsSync(root)) continue;
    try {
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const skillMd = path.join(root, entry.name, 'SKILL.md');
        const txt = readTextSafe(skillMd, 4_000);
        if (txt) {
          skillSummaries.push(`### Skill: ${entry.name}\n${txt}`);
        }
      }
    } catch {
      // Ignore
    }
  }

  const plugins = discoverClaudePlugins(workspaceFolder);
  for (const p of plugins) {
    for (const s of p.skills) {
      skillSummaries.push(`### Plugin Skill (${p.name}:${s.name})\n${s.content}`);
    }
    for (const a of p.agents) {
      skillSummaries.push(`### Plugin Agent (${p.name}:${a.name})\n${a.content}`);
    }
  }

  if (skillSummaries.length > 0) {
    sections.push(`<claude_skills>\n${skillSummaries.join('\n\n').slice(0, 20_000)}\n</claude_skills>`);
  }

  return sections.join('\n\n');
}

/**
 * Discovers MCP servers from claude_desktop_config.json, .mcp.json, and all Claude plugins.
 */
export function discoverClaudeMcpConfigs(workspaceFolder?: string | null): McpServerConfig[] {
  const candidates = [
    path.join(app.getPath('appData'), 'Claude', 'claude_desktop_config.json'),
    path.join(os.homedir(), '.claude.json'),
    ...(workspaceFolder ? [path.join(workspaceFolder, '.mcp.json')] : []),
  ];

  const byName = new Map<string, McpServerConfig>();
  for (const p of candidates) {
    for (const srv of parseMcpJsonFile(p)) {
      byName.set(srv.name, srv);
    }
  }

  for (const plugin of discoverClaudePlugins(workspaceFolder)) {
    for (const srv of plugin.mcpServers) {
      byName.set(srv.name, srv);
    }
  }

  return [...byName.values()];
}

export interface OnlineClaudePluginEntry {
  id: string;
  name: string;
  description: string;
  category: 'connector' | 'skill';
  author: string;
  repo: string;
  subPath?: string;
  fallbackMcp?: {
    command: string;
    args: string[];
    envKeys?: string[];
  };
}

const CURATED_CLAUDE_PLUGINS: OnlineClaudePluginEntry[] = [
  { id: 'github', name: 'GitHub', description: 'Connect your GitHub account for repos, PRs, and issues', category: 'connector', author: 'Anthropic', repo: 'anthropics/claude-plugins-official', subPath: 'plugins/github', fallbackMcp: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'], envKeys: ['GITHUB_PERSONAL_ACCESS_TOKEN'] } },
  { id: 'playwright', name: 'Playwright', description: 'Browser automation, testing, and live DOM inspection skill', category: 'skill', author: 'Microsoft', repo: 'anthropics/claude-plugins-official', subPath: 'plugins/playwright', fallbackMcp: { command: 'npx', args: ['-y', '@playwright/mcp@latest'] } },
  { id: 'context7', name: 'Context7', description: 'Up-to-date library documentation lookup for coding', category: 'skill', author: 'Upstash', repo: 'anthropics/claude-plugins-official', subPath: 'plugins/context7', fallbackMcp: { command: 'npx', args: ['-y', '@upstash/context7-mcp@latest'] } },
  { id: 'notion', name: 'Notion', description: 'Connect your Notion workspace to search, update, and publish', category: 'connector', author: 'Notion', repo: 'anthropics/claude-plugins-official', subPath: 'plugins/notion', fallbackMcp: { command: 'npx', args: ['-y', '@notionhq/notion-mcp-server'], envKeys: ['NOTION_TOKEN'] } },
  { id: 'slack', name: 'Slack', description: 'Send messages, create canvases, and fetch Slack data', category: 'connector', author: 'Slack', repo: 'anthropics/claude-plugins-official', subPath: 'plugins/slack', fallbackMcp: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-slack'], envKeys: ['SLACK_BOT_TOKEN', 'SLACK_TEAM_ID'] } },
  { id: 'figma', name: 'Figma', description: 'Generate diagrams and better code from Figma context', category: 'connector', author: 'Figma', repo: 'anthropics/claude-plugins-official', subPath: 'plugins/figma', fallbackMcp: { command: 'npx', args: ['-y', 'figma-developer-mcp', '--stdio'], envKeys: ['FIGMA_API_KEY'] } },
  { id: 'google-drive', name: 'Google Drive', description: 'Search, read, and upload files instantly', category: 'connector', author: 'Google', repo: 'anthropics/claude-plugins-official', subPath: 'plugins/gdrive' },
  { id: 'gmail', name: 'Gmail', description: 'Draft replies, summarize threads, & search your inbox', category: 'connector', author: 'Google', repo: 'anthropics/claude-plugins-official', subPath: 'plugins/gmail' },
  { id: 'google-calendar', name: 'Google Calendar', description: 'Manage your schedule and coordinate meetings effortlessly', category: 'connector', author: 'Google', repo: 'anthropics/claude-plugins-official', subPath: 'plugins/gcalendar' },
  { id: 'microsoft-365', name: 'Microsoft 365', description: 'Connect your Outlook mail, calendar, and files to Vesper', category: 'connector', author: 'Anthropic', repo: 'anthropics/claude-plugins-official', subPath: 'plugins/m365' },
  { id: 'google-sheets', name: 'Google Sheets', description: 'Read, analyze, and update your spreadsheets', category: 'connector', author: 'Google', repo: 'anthropics/claude-plugins-official', subPath: 'plugins/gsheets' },
  { id: 'canva', name: 'Canva', description: 'Search, create, autofill, and export Canva designs', category: 'connector', author: 'Canva', repo: 'anthropics/claude-plugins-official', subPath: 'plugins/canva' },
  { id: 'google-docs', name: 'Google Docs', description: 'Edit, comment on, and summarize your documents', category: 'connector', author: 'Google', repo: 'anthropics/claude-plugins-official', subPath: 'plugins/gdocs' },
  { id: 'atlassian', name: 'Atlassian', description: 'Search, read, and update Jira, Confluence, and Loom', category: 'connector', author: 'Atlassian', repo: 'anthropics/claude-plugins-official', subPath: 'plugins/atlassian' },
  { id: 'frontend-design', name: 'Frontend Design', description: 'Production-grade UI & design system skill from Anthropic', category: 'skill', author: 'Anthropic', repo: 'anthropics/skills', subPath: 'skills/frontend-design' },
  { id: 'docx-skill', name: 'DOCX & Office Pro', description: 'Advanced Word, Excel, and PowerPoint formatting skills', category: 'skill', author: 'Anthropic', repo: 'anthropics/skills', subPath: 'skills/docx' },
];

export function extractRequiredEnvVars(configs: McpServerConfig[]): string[] {
  const vars = new Set<string>();
  const scan = (val?: string) => {
    if (!val) return;
    for (const m of val.matchAll(/\$\{([A-Z0-9_]+)\}/g)) {
      if (m[1] !== 'CLAUDE_PLUGIN_ROOT') vars.add(m[1]);
    }
  };
  for (const cfg of configs) {
    scan(cfg.command);
    scan(cfg.url);
    cfg.args?.forEach(scan);
    if (cfg.env) {
      for (const [k, v] of Object.entries(cfg.env)) {
        scan(v);
        if (!v || v === 'YOUR_TOKEN_HERE') vars.add(k);
      }
    }
    if (cfg.headers) Object.values(cfg.headers).forEach(scan);
  }
  return [...vars];
}

export function getFallbackMcpForPlugin(pluginId: string): McpServerConfig | null {
  const entry = CURATED_CLAUDE_PLUGINS.find((p) => p.id === pluginId);
  if (!entry?.fallbackMcp) return null;
  const env: Record<string, string> = {};
  for (const k of entry.fallbackMcp.envKeys || []) {
    env[k] = process.env[k] || `\${${k}}`;
  }
  return {
    name: entry.id,
    transport: 'stdio',
    command: entry.fallbackMcp.command,
    args: entry.fallbackMcp.args,
    ...(Object.keys(env).length ? { env } : {}),
    enabled: true,
  };
}

let cachedOnlineCatalog: { items: OnlineClaudePluginEntry[]; fetchedAt: number } | null = null;

export async function discoverOnlineClaudePlugins(): Promise<OnlineClaudePluginEntry[]> {
  if (cachedOnlineCatalog && Date.now() - cachedOnlineCatalog.fetchedAt < 15 * 60 * 1000) {
    return cachedOnlineCatalog.items;
  }

  const byId = new Map<string, OnlineClaudePluginEntry>(
    CURATED_CLAUDE_PLUGINS.map((p) => [p.id, p])
  );

  // Live discovery from Anthropic's official plugin & skills repositories on GitHub
  const sources = [
    { repo: 'anthropics/claude-plugins-official', apiPath: 'plugins', category: 'connector' as const },
    { repo: 'anthropics/skills', apiPath: 'skills', category: 'skill' as const },
  ];

  await Promise.allSettled(
    sources.map(async (src) => {
      const res = await fetch(`https://api.github.com/repos/${src.repo}/contents/${src.apiPath}`, {
        headers: { 'User-Agent': 'Vesper-Desktop' },
      });
      if (!res.ok) return;
      const entries = (await res.json()) as Array<{ name?: string; type?: string }>;
      if (!Array.isArray(entries)) return;
      for (const e of entries) {
        if (e.type !== 'dir' || !e.name) continue;
        const id = e.name.toLowerCase();
        if (byId.has(id)) continue;
        const pretty = e.name
          .split(/[-_]+/)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ');
        byId.set(id, {
          id,
          name: pretty,
          description: `Official ${src.category === 'skill' ? 'Anthropic skill' : 'Claude plugin'} from ${src.repo}`,
          category: src.category,
          author: 'Anthropic',
          repo: src.repo,
          subPath: `${src.apiPath}/${e.name}`,
        });
      }
    })
  );

  const items = [...byId.values()];
  cachedOnlineCatalog = { items, fetchedAt: Date.now() };
  return items;
}

const GITHUB_PLUGIN_MAX_ZIP_BYTES = 64 * 1024 * 1024;
const GITHUB_PLUGIN_MAX_ENTRIES = 20_000;

function isSafeGitHubSegment(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(value) && value !== '.' && value !== '..' && !value.includes('..');
}

function normalizePluginSubPath(subPath: string): string | null {
  const raw = subPath.replace(/\\/g, '/').trim();
  if (!raw || raw.startsWith('/') || /^[A-Za-z]:/.test(raw) || raw.includes('\0')) return null;
  const segments = raw.split('/').filter((s) => s.length > 0);
  if (!segments.length) return null;
  if (segments.some((s) => s === '.' || s === '..')) return null;
  return segments.join('/');
}

function assertZipEntriesSafe(zipPath: string): string | null {
  try {
    const stat = fs.statSync(zipPath);
    if (stat.size <= 0 || stat.size > GITHUB_PLUGIN_MAX_ZIP_BYTES) {
      return 'Downloaded archive is empty or too large.';
    }
    const buf = fs.readFileSync(zipPath);
    if (buf.length < 22) return 'Downloaded archive is invalid.';
    let eocdOffset = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
      if (buf.readUInt32LE(i) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) return 'Downloaded archive is invalid.';
    const cdCount = buf.readUInt16LE(eocdOffset + 10);
    if (cdCount > GITHUB_PLUGIN_MAX_ENTRIES) return 'Downloaded archive contains too many entries.';
    let cdOffset = buf.readUInt32LE(eocdOffset + 16);
    for (let i = 0; i < cdCount && cdOffset + 46 <= buf.length; i++) {
      if (buf.readUInt32LE(cdOffset) !== 0x02014b50) break;
      const nameLen = buf.readUInt16LE(cdOffset + 28);
      const extraLen = buf.readUInt16LE(cdOffset + 30);
      const commentLen = buf.readUInt16LE(cdOffset + 32);
      if (cdOffset + 46 + nameLen > buf.length) return 'Downloaded archive is malformed.';
      const name = buf.subarray(cdOffset + 46, cdOffset + 46 + nameLen).toString('utf-8');
      const normalized = name.replace(/\\/g, '/');
      if (
        normalized.includes('\0') ||
        normalized.startsWith('/') ||
        /^[A-Za-z]:/.test(normalized) ||
        normalized.split('/').some((seg) => seg === '..')
      ) {
        return 'Downloaded archive contains unsafe file paths.';
      }
      cdOffset += 46 + nameLen + extraLen + commentLen;
      if (cdOffset > buf.length) return 'Downloaded archive is malformed.';
    }
    return null;
  } catch {
    return 'Could not verify downloaded archive.';
  }
}

export async function installClaudePluginFromGithub(
  repoOrUrl: string,
  subPath?: string
): Promise<{ ok: boolean; pluginDir?: string; error?: string }> {
  try {
    if (typeof repoOrUrl !== 'string') {
      return { ok: false, error: 'Enter a valid GitHub repo (e.g. owner/repo or https://github.com/owner/repo).' };
    }
    const clean = repoOrUrl
      .trim()
      .replace(/^https?:\/\/github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/^\/+|\/+$/g, '');
    const parts = clean.split('/');
    if (parts.length !== 2 || !isSafeGitHubSegment(parts[0]) || !isSafeGitHubSegment(parts[1])) {
      return { ok: false, error: 'Enter a valid GitHub repo (e.g. owner/repo or https://github.com/owner/repo).' };
    }
    const ownerRepo = `${parts[0]}/${parts[1]}`;
    const repoName = parts[1];
    let safeSubPath: string | null = null;
    if (subPath !== undefined && subPath !== null && String(subPath).trim() !== '') {
      safeSubPath = normalizePluginSubPath(String(subPath));
      if (!safeSubPath) {
        return { ok: false, error: 'Invalid plugin subpath.' };
      }
    }
    const tmpDir = path.join(app.getPath('userData'), 'tmp-plugin-dl', `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const zipPath = path.join(tmpDir, 'plugin.zip');
    fs.mkdirSync(tmpDir, { recursive: true });

    try {
      let downloaded = false;
      for (const branch of ['main', 'master']) {
        const url = `https://github.com/${ownerRepo}/archive/refs/heads/${branch}.zip`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 90_000);
        try {
          const res = await fetch(url, {
            headers: { 'User-Agent': 'Vesper-Desktop' },
            redirect: 'follow',
            signal: controller.signal,
          });
          if (!res.ok || !res.body) continue;
          const contentLength = Number(res.headers.get('content-length') || '0');
          if (Number.isFinite(contentLength) && contentLength > GITHUB_PLUGIN_MAX_ZIP_BYTES) {
            return { ok: false, error: 'Repository archive is too large to install.' };
          }
          let written = 0;
          const limiter = new Transform({
            transform(chunk, _enc, cb) {
              written += chunk.length;
              if (written > GITHUB_PLUGIN_MAX_ZIP_BYTES) {
                cb(new Error('Repository archive is too large to install.'));
                return;
              }
              cb(null, chunk);
            },
          });
          await pipeline(
            Readable.fromWeb(res.body as unknown as import('stream/web').ReadableStream),
            limiter,
            fs.createWriteStream(zipPath)
          );
          downloaded = true;
          break;
        } finally {
          clearTimeout(timer);
        }
      }
      if (!downloaded) {
        return { ok: false, error: `Could not download repository ${ownerRepo}.` };
      }

      const zipSafetyError = assertZipEntriesSafe(zipPath);
      if (zipSafetyError) {
        return { ok: false, error: zipSafetyError };
      }

      await new Promise<void>((resolve, reject) => {
        const safeZip = zipPath.replace(/'/g, "''");
        const safeOut = tmpDir.replace(/'/g, "''");
        execFile(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-Command', `Expand-Archive -Path '${safeZip}' -DestinationPath '${safeOut}' -Force`],
          { windowsHide: true, timeout: 60_000 },
          (err) => (err ? reject(err) : resolve())
        );
      });

      const tmpReal = fs.realpathSync(tmpDir);
      const extractedRoot = fs
        .readdirSync(tmpDir, { withFileTypes: true })
        .find((d) => d.isDirectory() && d.name !== '..' && d.name !== '.')?.name;
      if (!extractedRoot) return { ok: false, error: 'Archive was empty.' };

      const rootFolder = path.join(tmpDir, extractedRoot);
      const rootReal = fs.realpathSync(rootFolder);
      if (rootReal !== tmpReal && !rootReal.startsWith(tmpReal + path.sep)) {
        return { ok: false, error: 'Archive extracted outside its temporary directory.' };
      }

      const srcFolder = safeSubPath ? path.join(rootReal, safeSubPath) : rootReal;
      if (!fs.existsSync(srcFolder) || !fs.statSync(srcFolder).isDirectory()) {
        return { ok: false, error: `Plugin subpath "${safeSubPath}" not found in ${ownerRepo}.` };
      }
      const srcReal = fs.realpathSync(srcFolder);
      if (srcReal !== rootReal && !srcReal.startsWith(rootReal + path.sep)) {
        return { ok: false, error: 'Plugin subpath resolves outside the extracted archive.' };
      }

      const rawDestName = safeSubPath ? path.posix.basename(safeSubPath) : repoName;
      const destName = isSafeGitHubSegment(rawDestName) ? rawDestName : `plugin-${Date.now()}`;
      const pluginsRoot = path.resolve(app.getPath('userData'), 'claude-plugins');
      const destDir = path.resolve(pluginsRoot, destName);
      if (destDir === pluginsRoot || !destDir.startsWith(pluginsRoot + path.sep)) {
        return { ok: false, error: 'Invalid plugin destination name.' };
      }
      fs.mkdirSync(pluginsRoot, { recursive: true });
      fs.cpSync(srcReal, destDir, { recursive: true, force: true });

      // Ensure .claude-plugin/plugin.json exists so standalone skills also register cleanly
      if (
        !fs.existsSync(path.join(destDir, '.claude-plugin', 'plugin.json')) &&
        !fs.existsSync(path.join(destDir, 'plugin.json'))
      ) {
        fs.mkdirSync(path.join(destDir, '.claude-plugin'), { recursive: true });
        fs.writeFileSync(
          path.join(destDir, '.claude-plugin', 'plugin.json'),
          JSON.stringify({ name: destName, version: '1.0.0', description: `Installed from ${ownerRepo}` }, null, 2)
        );
      }

      return { ok: true, pluginDir: destDir };
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

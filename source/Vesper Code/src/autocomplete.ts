import { ProviderConfig, ProviderId } from '../../shared/types';
import { listSessions, rankModelsForProvider } from './config';
import { runGlobFiles } from './toolsExtra';

export interface AutocompleteItem {
  label: string;
  description: string;
  insertText: string;
  executeOnEnter?: boolean;
}

export const SLASH_CATALOG: Array<{ cmd: string; desc: string; takesArg?: boolean }> = [
  { cmd: '/background', desc: 'Send a task to run in the background', takesArg: true },
  { cmd: '/batch', desc: 'Run parallel multi-file refactoring with subagents', takesArg: true },
  { cmd: '/branch', desc: 'Create a branch of the current conversation', takesArg: true },
  { cmd: '/btw', desc: 'Ask a quick side question without polluting history', takesArg: true },
  { cmd: '/clear', desc: 'Clear current conversation context and start fresh' },
  { cmd: '/code-review', desc: 'Run structured code review checks on changes' },
  { cmd: '/compact', desc: 'Compact/summarize conversation history to save context (optional focus text supported)' },
  { cmd: '/context', desc: 'Visualize how context window tokens are allocated' },
  { cmd: '/cost', desc: 'Show token usage and estimated session cost' },
  { cmd: '/debug', desc: 'Inspect runtime diagnostics and session paths' },
  { cmd: '/diff', desc: 'Inspect uncommitted working changes' },
  { cmd: '/doctor', desc: 'Diagnose installation, auth, environment, and config' },
  { cmd: '/effort', desc: 'Adjust reasoning/thinking depth (low, medium, high, max)', takesArg: true },
  { cmd: '/exit', desc: 'Exit Vesper Code cleanly' },
  { cmd: '/export', desc: 'Export the current session transcript to Markdown', takesArg: true },
  { cmd: '/feedback', desc: 'Submit feedback or bug reports' },
  { cmd: '/fork', desc: 'Fork execution into a separate session', takesArg: true },
  { cmd: '/help', desc: 'List available slash commands and shortcuts' },
  { cmd: '/init', desc: 'Generate a starter CLAUDE.md tailored to your project' },
  { cmd: '/key', desc: 'Save an API key to ~/.vesper-code/keys.json', takesArg: true },
  { cmd: '/keybindings', desc: 'Open or generate ~/.claude/keybindings.json' },
  { cmd: '/login', desc: 'Show the signed-in Vesper Code account' },
  { cmd: '/logout', desc: 'Sign out of Vesper Code and return to the login screen' },
  { cmd: '/loop', desc: 'Repeat a prompt on a timer interval', takesArg: true },
  { cmd: '/mcp', desc: 'List configured MCP servers and tools' },
  { cmd: '/memory', desc: 'View or save notes to MEMORY.md', takesArg: true },
  { cmd: '/model', desc: 'Switch the active model mid-session', takesArg: true },
  { cmd: '/models', desc: 'List provider models or check your account for model updates', takesArg: true },
  { cmd: '/permissions', desc: 'Switch permission mode (ask, auto-edits, plan, full-auto)', takesArg: true },
  { cmd: '/plan', desc: 'Toggle Plan Mode (read-only analysis before edits)' },
  { cmd: '/providers', desc: 'List all providers synced from your Vesper account' },
  { cmd: '/plugin', desc: 'List installed Claude plugins and extensions' },
  { cmd: '/reload-plugins', desc: 'Reload plugins and hooks without restarting' },
  { cmd: '/remote-control', desc: 'Manage remote control / desktop sync' },
  { cmd: '/rename', desc: 'Give the current session a human-readable name', takesArg: true },
  { cmd: '/resume', desc: 'Switch to another saved session', takesArg: true },
  { cmd: '/review', desc: 'Review uncommitted changes for bugs and regressions' },
  { cmd: '/rewind', desc: 'Rewind conversation turns and file edits to a checkpoint', takesArg: true },
  { cmd: '/schedule', desc: 'Manage recurring scheduled tasks' },
  { cmd: '/security-review', desc: 'Audit code and changes for security vulnerabilities' },
  { cmd: '/stats', desc: 'Show session token and usage statistics' },
  { cmd: '/status', desc: 'Show workspace, git branch, model, and CLAUDE.md status' },
  { cmd: '/tasks', desc: 'List running and completed background tasks' },
  { cmd: '/teleport', desc: 'Attach a cloud/desktop workflow into terminal' },
  { cmd: '/terminal-setup', desc: 'Configure terminal emulator for Shift+Enter and modifiers' },
];

export function getAutocompleteItems(opts: {
  input: string;
  workspaceRoot: string;
  providers: ProviderConfig[];
  activeProvider: ProviderConfig;
  keys: Partial<Record<ProviderId, string>>;
}): AutocompleteItem[] {
  const { input, workspaceRoot, providers, activeProvider, keys } = opts;
  if (!input) return [];

  // 1. @file mention scroll list
  const atMatch = input.match(/(?:^|\s)@([^\s]*)$/);
  if (atMatch) {
    const query = atMatch[1].toLowerCase();
    const files = runGlobFiles(workspaceRoot, '**/*', 200)
      .filter((f) => !query || f.toLowerCase().includes(query))
      .slice(0, 30);
    const prefix = input.slice(0, input.length - atMatch[1].length);
    return files.map((f) => ({
      label: `@${f}`,
      description: 'Attach file contents to prompt',
      insertText: `${prefix}${f} `,
      executeOnEnter: false,
    }));
  }

  if (!input.startsWith('/')) return [];

  // 2. Sub-command argument scroll lists (/model , /provider , /effort , /permissions , /resume )
  const spaceIdx = input.indexOf(' ');
  if (spaceIdx > 0) {
    const cmd = input.slice(0, spaceIdx).toLowerCase();
    const argQuery = input.slice(spaceIdx + 1).trim().toLowerCase();

    if (cmd === '/model') {
      const models = rankModelsForProvider(activeProvider.id, activeProvider.models);
      const defaultModel = models[0];
      const aliasFor = (m: any) => {
        const id = String(m?.id || '').toLowerCase();
        const name = String(m?.name || m?.shortName || '').toLowerCase();
        if (id.includes('opus') || name.includes('opus')) return 'opus';
        if (id.includes('sonnet') || name.includes('sonnet')) return 'sonnet';
        if (id.includes('haiku') || name.includes('haiku')) return 'haiku';
        if (id.includes('fable') || name.includes('fable')) return 'fable';
        if (id.includes('reasoner') || id.includes('deepseek-r1') || name.includes('reasoner')) return 'reasoner';
        const base = String(m?.shortName || m?.name || m?.id || '').trim();
        return base ? base.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-|-$/g, '').slice(0, 12) : 'model';
      };
      const pricingFor = (m: any): string => {
        const id = String(m?.id || '').toLowerCase();
        const name = String(m?.name || '').toLowerCase();
        if (id.includes('opus-4-6') || id.includes('opus-4.6') || name.includes('opus 4.6')) return '$5/$25 per Mtok';
        if (id.includes('opus-4-5') || id.includes('opus-4.5') || name.includes('opus 4.5')) return '$5/$25 per Mtok';
        if (id.includes('sonnet-4-6') || id.includes('sonnet-4.6') || name.includes('sonnet 4.6')) return '$3/$15 per Mtok';
        if (id.includes('sonnet-4-5') || id.includes('sonnet-4.5') || name.includes('sonnet 4.5')) return '$3/$15 per Mtok';
        if (id.includes('haiku-4-5') || id.includes('haiku-4.5') || name.includes('haiku 4.5')) return '$1/$5 per Mtok';
        if (id.includes('opus')) return '$5/$25 per Mtok';
        if (id.includes('sonnet')) return '$3/$15 per Mtok';
        if (id.includes('haiku')) return '$1/$5 per Mtok';
        return '';
      };
      const defaultOpt: AutocompleteItem = {
        label: 'default',
        description: `Use the default model (currently ${defaultModel?.name || defaultModel?.id || 'auto'})${pricingFor(defaultModel) ? ` · ${pricingFor(defaultModel)}` : ''}`,
        insertText: '/model default',
        executeOnEnter: true,
      };
      const items: AutocompleteItem[] = [
        ...((!argQuery || 'default'.includes(argQuery)) ? [defaultOpt] : []),
        ...models
          .filter((m) => {
            const alias = aliasFor(m);
            return !argQuery || alias.includes(argQuery) || m.id.toLowerCase().includes(argQuery) || (m.name || '').toLowerCase().includes(argQuery);
          })
          .map((m) => {
            const alias = aliasFor(m);
            const name = (m.name || m.id).trim();
            const tagline = (m.tagline || '').trim();
            const pricing = pricingFor(m);
            const detail = [name, tagline, pricing].filter(Boolean).join(' · ');
            return {
              label: alias,
              description: detail || name,
              insertText: `/model ${m.id}`,
              executeOnEnter: true,
            };
          }),
      ];
      return items;
    }

    if (cmd === '/models') {
      const items: AutocompleteItem[] = [
        {
          label: 'refresh',
          description: 'Check account providers and available models for changes',
          insertText: '/models refresh',
          executeOnEnter: true,
        },
        ...providers.map((p) => ({
          label: p.id,
          description: `${p.name} · ${p.models.length} model${p.models.length === 1 ? '' : 's'}`,
          insertText: `/models ${p.id}`,
          executeOnEnter: true,
        })),
      ];
      return items.filter(
        (x) =>
          !argQuery ||
          x.label.toLowerCase().includes(argQuery) ||
          x.description.toLowerCase().includes(argQuery)
      );
    }

    if (cmd === '/provider') {
      return providers
        .filter((p) => !argQuery || p.id.toLowerCase().includes(argQuery) || p.name.toLowerCase().includes(argQuery))
        .map((p) => ({
          label: p.id,
          description: `${p.name} · ${keys[p.id] || p.id === 'ollama' || p.requiresKey === false ? 'ready' : 'no key'}`,
          insertText: `/provider ${p.id}`,
          executeOnEnter: true,
        }));
    }

    if (cmd === '/effort') {
      return [
        { label: 'low', description: 'Fast responses · 2,048 thinking tokens', insertText: '/effort low', executeOnEnter: true },
        { label: 'medium', description: 'Balanced reasoning · 6,000 thinking tokens', insertText: '/effort medium', executeOnEnter: true },
        { label: 'high', description: 'Deep reasoning · 12,000 thinking tokens', insertText: '/effort high', executeOnEnter: true },
        { label: 'max', description: 'Maximum reasoning depth · 24,000 thinking tokens', insertText: '/effort max', executeOnEnter: true },
      ].filter((x) => !argQuery || x.label.includes(argQuery));
    }

    if (cmd === '/permissions') {
      return [
        { label: 'ask', description: 'Prompt before file edits and shell commands', insertText: '/permissions ask', executeOnEnter: true },
        { label: 'auto-edits', description: 'Auto-approve file edits; ask for shell commands', insertText: '/permissions auto-edits', executeOnEnter: true },
        { label: 'plan', description: 'Read-only analysis & planning mode', insertText: '/permissions plan', executeOnEnter: true },
        { label: 'full-auto', description: 'Auto-approve all edits and commands', insertText: '/permissions full-auto', executeOnEnter: true },
      ].filter((x) => !argQuery || x.label.includes(argQuery));
    }

    if (cmd === '/resume') {
      return listSessions(workspaceRoot)
        .filter((s) => !argQuery || (s.title || '').toLowerCase().includes(argQuery) || s.id.toLowerCase().includes(argQuery))
        .slice(0, 20)
        .map((s) => ({
          label: s.id.slice(0, 8),
          description: `${s.title || 'Untitled'} (${s.messages.length} msgs)`,
          insertText: `/resume ${s.id}`,
          executeOnEnter: true,
        }));
    }

    return [];
  }

  // 3. Root slash command scroll list (e.g. "/", "/co", "/mod")
  const q = input.toLowerCase();
  return SLASH_CATALOG.filter((c) => c.cmd.startsWith(q) || c.cmd.includes(q.slice(1))).map((c) => ({
    label: c.cmd,
    description: c.desc,
    insertText: c.takesArg ? `${c.cmd} ` : c.cmd,
    executeOnEnter: !c.takesArg,
  }));
}

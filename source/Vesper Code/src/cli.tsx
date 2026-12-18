import fs from 'fs';
import path from 'path';
import React from 'react';
import { render } from 'ink';
import { v4 as uuidv4 } from 'uuid';
import { ProviderId } from '../../shared/types';
import { App } from './App';
import { clearAccountData, resolveAccountSnapshot } from './account';
import { preparePromptInput, runAgentTurn } from './agent';
import { clearCliSession, CliAuthSession, runGitHubCliLogin, verifyCliSession } from './auth';
import { formatCliError, formatCliErrorText } from './errors';
import { CLI_VERSION } from './version';
import {
  findSession,
  loadClaudeSettingsFile,
  loadConfig,
  PermissionMode,
  resolveModelAlias,
} from './config';

type OutputFormat = 'text' | 'json' | 'stream-json';

function setTerminalTitle(title: string) {
  try {
    process.title = title;
    if (process.stdout.isTTY) process.stdout.write(`\x1b]0;${title}\x07`);
  } catch {}
}

function printHelp() {
  console.log(`
Vesper Code v${CLI_VERSION} - Terminal AI coding agent powered by Vesper Cowork

Usage:
  vesper [options] [prompt]
  vesper login                        Sign in with GitHub (same OAuth app as Vesper Desktop)
  vesper logout                       Sign out and remove the saved CLI session
  vesper whoami                       Show the signed-in GitHub account

Options:
  -p, --print                         Run a single prompt non-interactively and exit
  -c, --continue                      Continue the most recent session in this directory
  -r, --resume [idOrName]             Resume a specific session by ID/name (or latest)
  --provider <id>                     Override provider (any provider id synced to your Vesper account, e.g. anthropic, openai, gemini, xai, deepseek, groq, mistral, perplexity, openrouter, together, fireworks, cerebras, nvidia, ollama, custom-openai, custom-anthropic)
  --model <aliasOrId>                 Override model (sonnet, opus, haiku, or full model ID)
  --permission-mode <mode>            ask | auto-edits | plan | full-auto
  --allowedTools <tools>              Comma-separated list of allowed tools
  --disallowedTools <tools>           Comma-separated list of disallowed tools
  --system-prompt <text>              Override default system prompt
  --append-system-prompt <text>       Append extra instructions to system prompt
  --output-format <fmt>               text | json | stream-json (for -p mode)
  -y, --dangerously-skip-permissions  Auto-approve all tool calls
  -v, --version                       Show version
  -h, --help                          Show this help

Interactive Commands:
  /login, /logout, /help, /status, /context, /cost, /stats, /doctor, /debug, /diff,
  /review, /security-review, /init, /memory, /mcp, /plugin, /reload-plugins,
  /permissions, /model, /models, /provider, /key, /effort, /plan, /btw, /compact, /rename,
  /resume, /branch, /fork, /export, /rewind, /background, /tasks, /batch, /loop,
  /clear, /exit
`);
}

async function readPipedStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8').trim();
}

async function runPrintMode(opts: {
  prompt: string;
  workspaceRoot: string;
  overrideProvider?: ProviderId;
  overrideModel?: string;
  permissionMode: PermissionMode;
  allowedTools: string[];
  disallowedTools: string[];
  systemPromptOverride?: string;
  appendSystemPrompt?: string;
  outputFormat: OutputFormat;
  session: CliAuthSession;
}) {
  const snapshot = await resolveAccountSnapshot(opts.session, {
    signal: AbortSignal.timeout(15000),
  });
  const providers = snapshot.providers;
  const claudeFile = loadClaudeSettingsFile(opts.workspaceRoot);
  const keys = snapshot.keys;
  const config = loadConfig({
    providers,
    keys,
    defaultProviderId: snapshot.defaultProviderId,
    defaultModel: snapshot.defaultModel,
  });
  const providerId = opts.overrideProvider || config.providerId;
  const provider = providers.find((p) => p.id === providerId) || providers[0];
  const rawModel =
    opts.overrideModel ||
    (provider.id === 'anthropic' ? claudeFile.model || '' : '') ||
    (provider.id === config.providerId ? config.model : '');
  const model = resolveModelAlias(rawModel, provider);
  const apiKey =
    keys[provider.id] ||
    (provider.id === 'anthropic' ? claudeFile.apiKey || '' : '');

  if (!apiKey && provider.id !== 'ollama' && provider.requiresKey !== false) {
    console.error(
      `Error: No API key configured for ${provider.id}. Run "vesper" and use "/key ${provider.id} <key>" or set the environment variable.`
    );
    process.exit(1);
  }

  const expanded = preparePromptInput(opts.prompt, opts.workspaceRoot);
  const ctrl = new AbortController();
  const startAt = Date.now();
  const sessionId = uuidv4();
  let fullText = '';

  const res = await runAgentTurn({
    conversationId: sessionId,
    messages: [
      {
        id: uuidv4(),
        role: 'user',
        content: expanded,
        createdAt: Date.now(),
      },
    ],
    workspaceRoot: opts.workspaceRoot,
    provider,
    apiKey,
    model,
    permissionMode: opts.permissionMode,
    alwaysAllowedTools: new Set(),
    allowedTools: opts.allowedTools,
    disallowedTools: opts.disallowedTools,
    autoCompact: true,
    webSearchEnabled: true,
    thinkingEnabled: false,
    thinkingBudget: 4096,
    globalInstructions: snapshot.globalInstructions,
    systemPromptOverride: opts.systemPromptOverride,
    appendSystemPrompt: opts.appendSystemPrompt,
    signal: ctrl.signal,
    callbacks: {
      onThinkingDelta: (d) => {
        if (opts.outputFormat === 'stream-json') {
          process.stdout.write(JSON.stringify({ type: 'thinking', delta: d }) + '\n');
        }
      },
      onTextDelta: (d) => {
        fullText += d;
        if (opts.outputFormat === 'text') {
          process.stdout.write(d);
        } else if (opts.outputFormat === 'stream-json') {
          process.stdout.write(JSON.stringify({ type: 'text', delta: d }) + '\n');
        }
      },
      onToolCallStart: (tc) => {
        if (opts.outputFormat === 'stream-json') {
          process.stdout.write(JSON.stringify({ type: 'tool_start', tool: tc.toolName, args: tc.args }) + '\n');
        } else if (opts.outputFormat === 'text') {
          process.stderr.write(`[tool] ${tc.toolName}\n`);
        }
      },
      onToolCallUpdate: (tc) => {
        if (opts.outputFormat === 'stream-json' && tc.status !== 'running') {
          process.stdout.write(
            JSON.stringify({ type: 'tool_end', tool: tc.toolName, isError: tc.isError }) + '\n'
          );
        }
      },
      onPlanUpdate: () => {},
      onAskUser: async (req) => req.options[0] || '',
      onRequestApproval: async () => (opts.permissionMode === 'full-auto' ? 'allow' : 'deny'),
    },
  });

  if (opts.outputFormat === 'json') {
    process.stdout.write(
      JSON.stringify(
        {
          sessionId,
          provider: provider.id,
          model,
          durationMs: Date.now() - startAt,
          usage: res.usage,
          result: fullText,
        },
        null,
        2
      ) + '\n'
    );
  } else if (opts.outputFormat === 'stream-json') {
    process.stdout.write(
      JSON.stringify({
        type: 'result',
        sessionId,
        durationMs: Date.now() - startAt,
        usage: res.usage,
      }) + '\n'
    );
  } else {
    process.stdout.write('\n');
  }
}

async function runLoginCommand() {
  console.log('Vesper Code · GitHub sign-in');
  console.log('Opening GitHub in your default browser…');
  try {
    const session = await runGitHubCliLogin({
      onAuthUrl: (url) => {
        console.log('\nIf your browser does not open, visit this URL to finish signing in:');
        console.log(url);
      },
    });
    const who = session.user.displayName || session.user.email || 'GitHub user';
    const email = session.user.email && session.user.email !== who ? ` <${session.user.email}>` : '';
    console.log(`\nSigned in as ${who}${email}.`);
  } catch (err) {
    const info = formatCliError(err);
    console.error(`\nError: ${info.title}${info.detail && info.detail !== info.title ? ` - ${info.detail}` : ''}`);
    process.exit(1);
  }
}

async function runWhoamiCommand() {
  const session = await verifyCliSession();
  if (!session) {
    console.error('Not signed in. Run "vesper login" to sign in with GitHub.');
    process.exit(1);
  }
  const who = session.user.displayName || 'GitHub user';
  const email = session.user.email ? ` <${session.user.email}>` : '';
  console.log(`${who}${email}`);
}

async function main() {
  setTerminalTitle('✶ Vesper');
  const args = process.argv.slice(2);

  if (args[0] === 'login') {
    await runLoginCommand();
    return;
  }
  if (args[0] === 'logout') {
    clearCliSession();
    clearAccountData();
    console.log('Signed out of Vesper Code.');
    return;
  }
  if (args[0] === 'whoami') {
    await runWhoamiCommand();
    return;
  }

  let printMode = false;
  let resumeLatest = false;
  let resumeQuery: string | undefined;
  let permissionMode: PermissionMode | undefined;
  let overrideProvider: ProviderId | undefined;
  let overrideModel: string | undefined;
  let allowedTools: string[] = [];
  let disallowedTools: string[] = [];
  let systemPromptOverride: string | undefined;
  let appendSystemPrompt: string | undefined;
  let outputFormat: OutputFormat = 'text';
  const promptParts: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-h' || a === '--help') {
      printHelp();
      process.exit(0);
    } else if (a === '-v' || a === '--version') {
      console.log(`vesper-code ${CLI_VERSION}`);
      process.exit(0);
    } else if (a === '-p' || a === '--print') {
      printMode = true;
    } else if (a === '-c' || a === '--continue') {
      resumeLatest = true;
    } else if (a === '-r' || a === '--resume') {
      resumeLatest = true;
      if (args[i + 1] && !args[i + 1].startsWith('-')) {
        resumeQuery = args[++i];
      }
    } else if (a === '-y' || a === '--dangerously-skip-permissions') {
      permissionMode = 'full-auto';
    } else if (a === '--permission-mode' && args[i + 1]) {
      permissionMode = args[++i] as PermissionMode;
    } else if (a === '--provider' && args[i + 1]) {
      overrideProvider = args[++i] as ProviderId;
    } else if (a === '--model' && args[i + 1]) {
      overrideModel = args[++i];
    } else if (a === '--allowedTools' && args[i + 1]) {
      allowedTools = args[++i].split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a === '--disallowedTools' && args[i + 1]) {
      disallowedTools = args[++i].split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a === '--system-prompt' && args[i + 1]) {
      systemPromptOverride = args[++i];
    } else if (a === '--append-system-prompt' && args[i + 1]) {
      appendSystemPrompt = args[++i];
    } else if (a === '--output-format' && args[i + 1]) {
      outputFormat = args[++i] as OutputFormat;
    } else {
      promptParts.push(a);
    }
  }

  const workspaceRoot = path.resolve(process.cwd());
  const stdinText = await readPipedStdin();
  let prompt = promptParts.join(' ').trim();
  if (stdinText) {
    prompt = prompt
      ? `<stdin>\n${stdinText}\n</stdin>\n\n${prompt}`
      : stdinText;
  }

  if (printMode) {
    if (!prompt) {
      console.error('Error: --print requires a prompt (or piped stdin).');
      process.exit(1);
    }
    const session = await verifyCliSession();
    if (!session) {
      console.error('Error: Sign in required. Run "vesper login" (or start "vesper" and press Enter) to sign in with GitHub.');
      process.exit(1);
    }
    await runPrintMode({
      prompt,
      workspaceRoot,
      overrideProvider,
      overrideModel,
      permissionMode: permissionMode || 'auto-edits',
      allowedTools,
      disallowedTools,
      systemPromptOverride,
      appendSystemPrompt,
      outputFormat,
      session,
    });
    return;
  }

  const initialSessionId = resumeQuery
    ? findSession(resumeQuery, workspaceRoot)?.id
    : undefined;

  // Start the TUI at the top-left of a clean main screen with no stale shell
  // scrollback. Without this, the full-height frame is appended below the shell
  // prompt, pushing lines into scrollback and showing a scrollbar. This runs
  // before Ink mounts, so Ink's cursor bookkeeping starts in sync.
  try {
    if (process.stdout.isTTY) {
      process.stdout.write('\x1b[2J\x1b[3J\x1b[H');
    }
  } catch {}

  render(
    <App
      workspaceRoot={workspaceRoot}
      initialPrompt={prompt || undefined}
      resumeLatest={resumeLatest}
      initialSessionId={initialSessionId}
      overrideProvider={overrideProvider}
      overrideModel={overrideModel}
      overridePermissionMode={permissionMode}
      allowedTools={allowedTools}
      disallowedTools={disallowedTools}
      systemPromptOverride={systemPromptOverride}
      appendSystemPrompt={appendSystemPrompt}
    />
  );
}

main().catch((err) => {
  console.error(`Error: ${formatCliErrorText(err)}`);
  if (process.env.VESPER_DEBUG) console.error(err);
  process.exit(1);
});

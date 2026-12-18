import fs from 'fs';
import os from 'os';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { runProviderStream } from '../../electron/providers';
import { buildToolLookup } from '../../electron/providers/types';
import { ASK_USER_TOOLS, BUILTIN_ASK_SERVER } from '../../electron/tools/askUser';
import {
  discoverClaudePlugins,
  expandClaudeSlashCommand,
  loadClaudeInstructions,
  runClaudeToolHooks,
} from '../../electron/tools/claudeCompat';
import { compactMessagesIfNeeded } from '../../electron/tools/compaction';
import { BUILTIN_WEB_SERVER, runBuiltinWebTool, WEB_SEARCH_TOOLS } from '../../electron/tools/webSearch';
import {
  BUILTIN_PLAN_SERVER,
  BUILTIN_WORKSPACE_SERVER,
  getWorkspaceContextManifest,
  PLAN_TOOLS,
  runWorkspaceTool,
  WORKSPACE_TOOLS,
} from '../../electron/tools/workspace';
import { McpToolInfo, Message, MessageUsage, ProviderConfig, ProviderId, ToolCallRecord } from '../../shared/types';
import { CheckpointManager } from './checkpoints';
import { PermissionMode } from './config';
import {
  BUILTIN_EXTRA_SERVER,
  EXTRA_CODE_TOOLS,
  loadHierarchicalMemory,
  runGlobFiles,
  runMoveFile,
  saveMemoryNote,
} from './toolsExtra';

export interface ApprovalRequest {
  toolName: string;
  args: Record<string, unknown>;
}

export interface AskRequest {
  question: string;
  options: string[];
}

export interface PlanState {
  goal: string;
  steps: Array<{ title: string; status: 'pending' | 'in_progress' | 'done' | 'failed' }>;
}

export interface AgentTurnCallbacks {
  onThinkingDelta: (delta: string) => void;
  onTextDelta: (delta: string) => void;
  onToolCallStart: (tc: ToolCallRecord) => void;
  onToolCallUpdate: (tc: ToolCallRecord) => void;
  onPlanUpdate: (plan: PlanState) => void;
  onAskUser: (req: AskRequest) => Promise<string>;
  onRequestApproval: (req: ApprovalRequest) => Promise<'allow' | 'always' | 'deny'>;
}

const MUTATING_TOOLS = new Set([
  'write_file',
  'edit_file',
  'delete_file',
  'move_file',
  'run_command',
]);

const FILE_EDIT_TOOLS = new Set(['write_file', 'edit_file', 'delete_file', 'move_file']);

export function expandAtMentions(input: string, workspaceRoot: string): string {
  const matches = input.match(/@([a-zA-Z0-9_./\\-]+)/g);
  if (!matches) return input;

  const attached: string[] = [];
  for (const token of matches) {
    const rel = token.slice(1);
    const full = path.resolve(workspaceRoot, rel);
    if (!full.startsWith(path.resolve(workspaceRoot))) continue;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      try {
        const content = fs.readFileSync(full, 'utf8').slice(0, 24000);
        attached.push(`<attached_file path="${rel}">\n${content}\n</attached_file>`);
      } catch {}
    }
  }
  if (!attached.length) return input;
  return `${input}\n\n${attached.join('\n\n')}`;
}

export function buildSystemPromptContext(opts: {
  workspaceRoot: string;
  permissionMode: PermissionMode;
  manifest: string;
  claudeInstructions: string;
  hierarchicalMemory: string;
  globalInstructions?: string;
  systemPromptOverride?: string;
  appendSystemPrompt?: string;
}): string {
  if (opts.systemPromptOverride) {
    return [opts.systemPromptOverride, opts.appendSystemPrompt || ''].filter(Boolean).join('\n\n');
  }
  const parts = [
    `You are Vesper, a helpful, concise terminal AI assistant running inside ${os.platform()} (${opts.workspaceRoot}).`,
    `Active workspace: ${opts.workspaceRoot}.`,
    opts.permissionMode === 'plan'
      ? 'PLAN MODE IS ACTIVE: Do NOT attempt to write, edit, move, delete files or execute mutating shell commands. Inspect the codebase using read-only tools and present a clear, concrete implementation plan.'
      : 'Answer simply, naturally, and concisely like Vesper Desktop. For casual greetings, reply warmly in 1-2 sentences without listing all your tools. When editing code, inspect relevant files first, make minimal surgical edits (edit_file), and verify with build/tests when possible.',
    'Use update_task_plan for multi-step coding tasks so the user can track progress.',
    opts.manifest,
    opts.claudeInstructions,
    opts.hierarchicalMemory,
    opts.globalInstructions ? `User global instructions:\n${opts.globalInstructions}` : '',
    opts.appendSystemPrompt || '',
  ].filter(Boolean);
  return parts.join('\n\n');
}

export async function runAgentTurn(opts: {
  conversationId: string;
  messages: Message[];
  workspaceRoot: string;
  provider: ProviderConfig;
  apiKey: string;
  model: string;
  permissionMode: PermissionMode;
  alwaysAllowedTools: Set<string>;
  allowedTools?: string[];
  disallowedTools?: string[];
  autoCompact: boolean;
  webSearchEnabled: boolean;
  thinkingEnabled: boolean;
  thinkingBudget: number;
  globalInstructions?: string;
  systemPromptOverride?: string;
  appendSystemPrompt?: string;
  checkpointManager?: CheckpointManager;
  signal: AbortSignal;
  callbacks: AgentTurnCallbacks;
}): Promise<{
  usage?: MessageUsage;
  thinkingDurationMs?: number;
  compactedMessages?: Message[];
  compactedSavedTokens?: number;
}> {
  const {
    conversationId,
    workspaceRoot,
    provider,
    apiKey,
    model,
    permissionMode,
    alwaysAllowedTools,
    allowedTools = [],
    disallowedTools = [],
    autoCompact,
    webSearchEnabled,
    thinkingEnabled,
    thinkingBudget,
    globalInstructions,
    systemPromptOverride,
    appendSystemPrompt,
    checkpointManager,
    signal,
    callbacks,
  } = opts;

  let activeMessages = opts.messages;
  let compactedSavedTokens = 0;

  const effectivePid: ProviderId =
    provider.apiFormat === 'anthropic' ? 'custom-anthropic' : provider.id;

  if (autoCompact) {
    const compactRes = await compactMessagesIfNeeded({
      conversationId,
      messages: activeMessages,
      providerId: effectivePid,
      apiFormat: provider.apiFormat,
      apiKey,
      baseUrl: provider.baseUrl,
      model,
    });
    if (compactRes.didCompact) {
      activeMessages = compactRes.messages;
      compactedSavedTokens = compactRes.savedTokens;
    }
  }

  const disallowedSet = new Set(disallowedTools.map((t) => t.toLowerCase()));
  const allowedSet = new Set(allowedTools.map((t) => t.toLowerCase()));

  const allCandidateTools: McpToolInfo[] = [
    ...WORKSPACE_TOOLS,
    ...EXTRA_CODE_TOOLS,
    ...PLAN_TOOLS,
    ...ASK_USER_TOOLS,
    ...(webSearchEnabled ? WEB_SEARCH_TOOLS : []),
  ];

  const tools = allCandidateTools.filter((t) => {
    const lower = t.name.toLowerCase();
    if (disallowedSet.has(lower)) return false;
    if (permissionMode === 'plan' && MUTATING_TOOLS.has(t.name)) return false;
    if (allowedSet.size > 0 && !allowedSet.has(lower) && t.name !== 'update_task_plan') {
      return false;
    }
    return true;
  });

  const toolLookup = buildToolLookup(tools);
  const manifest = await getWorkspaceContextManifest(workspaceRoot);
  const claudeInstructions = loadClaudeInstructions(workspaceRoot);
  const hierarchicalMemory = loadHierarchicalMemory(workspaceRoot);
  const claudePlugins = discoverClaudePlugins(workspaceRoot);
  const preHooks = claudePlugins.flatMap((p) => p.preToolHooks || []);
  const postHooks = claudePlugins.flatMap((p) => p.postToolHooks || []);

  const systemPrompt = buildSystemPromptContext({
    workspaceRoot,
    permissionMode,
    manifest,
    claudeInstructions,
    hierarchicalMemory,
    globalInstructions,
    systemPromptOverride,
    appendSystemPrompt,
  });

  const result = await runProviderStream(effectivePid, {
    apiKey,
    baseUrl: provider.baseUrl,
    model,
    messages: activeMessages,
    systemPrompt,
    thinkingEnabled,
    thinkingBudget,
    tools,
    signal,
    callbacks: {
      onThinkingDelta: callbacks.onThinkingDelta,
      onTextDelta: callbacks.onTextDelta,
      onToolCallStart: callbacks.onToolCallStart,
      onToolCallUpdate: callbacks.onToolCallUpdate,
      executeTool: async (encodedName, args) => {
        const meta = toolLookup.get(encodedName);
        const rawName = meta?.name || encodedName;
        const serverName = meta?.serverName || BUILTIN_WORKSPACE_SERVER;

        if (disallowedSet.has(rawName.toLowerCase())) {
          return {
            result: `Tool "${rawName}" is disallowed by configuration.`,
            isError: true,
            denied: true,
            serverName,
            rawToolName: rawName,
          };
        }

        if (permissionMode === 'plan' && MUTATING_TOOLS.has(rawName)) {
          return {
            result: `Blocked: Plan Mode is active. Explain your planned edit/command instead of calling ${rawName}.`,
            isError: true,
            denied: true,
            serverName,
            rawToolName: rawName,
          };
        }

        if (serverName === BUILTIN_PLAN_SERVER && rawName === 'update_task_plan') {
          const goal = String(args.goal || 'Task plan');
          const steps = Array.isArray(args.steps)
            ? args.steps.map((s: Record<string, unknown>) => ({
                title: String(s.title || ''),
                status: (s.status as PlanState['steps'][number]['status']) || 'pending',
              }))
            : [];
          callbacks.onPlanUpdate({ goal, steps });
          return {
            result: `Plan updated (${steps.length} steps).`,
            isError: false,
            serverName,
            rawToolName: rawName,
          };
        }

        if (serverName === BUILTIN_ASK_SERVER && rawName === 'ask_user') {
          const question = String(args.question || 'Please choose:');
          const options = Array.isArray(args.options) ? args.options.map(String) : [];
          const answer = await callbacks.onAskUser({ question, options });
          return {
            result: answer,
            isError: false,
            serverName,
            rawToolName: rawName,
          };
        }

        if (serverName === BUILTIN_WEB_SERVER) {
          const webRes = await runBuiltinWebTool(rawName, args);
          return {
            result: webRes.result,
            isError: webRes.isError,
            serverName,
            rawToolName: rawName,
          };
        }

        if (serverName === BUILTIN_EXTRA_SERVER) {
          if (rawName === 'glob_files') {
            const matches = runGlobFiles(
              workspaceRoot,
              String(args.pattern || '**/*'),
              typeof args.limit === 'number' ? args.limit : 100
            );
            return {
              result: matches.length ? matches.join('\n') : '(no matching files)',
              isError: false,
              serverName,
              rawToolName: rawName,
            };
          }
          if (rawName === 'save_memory') {
            const msg = saveMemoryNote(
              workspaceRoot,
              String(args.note || ''),
              args.scope === 'user' ? 'user' : 'project'
            );
            return { result: msg, isError: false, serverName, rawToolName: rawName };
          }
          if (rawName === 'spawn_subagent') {
            const role = String(args.role || 'Subagent');
            const subPrompt = String(args.prompt || '');
            const readOnly = args.readOnly !== false;
            let subText = '';
            await runAgentTurn({
              conversationId: uuidv4(),
              messages: [{ id: uuidv4(), role: 'user', content: subPrompt, createdAt: Date.now() }],
              workspaceRoot,
              provider,
              apiKey,
              model,
              permissionMode: readOnly ? 'plan' : permissionMode,
              alwaysAllowedTools,
              disallowedTools: ['spawn_subagent'],
              autoCompact: false,
              webSearchEnabled,
              thinkingEnabled: false,
              thinkingBudget: 2048,
              systemPromptOverride: `You are subagent "${role}". Complete the assigned task concisely and return only verified findings.`,
              signal,
              callbacks: {
                onThinkingDelta: () => {},
                onTextDelta: (d) => {
                  subText += d;
                },
                onToolCallStart: () => {},
                onToolCallUpdate: () => {},
                onPlanUpdate: () => {},
                onAskUser: async () => 'Proceed with best judgement.',
                onRequestApproval: async () => (readOnly ? 'deny' : 'allow'),
              },
            });
            return {
              result: subText || '(subagent returned no output)',
              isError: false,
              serverName,
              rawToolName: rawName,
            };
          }
        }

        // PreToolUse hooks from Claude plugins
        const preHook = await runClaudeToolHooks(preHooks, rawName, args, 'PreToolUse');
        if (preHook.blocked) {
          return {
            result: `Blocked by hook: ${preHook.message || 'Denied'}`,
            isError: true,
            denied: true,
            serverName,
            rawToolName: rawName,
          };
        }

        // Permission check for mutating / shell tools
        const needsApproval =
          MUTATING_TOOLS.has(rawName) &&
          permissionMode !== 'full-auto' &&
          !(permissionMode === 'auto-edits' && FILE_EDIT_TOOLS.has(rawName)) &&
          !alwaysAllowedTools.has(rawName);

        if (needsApproval) {
          const decision = await callbacks.onRequestApproval({ toolName: rawName, args });
          if (decision === 'deny') {
            return {
              result: `User denied execution of ${rawName}.`,
              isError: true,
              denied: true,
              serverName,
              rawToolName: rawName,
            };
          }
          if (decision === 'always') {
            alwaysAllowedTools.add(rawName);
          }
        }

        // Snapshot file before edit/write/delete/move for /rewind & Esc+Esc
        if (checkpointManager && FILE_EDIT_TOOLS.has(rawName)) {
          const rel = String(args.relativePath || args.fromPath || '');
          if (rel) checkpointManager.recordFileBeforeEdit(workspaceRoot, rel);
          if (rawName === 'move_file' && args.toPath) {
            checkpointManager.recordFileBeforeEdit(workspaceRoot, String(args.toPath));
          }
        }

        if (serverName === BUILTIN_EXTRA_SERVER && rawName === 'move_file') {
          const mv = runMoveFile(workspaceRoot, String(args.fromPath || ''), String(args.toPath || ''));
          await runClaudeToolHooks(postHooks, rawName, args, 'PostToolUse');
          return {
            result: mv.result,
            isError: mv.isError,
            serverName,
            rawToolName: rawName,
          };
        }

        const wsRes = await runWorkspaceTool(workspaceRoot, rawName, args);
        await runClaudeToolHooks(postHooks, rawName, args, 'PostToolUse');
        return {
          result: wsRes.result,
          isError: wsRes.isError,
          serverName,
          rawToolName: rawName,
        };
      },
    },
  });

  return {
    usage: result.usage,
    thinkingDurationMs: result.thinkingDurationMs,
    compactedMessages: compactedSavedTokens > 0 ? activeMessages : undefined,
    compactedSavedTokens,
  };
}

export function preparePromptInput(rawInput: string, workspaceRoot: string): string {
  const cmdExpanded = expandClaudeSlashCommand(rawInput, workspaceRoot);
  return expandAtMentions(cmdExpanded, workspaceRoot);
}

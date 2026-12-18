import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  AskQuestionRequest,
  Attachment,
  ChatStreamRequest,
  CloudUserInfo,
  Conversation,
  McpServerConfig,
  McpServerState,
  MemoryItem,
  Message,
  ModelInfo,
  Project,
  ProviderConfig,
  ProviderId,
  QuickEntryPayload,
  ScheduledTask,
  StreamEvent,
  VesperBootstrap,
  WorkspaceCommandResult,
  WorkspaceSnapshot,
  WritingStyle,
} from '../shared/types';

export interface ToolApprovalRequest {
  approvalId: string;
  serverName: string;
  toolName: string;
  args: Record<string, unknown>;
}

const vesperApi = {
  bootstrap: (): Promise<VesperBootstrap> => ipcRenderer.invoke('vesper:bootstrap'),
  updateSettings: (partial: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke('vesper:settings:update', partial),

  setProviderKey: (id: ProviderId, apiKey: string): Promise<ProviderConfig[]> =>
    ipcRenderer.invoke('vesper:provider:setKey', id, apiKey),
  updateProvider: (
    id: ProviderId,
    updates: Partial<Pick<ProviderConfig, 'enabled' | 'baseUrl' | 'models'>>
  ): Promise<ProviderConfig[]> => ipcRenderer.invoke('vesper:provider:update', id, updates),
  fetchProviderModels: (id: ProviderId): Promise<ModelInfo[]> =>
    ipcRenderer.invoke('vesper:provider:fetchModels', id),
  addCustomProvider: (payload: {
    name: string;
    baseUrl: string;
    apiFormat: 'openai' | 'anthropic';
    apiKey?: string;
    defaultModelId?: string;
  }): Promise<ProviderConfig[]> => ipcRenderer.invoke('vesper:provider:addCustom', payload),
  deleteCustomProvider: (id: ProviderId): Promise<ProviderConfig[]> =>
    ipcRenderer.invoke('vesper:provider:deleteCustom', id),

  upsertConversation: (conv: Conversation): Promise<Conversation[]> =>
    ipcRenderer.invoke('vesper:conversation:upsert', conv),
  deleteConversation: (id: string): Promise<Conversation[]> =>
    ipcRenderer.invoke('vesper:conversation:delete', id),

  upsertProject: (proj: Project): Promise<Project[]> =>
    ipcRenderer.invoke('vesper:project:upsert', proj),
  deleteProject: (id: string): Promise<Project[]> =>
    ipcRenderer.invoke('vesper:project:delete', id),

  upsertStyle: (style: WritingStyle): Promise<WritingStyle[]> =>
    ipcRenderer.invoke('vesper:style:upsert', style),
  deleteStyle: (id: string): Promise<WritingStyle[]> =>
    ipcRenderer.invoke('vesper:style:delete', id),

  upsertMemory: (mem: MemoryItem): Promise<MemoryItem[]> =>
    ipcRenderer.invoke('vesper:memory:upsert', mem),
  deleteMemory: (id: string): Promise<MemoryItem[]> =>
    ipcRenderer.invoke('vesper:memory:delete', id),

  upsertTask: (task: ScheduledTask): Promise<ScheduledTask[]> =>
    ipcRenderer.invoke('vesper:task:upsert', task),
  deleteTask: (id: string): Promise<ScheduledTask[]> =>
    ipcRenderer.invoke('vesper:task:delete', id),

  setMcpConfigs: (configs: McpServerConfig[]): Promise<McpServerConfig[]> =>
    ipcRenderer.invoke('vesper:mcp:setConfigs', configs),
  connectMcpServer: (name: string): Promise<McpServerState | null> =>
    ipcRenderer.invoke('vesper:mcp:connect', name),
  disconnectMcpServer: (name: string): Promise<void> =>
    ipcRenderer.invoke('vesper:mcp:disconnect', name),
  importClaudeMcp: (): Promise<{ imported: number; configs: McpServerConfig[]; sourcePath: string }> =>
    ipcRenderer.invoke('vesper:mcp:importClaude'),
  getMcpConfigPath: (): Promise<string> => ipcRenderer.invoke('vesper:mcp:getConfigPath'),
  respondToolApproval: (approvalId: string, decision: 'allow' | 'always_server' | 'deny'): void =>
    ipcRenderer.send('vesper:tool:approvalResponse', { approvalId, decision }),

  sendChat: (req: ChatStreamRequest): Promise<void> => ipcRenderer.invoke('vesper:chat:send', req),
  abortChat: (requestId: string): Promise<void> => ipcRenderer.invoke('vesper:chat:abort', requestId),
  compactConversation: (
    conversationId: string,
    messages: Message[],
    providerId: ProviderId,
    model: string
  ): Promise<{ messages: Message[]; didCompact: boolean; savedTokens: number; summary?: string }> =>
    ipcRenderer.invoke('vesper:chat:compact', { conversationId, messages, providerId, model }),
  stopScreenControl: (): void => ipcRenderer.send('vesper:screen:stop'),
  generateChatTitle: (req: {
    providerId: string;
    model: string;
    userText: string;
    assistantText: string;
  }): Promise<string | null> => ipcRenderer.invoke('vesper:chat:generateTitle', req),

  pickFiles: (): Promise<Attachment[]> => ipcRenderer.invoke('vesper:dialog:pickFiles'),
  extractVideoFrames: (
    filePath: string
  ): Promise<{ frames: string[]; durationSec: number; sampledFrames?: number }> =>
    ipcRenderer.invoke('vesper:video:extractFrames', filePath),
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke('vesper:dialog:pickFolder'),
  getWorkspaceSnapshot: (folder?: string): Promise<WorkspaceSnapshot> =>
    ipcRenderer.invoke('vesper:workspace:snapshot', folder),
  readWorkspaceFile: (relativePath: string, folder?: string): Promise<string> =>
    ipcRenderer.invoke('vesper:workspace:readFile', relativePath, folder),
  getWorkspaceGitDiff: (relativePath?: string, folder?: string): Promise<string> =>
    ipcRenderer.invoke('vesper:workspace:gitDiff', relativePath, folder),
  runWorkspaceCommand: (command: string, folder?: string): Promise<WorkspaceCommandResult> =>
    ipcRenderer.invoke('vesper:workspace:runCommand', command, folder),
  captureScreen: (): Promise<Attachment | null> => ipcRenderer.invoke('vesper:capture:screen'),
  prepareDictation: (): Promise<void> => ipcRenderer.invoke('vesper:audio:prepare'),
  transcribeAudio: (
    wavBase64: string,
    language?: string,
    finalPass?: boolean
  ): Promise<{ text: string; engine: string; error?: string }> =>
    ipcRenderer.invoke('vesper:audio:transcribe', wavBase64, language, finalPass),
  githubOAuthLogin: (): Promise<CloudUserInfo> =>
    ipcRenderer.invoke('vesper:auth:githubOAuth'),
  getGitHubSession: (): Promise<CloudUserInfo | null> =>
    ipcRenderer.invoke('vesper:auth:githubSession'),
  signOutGitHub: (): Promise<void> => ipcRenderer.invoke('vesper:auth:githubSignOut'),
  syncGitHubGist: (): Promise<{
    conversations: Conversation[];
    projects: Project[];
    memories: MemoryItem[];
    tasks: ScheduledTask[];
    providers?: ProviderConfig[];
    settings: AppSettings;
    syncError?: string;
  }> => ipcRenderer.invoke('vesper:auth:githubSync'),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('vesper:shell:openExternal', url),
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('vesper:desktop:getAppVersion'),
  getStorageUsage: (): Promise<{
    totalBytes: number;
    dataBytes: number;
    whisperBytes: number;
    cacheBytes: number;
    userDataPath: string;
  }> => ipcRenderer.invoke('vesper:desktop:getStorageUsage'),
  clearCache: (): Promise<{ freedBytes: number }> => ipcRenderer.invoke('vesper:desktop:clearCache'),
  exportAllData: (): Promise<{ canceled: boolean; filePath?: string }> =>
    ipcRenderer.invoke('vesper:desktop:exportData'),
  sendNativeNotification: (title: string, body: string): Promise<boolean> =>
    ipcRenderer.invoke('vesper:desktop:notify', { title, body }),
  saveFileCopy: (sourcePath: string): Promise<string | null> =>
    ipcRenderer.invoke('vesper:file:saveCopy', sourcePath),
  revealInFolder: (targetPath: string): Promise<void> =>
    ipcRenderer.invoke('vesper:file:reveal', targetPath),
  openFilePath: (targetPath: string): Promise<void> =>
    ipcRenderer.invoke('vesper:file:openPath', targetPath),
  listClaudePlugins: (): Promise<
    Array<{
      id: string;
      name: string;
      version?: string;
      description?: string;
      rootDir: string;
      commandsCount: number;
      skillsCount: number;
      mcpCount: number;
    }>
  > => ipcRenderer.invoke('vesper:claude:listPlugins'),
  listSlashCommands: (): Promise<
    Array<{ name: string; description?: string; source?: string }>
  > => ipcRenderer.invoke('vesper:claude:slashCommands'),
  installClaudePluginFolder: (): Promise<unknown> =>
    ipcRenderer.invoke('vesper:claude:installPluginFolder'),
  discoverOnlineClaudePlugins: (): Promise<
    Array<{
      id: string;
      name: string;
      description: string;
      category: 'connector' | 'skill';
      author: string;
      repo: string;
      subPath?: string;
    }>
  > => ipcRenderer.invoke('vesper:claude:discoverOnlinePlugins'),
  installClaudePluginFromGithub: (
    repo: string,
    subPath?: string,
    pluginId?: string
  ): Promise<{
    ok: boolean;
    pluginDir?: string;
    error?: string;
    needsEnvVars?: string[];
    serverNames?: string[];
  }> => ipcRenderer.invoke('vesper:claude:installFromGithub', { repo, subPath, pluginId }),
  saveClaudePluginEnv: (
    serverNames: string[],
    envValues: Record<string, string>
  ): Promise<boolean> => ipcRenderer.invoke('vesper:claude:savePluginEnv', { serverNames, envValues }),
  checkForUpdates: (): Promise<{
    currentVersion: string;
    latestVersion?: string;
    hasUpdate: boolean;
    releaseUrl?: string;
    downloadUrl?: string;
    error?: string;
  }> => ipcRenderer.invoke('vesper:app:checkUpdate'),
  installAppUpdate: (downloadUrl: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('vesper:app:installUpdate', downloadUrl),
  removeClaudePlugin: (rootDir: string): Promise<boolean> =>
    ipcRenderer.invoke('vesper:claude:removePlugin', rootDir),

  windowControl: (action: 'minimize' | 'maximize' | 'close' | 'quit'): void =>
    ipcRenderer.send('vesper:window:control', action),
  setWindowMode: (mode: 'auth' | 'main'): void =>
    ipcRenderer.send('vesper:window:setMode', mode),
  isMaximized: (): Promise<boolean> => ipcRenderer.invoke('vesper:window:isMaximized'),
  clearAllConversations: (): Promise<Conversation[]> =>
    ipcRenderer.invoke('vesper:conversation:clearAll'),

  submitQuickEntry: (payload: QuickEntryPayload | string): void =>
    ipcRenderer.send('vesper:quickEntry:submit', payload),
  closeQuickEntry: (): void => ipcRenderer.send('vesper:quickEntry:close'),
  resizeQuickEntry: (height: number): void => ipcRenderer.send('vesper:quickEntry:resize', height),

  onStreamEvent: (cb: (evt: StreamEvent) => void): (() => void) => {
    const handler = (_: unknown, evt: StreamEvent) => cb(evt);
    ipcRenderer.on('vesper:chat:event', handler);
    return () => ipcRenderer.removeListener('vesper:chat:event', handler);
  },
  onMcpStates: (cb: (states: McpServerState[]) => void): (() => void) => {
    const handler = (_: unknown, states: McpServerState[]) => cb(states);
    ipcRenderer.on('vesper:mcp:states', handler);
    return () => ipcRenderer.removeListener('vesper:mcp:states', handler);
  },
  onMemoriesUpdated: (cb: (memories: MemoryItem[]) => void): (() => void) => {
    const handler = (_: unknown, memories: MemoryItem[]) => cb(memories);
    ipcRenderer.on('vesper:memory:updated', handler);
    return () => ipcRenderer.removeListener('vesper:memory:updated', handler);
  },
  onTaskTriggered: (cb: (task: ScheduledTask) => void): (() => void) => {
    const handler = (_: unknown, task: ScheduledTask) => cb(task);
    ipcRenderer.on('vesper:task:triggered', handler);
    return () => ipcRenderer.removeListener('vesper:task:triggered', handler);
  },
  onToolApprovalRequest: (cb: (req: ToolApprovalRequest) => void): (() => void) => {
    const handler = (_: unknown, req: ToolApprovalRequest) => cb(req);
    ipcRenderer.on('vesper:tool:approvalRequest', handler);
    return () => ipcRenderer.removeListener('vesper:tool:approvalRequest', handler);
  },
  respondAskQuestion: (askId: string, answer: string): void =>
    ipcRenderer.send('vesper:ask:response', { askId, answer }),
  onAskRequest: (cb: (req: AskQuestionRequest) => void): (() => void) => {
    const handler = (_: unknown, req: AskQuestionRequest) => cb(req);
    ipcRenderer.on('vesper:ask:request', handler);
    return () => ipcRenderer.removeListener('vesper:ask:request', handler);
  },
  onQuickEntryPrompt: (cb: (payload: QuickEntryPayload) => void): (() => void) => {
    const handler = (_: unknown, payload: QuickEntryPayload | string) =>
      cb(typeof payload === 'string' ? { prompt: payload } : payload);
    ipcRenderer.on('vesper:quickEntry:prompt', handler);
    return () => ipcRenderer.removeListener('vesper:quickEntry:prompt', handler);
  },
  onQuickEntryOpened: (cb: () => void): (() => void) => {
    const handler = () => cb();
    ipcRenderer.on('vesper:quickEntry:opened', handler);
    return () => ipcRenderer.removeListener('vesper:quickEntry:opened', handler);
  },
  onWindowMaximized: (cb: (maximized: boolean) => void): (() => void) => {
    const handler = (_: unknown, val: boolean) => cb(val);
    ipcRenderer.on('vesper:window:maximized', handler);
    return () => ipcRenderer.removeListener('vesper:window:maximized', handler);
  },
  onNewChatShortcut: (cb: () => void): (() => void) => {
    const handler = () => cb();
    ipcRenderer.on('vesper:shortcut:newChat', handler);
    return () => ipcRenderer.removeListener('vesper:shortcut:newChat', handler);
  },
  onWorkspaceChanged: (cb: () => void): (() => void) => {
    const handler = () => cb();
    ipcRenderer.on('vesper:workspace:changed', handler);
    return () => ipcRenderer.removeListener('vesper:workspace:changed', handler);
  },
};

contextBridge.exposeInMainWorld('vesper', vesperApi);
export type VesperApi = typeof vesperApi;

export type ProviderId =
  | 'anthropic'
  | 'openai'
  | 'gemini'
  | 'xai'
  | 'deepseek'
  | 'groq'
  | 'mistral'
  | 'perplexity'
  | 'openrouter'
  | 'together'
  | 'fireworks'
  | 'cerebras'
  | 'nvidia'
  | 'ollama'
  | 'custom-openai'
  | 'custom-anthropic'
  | `custom-${string}`;

export type ModelTier = 'flagship' | 'balanced' | 'fast' | 'reasoning';

export interface ModelInfo {
  id: string;
  name: string;
  shortName?: string;
  tier?: ModelTier;
  tagline?: string;
  providerId: ProviderId;
  contextWindow?: number;
  supportsVision?: boolean;
  supportsThinking?: boolean;
  supportsTools?: boolean;
}

export interface ProviderConfig {
  id: ProviderId;
  name: string;
  description: string;
  enabled: boolean;
  baseUrl: string;
  defaultBaseUrl: string;
  requiresKey: boolean;
  hasKey: boolean;
  keyPreview?: string;
  apiFormat?: 'openai' | 'anthropic';
  isCustom?: boolean;
  models: ModelInfo[];
}

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'video' | 'text';
  dataUrl?: string;
  frames?: string[];
  sampledFrames?: number;
  durationSec?: number;
  textContent?: string;
  filePath?: string;
  processingStatus?: string;
}

export interface ToolCallRecord {
  id: string;
  serverName: string;
  toolName: string;
  args: Record<string, unknown>;
  status: 'pending' | 'running' | 'completed' | 'error' | 'denied';
  result?: string;
  isError?: boolean;
  startedAt?: number;
}

export interface WebCitation {
  title: string;
  url: string;
  snippet?: string;
}

export type ArtifactType = 'html' | 'react' | 'svg' | 'mermaid' | 'markdown' | 'code' | 'video' | 'docx' | 'xlsx' | 'pptx';

export type CreateArtifactMode = 'docs' | 'slides' | 'sheets' | 'design';

export interface ArtifactItem {
  id: string;
  identifier: string;
  title: string;
  type: ArtifactType;
  language?: string;
  content: string;
  messageId: string;
  conversationId: string;
  version: number;
  createdAt: number;
}

export interface MessageUsage {
  inputTokens?: number;
  outputTokens?: number;
  durationMs?: number;
}

export type MessageBlock =
  | {
      id: string;
      kind: 'activity';
      thinking?: string;
      thinkingStartedAt?: number;
      thinkingDurationMs?: number;
      toolCalls: ToolCallRecord[];
    }
  | { id: string; kind: 'text'; content: string };

export interface MessageVersion {
  id: string;
  content: string;
  thinking?: string;
  thinkingDurationMs?: number;
  toolCalls?: ToolCallRecord[];
  blocks?: MessageBlock[];
  citations?: WebCitation[];
  model?: string;
  providerId?: ProviderId;
  usage?: MessageUsage;
  error?: string;
  createdAt: number;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  thinking?: string;
  thinkingDurationMs?: number;
  attachments?: Attachment[];
  toolCalls?: ToolCallRecord[];
  blocks?: MessageBlock[];
  citations?: WebCitation[];
  model?: string;
  providerId?: ProviderId;
  createdAt: number;
  usage?: MessageUsage;
  error?: string;
  versions?: MessageVersion[];
  activeVersionIndex?: number;
}

export interface Conversation {
  id: string;
  title: string;
  projectId: string | null;
  starred: boolean;
  isTaskRun?: boolean;
  workspaceFolder?: string | null;
  mode?: 'chat' | 'cowork' | 'code';
  model: string;
  providerId: ProviderId;
  styleId: string;
  thinkingEnabled: boolean;
  thinkingBudget: number;
  webSearchEnabled?: boolean;
  artifactsEnabled?: boolean;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  instructions: string;
  knowledgeFiles: Attachment[];
  createdAt: number;
  updatedAt: number;
}

export interface WritingStyle {
  id: string;
  name: string;
  description: string;
  prompt: string;
  isBuiltin?: boolean;
}

export interface MemoryItem {
  id: string;
  content: string;
  createdAt: number;
}

export interface ScheduledTask {
  id: string;
  title: string;
  prompt: string;
  schedule: 'manual' | 'hourly' | 'daily' | 'weekly';
  timeOfDay?: string;
  providerId: ProviderId;
  model: string;
  webSearchEnabled: boolean;
  enabled: boolean;
  lastRunAt?: number;
  lastConversationId?: string;
  createdAt: number;
}

export interface McpServerConfig {
  name: string;
  transport: 'stdio' | 'sse' | 'http';
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  enabled: boolean;
  autoApprove?: boolean;
}

export interface McpToolInfo {
  serverName: string;
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpServerState {
  name: string;
  status: 'disconnected' | 'connecting' | 'connected' | 'error';
  error?: string;
  tools: McpToolInfo[];
}

export type LanguageMode = 'ui_and_ai' | 'auto' | 'ai_only' | 'bilingual';

export type EffortPreference = 'low' | 'medium' | 'high' | 'extra' | 'max';

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

export interface CloudUserInfo {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  providerId: string;
}

export interface AppSettings {
  userName: string;
  callYou: string;
  personalizedGreetings: boolean;
  workRole: string;
  avatarDataUrl?: string | null;
  globalInstructions: string;
  notificationsEnabled: boolean;
  language: string;
  languageMode: LanguageMode;
  theme: 'light' | 'dark' | 'system';
  fontSize: 'sm' | 'md' | 'lg';
  quickEntryShortcut: string;
  defaultProviderId: ProviderId;
  defaultModel: string;
  defaultEffort: EffortPreference;
  defaultStyleId: string;
  showUsageStats: boolean;
  memoryEnabled: boolean;
  autoCompact?: boolean;
  workspaceFolder: string | null;
  firebaseConfig: FirebaseClientConfig | null;
  googleClientId: string;
  googleClientSecret?: string;
  githubClientId: string;
  githubClientSecret?: string;
  cloudSyncEnabled: boolean;
  syncApiKeys?: boolean;
  offlineBypassed: boolean;
  lastSyncAt?: number;
  windowBounds?: {
    x?: number;
    y?: number;
    width: number;
    height: number;
    isMaximized?: boolean;
  };
  defaultCoworkMode?: boolean;
  defaultWebSearchEnabled?: boolean;
  defaultScreenControlEnabled?: boolean;
  defaultArtifactsEnabled?: boolean;
  // Desktop app
  releaseChannel?: 'stable' | 'beta';
  runOnStartup?: boolean;
  dictationShortcut?: string;
  keepInTray?: boolean;
  keepAwake?: boolean;
  pauseDownloadsMetered?: boolean;
  askDownloadLocation?: boolean;
  broadcastMode?: boolean;
  // Appearance & Accessibility
  interfaceFont?: 'system' | 'inter' | 'serif';
  responseFont?: 'serif' | 'sans' | 'mono';
  transcriptWidth?: 'narrow' | 'standard' | 'wide';
  zoomLevel?: number;
  motionPreference?: 'system' | 'reduced' | 'full';
  contrastPreference?: 'system' | 'high';
  popupBehavior?: 'auto-dismiss' | 'stay-open';
  virtualizedConversations?: boolean;
  scrollToBottomOnSend?: boolean;
  // Capabilities & Voice & Computer Use
  chartsInChat?: boolean;
  createEditFiles?: boolean;
  useInternetMakingFiles?: boolean;
  holdToRecord?: boolean;
  ttsStyle?: 'buttery' | 'crisp' | 'warm' | 'neutral';
  ttsSpeed?: 'slow' | 'normal' | 'fast';
  connectorsInNewChats?: 'needed' | 'always' | 'ask';
  suggestConnectors?: boolean;
  switchModelOnFlag?: boolean;
  // Notifications
  notifyFinishedResponses?: boolean;
  notifyQuestionsPermissions?: boolean;
  // Privacy
  locationMetadata?: boolean;
  // Wellbeing
  breakReminderMinutes?: number;
  quietHoursDays?: number[];
}

export interface VesperBootstrap {
  settings: AppSettings;
  providers: ProviderConfig[];
  conversations: Conversation[];
  projects: Project[];
  styles: WritingStyle[];
  memories: MemoryItem[];
  tasks: ScheduledTask[];
  mcpConfigs: McpServerConfig[];
  mcpStates: McpServerState[];
  encryptionAvailable: boolean;
}

export interface ChatStreamRequest {
  requestId: string;
  conversationId: string;
  providerId: ProviderId;
  model: string;
  messages: Message[];
  systemPrompt?: string;
  thinkingEnabled: boolean;
  thinkingBudget: number;
  webSearchEnabled: boolean;
  screenControlEnabled?: boolean;
  artifactsEnabled: boolean;
  mode?: 'chat' | 'cowork' | 'code';
  workspaceFolder?: string | null;
  enabledMcpServers: string[];
}

export type StreamEvent =
  | { type: 'thinking_delta'; requestId: string; conversationId: string; delta: string }
  | { type: 'text_delta'; requestId: string; conversationId: string; delta: string }
  | { type: 'tool_call_start'; requestId: string; conversationId: string; toolCall: ToolCallRecord }
  | { type: 'tool_call_update'; requestId: string; conversationId: string; toolCall: ToolCallRecord }
  | { type: 'citations'; requestId: string; conversationId: string; citations: WebCitation[] }
  | { type: 'done'; requestId: string; conversationId: string; usage?: MessageUsage; thinkingDurationMs?: number }
  | { type: 'error'; requestId: string; conversationId: string; error: string };

export interface WorkspaceNode {
  name: string;
  relativePath: string;
  type: 'file' | 'dir';
  size?: number;
  children?: WorkspaceNode[];
}

export interface WorkspaceDirtyFile {
  path: string;
  status: string;
}

export interface WorkspaceSnapshot {
  folder: string | null;
  gitBranch: string | null;
  dirtyFiles: WorkspaceDirtyFile[];
  tree: WorkspaceNode[];
}

export interface WorkspaceCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface AskQuestionRequest {
  askId: string;
  requestId: string;
  conversationId: string;
  question: string;
  options: string[];
}

export interface QuickEntryPayload {
  prompt: string;
  attachments?: Attachment[];
  webSearchEnabled?: boolean;
  coworkMode?: boolean;
  providerId?: ProviderId;
  model?: string;
}

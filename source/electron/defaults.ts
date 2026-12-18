import { normalizeModelInfo } from '../shared/modelNaming';
import { AppSettings, ProviderConfig, WritingStyle } from '../shared/types';

export const DEFAULT_PROVIDERS: ProviderConfig[] = [
  {
    id: 'anthropic',
    name: 'Anthropic',
    description: 'Direct Claude API with Extended Thinking, Vision & Tool Use',
    enabled: true,
    baseUrl: 'https://api.anthropic.com',
    defaultBaseUrl: 'https://api.anthropic.com',
    requiresKey: true,
    hasKey: false,
    models: [
      normalizeModelInfo('claude-opus-4-5-20251101', 'anthropic'),
      normalizeModelInfo('claude-sonnet-4-5-20250929', 'anthropic'),
      normalizeModelInfo('claude-haiku-4-5-20251001', 'anthropic'),
      normalizeModelInfo('claude-opus-4-1-20250805', 'anthropic'),
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    description: 'GPT & o-series models via your OpenAI API key',
    enabled: true,
    baseUrl: 'https://api.openai.com/v1',
    defaultBaseUrl: 'https://api.openai.com/v1',
    requiresKey: true,
    hasKey: false,
    models: [
      normalizeModelInfo('gpt-5', 'openai'),
      normalizeModelInfo('gpt-4.1', 'openai'),
      normalizeModelInfo('gpt-4o', 'openai'),
      normalizeModelInfo('o4-mini', 'openai'),
      normalizeModelInfo('o3', 'openai'),
    ],
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    description: 'Gemini 2.5 models via Google AI Studio API key',
    enabled: true,
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    requiresKey: true,
    hasKey: false,
    models: [
      normalizeModelInfo('gemini-2.5-pro', 'gemini'),
      normalizeModelInfo('gemini-2.5-flash', 'gemini'),
      normalizeModelInfo('gemini-2.5-flash-lite', 'gemini'),
    ],
  },
  {
    id: 'xai',
    name: 'xAI (Grok)',
    description: 'Grok 3 & Grok 3 Mini models via xAI API key',
    enabled: true,
    baseUrl: 'https://api.x.ai/v1',
    defaultBaseUrl: 'https://api.x.ai/v1',
    requiresKey: true,
    hasKey: false,
    models: [
      normalizeModelInfo('grok-3', 'xai', 'Grok 3'),
      normalizeModelInfo('grok-3-mini', 'xai', 'Grok 3 Mini'),
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    description: 'DeepSeek Chat & Reasoner via DeepSeek API key',
    enabled: true,
    baseUrl: 'https://api.deepseek.com/v1',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    requiresKey: true,
    hasKey: false,
    models: [
      normalizeModelInfo('deepseek-chat', 'deepseek', 'DeepSeek Chat'),
      normalizeModelInfo('deepseek-reasoner', 'deepseek', 'DeepSeek Reasoner'),
    ],
  },
  {
    id: 'groq',
    name: 'Groq',
    description: 'Ultra-low latency LPU inference for Llama, Qwen & Mixtral',
    enabled: true,
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    requiresKey: true,
    hasKey: false,
    models: [
      normalizeModelInfo('llama-3.3-70b-versatile', 'groq', 'Llama 3.3 70B'),
      normalizeModelInfo('qwen-qwq-32b', 'groq', 'Qwen QwQ 32B'),
    ],
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    description: 'Mistral Large, Codestral & Pixtral via Mistral API key',
    enabled: true,
    baseUrl: 'https://api.mistral.ai/v1',
    defaultBaseUrl: 'https://api.mistral.ai/v1',
    requiresKey: true,
    hasKey: false,
    models: [
      normalizeModelInfo('mistral-large-latest', 'mistral', 'Mistral Large'),
      normalizeModelInfo('codestral-latest', 'mistral', 'Codestral'),
    ],
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    description: 'Sonar live-grounded search models via Perplexity API key',
    enabled: true,
    baseUrl: 'https://api.perplexity.ai',
    defaultBaseUrl: 'https://api.perplexity.ai',
    requiresKey: true,
    hasKey: false,
    models: [
      normalizeModelInfo('sonar-pro', 'perplexity', 'Sonar Pro'),
      normalizeModelInfo('sonar', 'perplexity', 'Sonar'),
      normalizeModelInfo('sonar-reasoning-pro', 'perplexity', 'Sonar Reasoning Pro'),
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    description: 'Access frontier & open-weight models through one unified key',
    enabled: true,
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    requiresKey: true,
    hasKey: false,
    models: [
      normalizeModelInfo('anthropic/claude-sonnet-4.5', 'openrouter'),
      normalizeModelInfo('anthropic/claude-opus-4.5', 'openrouter'),
      normalizeModelInfo('openai/gpt-4.1', 'openrouter'),
      normalizeModelInfo('google/gemini-2.5-pro', 'openrouter'),
      normalizeModelInfo('deepseek/deepseek-r1', 'openrouter'),
    ],
  },
  {
    id: 'together',
    name: 'Together AI',
    description: 'Open-weights frontier hosting for Qwen, Llama & DeepSeek',
    enabled: true,
    baseUrl: 'https://api.together.xyz/v1',
    defaultBaseUrl: 'https://api.together.xyz/v1',
    requiresKey: true,
    hasKey: false,
    models: [
      normalizeModelInfo('meta-llama/Llama-3.3-70B-Instruct-Turbo', 'together', 'Llama 3.3 70B Turbo'),
      normalizeModelInfo('deepseek-ai/DeepSeek-R1', 'together', 'DeepSeek R1'),
    ],
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    description: 'High-speed serverless & fine-tuned open models',
    enabled: true,
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    defaultBaseUrl: 'https://api.fireworks.ai/inference/v1',
    requiresKey: true,
    hasKey: false,
    models: [
      normalizeModelInfo('accounts/fireworks/models/deepseek-r1', 'fireworks', 'DeepSeek R1'),
      normalizeModelInfo('accounts/fireworks/models/llama-v3p3-70b-instruct', 'fireworks', 'Llama 3.3 70B'),
    ],
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    description: 'Wafer-scale instant token streaming via Cerebras API key',
    enabled: true,
    baseUrl: 'https://api.cerebras.ai/v1',
    defaultBaseUrl: 'https://api.cerebras.ai/v1',
    requiresKey: true,
    hasKey: false,
    models: [
      normalizeModelInfo('llama-3.3-70b', 'cerebras', 'Llama 3.3 70B'),
      normalizeModelInfo('qwen-3-32b', 'cerebras', 'Qwen 3 32B'),
    ],
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    description: 'NVIDIA NIM endpoints (Nemotron, Llama, DeepSeek & Qwen)',
    enabled: true,
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultBaseUrl: 'https://integrate.api.nvidia.com/v1',
    requiresKey: true,
    hasKey: false,
    models: [
      normalizeModelInfo('nvidia/llama-3.1-nemotron-70b-instruct', 'nvidia', 'Nemotron 70B'),
      normalizeModelInfo('meta/llama-3.3-70b-instruct', 'nvidia', 'Llama 3.3 70B'),
      normalizeModelInfo('deepseek-ai/deepseek-r1', 'nvidia', 'DeepSeek R1'),
    ],
  },
  {
    id: 'ollama',
    name: 'Ollama (Local)',
    description: 'Private local models running on your machine (zero API key needed)',
    enabled: true,
    baseUrl: 'http://localhost:11434/v1',
    defaultBaseUrl: 'http://localhost:11434/v1',
    requiresKey: false,
    hasKey: true,
    models: [
      normalizeModelInfo('llama3.2', 'ollama'),
      normalizeModelInfo('qwen2.5-coder:7b', 'ollama'),
      normalizeModelInfo('deepseek-r1:8b', 'ollama'),
    ],
  },
  {
    id: 'custom-openai',
    name: 'Custom (OpenAI-Compatible)',
    description: 'Any OpenAI-compatible endpoint (LM Studio, vLLM, Groq, Together, etc.)',
    enabled: false,
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    requiresKey: true,
    hasKey: false,
    models: [normalizeModelInfo('llama-3.3-70b-versatile', 'custom-openai')],
  },
  {
    id: 'custom-anthropic',
    name: 'Custom (Anthropic-Compatible)',
    description: 'Proxy or enterprise Anthropic Messages API endpoint',
    enabled: false,
    baseUrl: 'https://api.anthropic.com',
    defaultBaseUrl: 'https://api.anthropic.com',
    requiresKey: true,
    hasKey: false,
    models: [normalizeModelInfo('claude-sonnet-4-5-20250929', 'custom-anthropic')],
  },
];

export const DEFAULT_STYLES: WritingStyle[] = [
  {
    id: 'normal',
    name: 'Normal',
    description: 'Balanced, clear, and thoughtful responses',
    prompt: '',
    isBuiltin: true,
  },
  {
    id: 'concise',
    name: 'Concise',
    description: 'Shorter, direct responses without fluff',
    prompt: 'Be concise and direct. Prioritize key points, bullet lists, and minimal prose.',
    isBuiltin: true,
  },
  {
    id: 'explanatory',
    name: 'Explanatory',
    description: 'Educational walkthroughs with clear reasoning',
    prompt:
      'Provide thorough educational explanations, breaking down concepts step-by-step with helpful examples.',
    isBuiltin: true,
  },
  {
    id: 'formal',
    name: 'Formal',
    description: 'Crisp, professional tone for specs and docs',
    prompt:
      'Respond in a polished, formal, and structured professional tone suitable for technical or executive documents.',
    isBuiltin: true,
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  userName: 'Creator',
  callYou: 'Creator',
  personalizedGreetings: true,
  workRole: 'Software engineer',
  avatarDataUrl: null,
  globalInstructions: '',
  notificationsEnabled: true,
  language: 'English',
  languageMode: 'ui_and_ai',
  theme: 'dark',
  fontSize: 'md',
  quickEntryShortcut: 'Alt+Space',
  defaultProviderId: 'anthropic',
  defaultModel: 'claude-sonnet-4-5-20250929',
  defaultEffort: 'medium',
  defaultStyleId: 'normal',
  showUsageStats: true,
  memoryEnabled: true,
  workspaceFolder: null,
  firebaseConfig: null,
  googleClientId: '',
  googleClientSecret: '',
  githubClientId: '',
  githubClientSecret: '',
  cloudSyncEnabled: true,
  syncApiKeys: true,
  offlineBypassed: false,
};

export const ARTIFACT_SYSTEM_INSTRUCTIONS = `When generating substantial standalone deliverables such as complete HTML pages, interactive React/JSX components, SVG illustrations, Mermaid diagrams, or complete multi-function scripts/documents (>15 lines) that benefit from side-by-side preview, wrap them in a Vesper Artifact tag so the user can preview and interact with them live:

<vesperArtifact identifier="unique-kebab-id" type="TYPE" title="Short Descriptive Title" language="OPTIONAL_LANG">
...content...
</vesperArtifact>

Valid types:
- "application/vnd.ant.react" (for self-contained React JSX/TSX components with a default export, using Tailwind classes)
- "text/html" (for complete HTML/CSS/JS pages)
- "image/svg+xml" (for standalone SVG graphics)
- "application/vnd.ant.mermaid" (for Mermaid diagrams)
- "text/markdown" (for long formatted documents)
- "application/vnd.ant.code" (for standalone code files; include language="...")

Only create an artifact when the user asks for or benefits from a standalone deliverable. For short code snippets or conversational answers, respond normally with Markdown.`;

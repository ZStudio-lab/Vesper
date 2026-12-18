import { McpToolInfo } from '../../shared/types';

export const BUILTIN_ASK_SERVER = 'ask';

export const ASK_USER_TOOLS: McpToolInfo[] = [
  {
    serverName: BUILTIN_ASK_SERVER,
    name: 'ask_user',
    description:
      'Ask the user a structured multiple-choice question with clickable options (plus an automatic "Something else" custom input). Use whenever you want the user to pick an option, clarify preferences, or make a decision.',
    inputSchema: {
      type: 'object',
      properties: {
        question: {
          type: 'string',
          description: 'The clear, concise question to ask the user.',
        },
        options: {
          type: 'array',
          items: { type: 'string' },
          description: '2 to 5 concise answer choices for the user to click.',
        },
      },
      required: ['question', 'options'],
    },
  },
];

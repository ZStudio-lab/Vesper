export interface EmojiEntry {
  shortcode: string;
  char: string;
  category: 'Smileys' | 'Gestures' | 'Dev & Tech' | 'Status' | 'Objects';
}

export const EMOJI_CATALOG: EmojiEntry[] = [
  // Smileys
  { shortcode: 'smile', char: '😄', category: 'Smileys' },
  { shortcode: 'grin', char: '😁', category: 'Smileys' },
  { shortcode: 'joy', char: '😂', category: 'Smileys' },
  { shortcode: 'rofl', char: '🤣', category: 'Smileys' },
  { shortcode: 'wink', char: '😉', category: 'Smileys' },
  { shortcode: 'blush', char: '😊', category: 'Smileys' },
  { shortcode: 'heart_eyes', char: '😍', category: 'Smileys' },
  { shortcode: 'thinking', char: '🤔', category: 'Smileys' },
  { shortcode: 'sunglasses', char: '😎', category: 'Smileys' },
  { shortcode: 'mind_blown', char: '🤯', category: 'Smileys' },
  { shortcode: 'salute', char: '🫡', category: 'Smileys' },
  { shortcode: 'sweat_smile', char: '😅', category: 'Smileys' },
  { shortcode: 'nerd', char: '🤓', category: 'Smileys' },
  { shortcode: 'monocle', char: '🧐', category: 'Smileys' },
  { shortcode: 'star_struck', char: '🤩', category: 'Smileys' },
  { shortcode: 'party', char: '🥳', category: 'Smileys' },
  { shortcode: 'cry', char: '😢', category: 'Smileys' },
  { shortcode: 'sob', char: '😭', category: 'Smileys' },
  { shortcode: 'sleeping', char: '😴', category: 'Smileys' },
  { shortcode: 'scream', char: '😱', category: 'Smileys' },

  // Gestures
  { shortcode: 'thumbsup', char: '👍', category: 'Gestures' },
  { shortcode: '+1', char: '👍', category: 'Gestures' },
  { shortcode: 'thumbsdown', char: '👎', category: 'Gestures' },
  { shortcode: 'clap', char: '👏', category: 'Gestures' },
  { shortcode: 'raised_hands', char: '🙌', category: 'Gestures' },
  { shortcode: 'pray', char: '🙏', category: 'Gestures' },
  { shortcode: 'wave', char: '👋', category: 'Gestures' },
  { shortcode: 'muscle', char: '💪', category: 'Gestures' },
  { shortcode: 'ok_hand', char: '👌', category: 'Gestures' },
  { shortcode: 'point_right', char: '👉', category: 'Gestures' },
  { shortcode: 'point_down', char: '👇', category: 'Gestures' },
  { shortcode: 'eyes', char: '👀', category: 'Gestures' },
  { shortcode: 'brain', char: '🧠', category: 'Gestures' },
  { shortcode: 'handshake', char: '🤝', category: 'Gestures' },

  // Dev & Tech
  { shortcode: 'rocket', char: '🚀', category: 'Dev & Tech' },
  { shortcode: 'sparkles', char: '✨', category: 'Dev & Tech' },
  { shortcode: 'zap', char: '⚡', category: 'Dev & Tech' },
  { shortcode: 'fire', char: '🔥', category: 'Dev & Tech' },
  { shortcode: 'bug', char: '🐛', category: 'Dev & Tech' },
  { shortcode: 'wrench', char: '🔧', category: 'Dev & Tech' },
  { shortcode: 'hammer', char: '🔨', category: 'Dev & Tech' },
  { shortcode: 'gear', char: '⚙️', category: 'Dev & Tech' },
  { shortcode: 'laptop', char: '💻', category: 'Dev & Tech' },
  { shortcode: 'keyboard', char: '⌨️', category: 'Dev & Tech' },
  { shortcode: 'terminal', char: '🖥️', category: 'Dev & Tech' },
  { shortcode: 'package', char: '📦', category: 'Dev & Tech' },
  { shortcode: 'plug', char: '🔌', category: 'Dev & Tech' },
  { shortcode: 'robot', char: '🤖', category: 'Dev & Tech' },
  { shortcode: 'mag', char: '🔍', category: 'Dev & Tech' },
  { shortcode: 'link', char: '🔗', category: 'Dev & Tech' },
  { shortcode: 'globe', char: '🌐', category: 'Dev & Tech' },
  { shortcode: 'database', char: '🗄️', category: 'Dev & Tech' },

  // Status
  { shortcode: 'white_check_mark', char: '✅', category: 'Status' },
  { shortcode: 'check', char: '✅', category: 'Status' },
  { shortcode: 'heavy_check_mark', char: '✔️', category: 'Status' },
  { shortcode: 'x', char: '❌', category: 'Status' },
  { shortcode: 'warning', char: '⚠️', category: 'Status' },
  { shortcode: 'stop_sign', char: '🛑', category: 'Status' },
  { shortcode: 'no_entry', char: '⛔', category: 'Status' },
  { shortcode: 'info', char: 'ℹ️', category: 'Status' },
  { shortcode: 'question', char: '❓', category: 'Status' },
  { shortcode: 'exclamation', char: '❗', category: 'Status' },
  { shortcode: '100', char: '💯', category: 'Status' },
  { shortcode: 'tada', char: '🎉', category: 'Status' },
  { shortcode: 'trophy', char: '🏆', category: 'Status' },
  { shortcode: 'star', char: '⭐', category: 'Status' },
  { shortcode: 'hourglass', char: '⏳', category: 'Status' },
  { shortcode: 'lock', char: '🔒', category: 'Status' },
  { shortcode: 'unlock', char: '🔓', category: 'Status' },
  { shortcode: 'key', char: '🔑', category: 'Status' },
  { shortcode: 'shield', char: '🛡️', category: 'Status' },
  { shortcode: 'green_circle', char: '🟢', category: 'Status' },
  { shortcode: 'yellow_circle', char: '🟡', category: 'Status' },
  { shortcode: 'red_circle', char: '🔴', category: 'Status' },

  // Objects
  { shortcode: 'bulb', char: '💡', category: 'Objects' },
  { shortcode: 'memo', char: '📝', category: 'Objects' },
  { shortcode: 'book', char: '📖', category: 'Objects' },
  { shortcode: 'books', char: '📚', category: 'Objects' },
  { shortcode: 'file_folder', char: '📁', category: 'Objects' },
  { shortcode: 'clipboard', char: '📋', category: 'Objects' },
  { shortcode: 'pushpin', char: '📌', category: 'Objects' },
  { shortcode: 'calendar', char: '📅', category: 'Objects' },
  { shortcode: 'clock', char: '🕒', category: 'Objects' },
  { shortcode: 'chart', char: '📈', category: 'Objects' },
  { shortcode: 'chart_with_upwards_trend', char: '📈', category: 'Objects' },
  { shortcode: 'coffee', char: '☕', category: 'Objects' },
  { shortcode: 'heart', char: '❤️', category: 'Objects' },
  { shortcode: 'orange_heart', char: '🧡', category: 'Objects' },
  { shortcode: 'gem', char: '💎', category: 'Objects' },
  { shortcode: 'art', char: '🎨', category: 'Objects' },
  { shortcode: 'music', char: '🎵', category: 'Objects' },
  { shortcode: 'camera', char: '📷', category: 'Objects' },
  { shortcode: 'bell', char: '🔔', category: 'Objects' },
  { shortcode: 'bookmark', char: '🔖', category: 'Objects' },
];

const SHORTCODE_MAP = new Map<string, string>(
  EMOJI_CATALOG.map((e) => [e.shortcode, e.char])
);

/**
 * Replaces :shortcode: tokens with Unicode emojis while preserving fenced & inline code blocks.
 */
export function replaceEmojiShortcodes(markdown: string): string {
  const parts = markdown.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part; // inside code block / inline code
      return part.replace(/:([a-z0-9_+-]+):/gi, (full, code: string) => {
        const hit = SHORTCODE_MAP.get(code.toLowerCase());
        return hit ?? full;
      });
    })
    .join('');
}

/**
 * Converts \[ ... \] and \( ... \) LaTeX delimiters to $$...$$ and $...$ outside code spans.
 */
export function normalizeLatexDelimiters(markdown: string): string {
  const parts = markdown.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      return part
        .replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner) => `\n$$\n${inner.trim()}\n$$\n`)
        .replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner) => `$${inner.trim()}$`);
    })
    .join('');
}

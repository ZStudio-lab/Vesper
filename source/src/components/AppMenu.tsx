import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';

interface AppMenuProps {
  onNewChat: () => void;
  onNewProject: () => void;
  onOpenFile: () => void;
  onOpenFolder: () => void;
  onOpenSettings: () => void;
  onCloseChat: () => void;
  onCloseWindow: () => void;
  onExit: () => void;
  onToggleSidebar: () => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onNavigate: (nav: 'chat' | 'projects' | 'library' | 'explore') => void;
  onOpenSearch: () => void;
  onOpenHelp: () => void;
  onClose: () => void;
}

type RootMenuKey = 'file' | 'edit' | 'view' | 'go' | 'help';

export const AppMenu: React.FC<AppMenuProps> = ({
  onNewChat,
  onNewProject,
  onOpenFile,
  onOpenFolder,
  onOpenSettings,
  onCloseChat,
  onCloseWindow,
  onExit,
  onToggleSidebar,
  onGoBack,
  onGoForward,
  onNavigate,
  onOpenSearch,
  onOpenHelp,
  onClose,
}) => {
  const [activeSub, setActiveSub] = useState<RootMenuKey>('file');

  const exec = (fn: () => void) => {
    fn();
    onClose();
  };

  const rowCls =
    'v-menu-item justify-between gap-6';

  return (
    <div
      className="fixed inset-0 z-50"
      onClick={onClose}
    >
      <div
        className="absolute left-2.5 top-10 flex items-start gap-1"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Root Menu (File, Edit, View, Go, Help) */}
        <div className="v-popover w-36 p-1">
          {(
            [
              { key: 'file', label: 'File' },
              { key: 'edit', label: 'Edit' },
              { key: 'view', label: 'View' },
              { key: 'go', label: 'Go' },
              { key: 'help', label: 'Help' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              onMouseEnter={() => setActiveSub(item.key)}
              onClick={() => setActiveSub(item.key)}
              className={`v-menu-item justify-between ${
                activeSub === item.key
                  ? '!bg-[var(--bg-active)] !text-[var(--text-primary)] font-medium'
                  : '!text-[var(--text-secondary)]'
              }`}
            >
              <span>{item.label}</span>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            </button>
          ))}
        </div>

        {/* Cascading submenu */}
        <div className="v-popover w-60 p-1">
          {activeSub === 'file' && (
            <>
              <button onClick={() => exec(onNewChat)} className={rowCls}>
                <span>New Chat</span>
                <span className="v-kbd">Ctrl+N</span>
              </button>
              <button onClick={() => exec(onNewProject)} className={rowCls}>
                <span>New Project...</span>
              </button>
              <div className="my-1 mx-1 border-t border-[var(--border-subtle)]" />
              <button onClick={() => exec(onOpenFile)} className={rowCls}>
                <span>Open File...</span>
                <span className="v-kbd">Alt+Ctrl+Shift+O</span>
              </button>
              <button onClick={() => exec(onOpenFolder)} className={rowCls}>
                <span>Open Folder...</span>
                <span className="v-kbd">Ctrl+Shift+O</span>
              </button>
              <div className="my-1 mx-1 border-t border-[var(--border-subtle)]" />
              <button onClick={() => exec(onOpenSettings)} className={rowCls}>
                <span>Settings</span>
                <span className="v-kbd">Ctrl+Comma</span>
              </button>
              <div className="my-1 mx-1 border-t border-[var(--border-subtle)]" />
              <button onClick={() => exec(onCloseChat)} className={rowCls}>
                <span>Close Chat</span>
                <span className="v-kbd">Ctrl+W</span>
              </button>
              <button onClick={() => exec(onCloseWindow)} className={rowCls}>
                <span>Close Window</span>
                <span className="v-kbd">Ctrl+Shift+W</span>
              </button>
              <div className="my-1 mx-1 border-t border-[var(--border-subtle)]" />
              <button onClick={() => exec(onExit)} className={rowCls}>
                <span>Exit</span>
              </button>
            </>
          )}

          {activeSub === 'edit' && (
            <>
              <button onClick={() => exec(() => document.execCommand('undo'))} className={rowCls}>
                <span>Undo</span>
                <span className="v-kbd">Ctrl+Z</span>
              </button>
              <button onClick={() => exec(() => document.execCommand('redo'))} className={rowCls}>
                <span>Redo</span>
                <span className="v-kbd">Ctrl+Y</span>
              </button>
              <div className="my-1 mx-1 border-t border-[var(--border-subtle)]" />
              <button onClick={() => exec(() => document.execCommand('cut'))} className={rowCls}>
                <span>Cut</span>
                <span className="v-kbd">Ctrl+X</span>
              </button>
              <button onClick={() => exec(() => document.execCommand('copy'))} className={rowCls}>
                <span>Copy</span>
                <span className="v-kbd">Ctrl+C</span>
              </button>
              <button onClick={() => exec(() => document.execCommand('paste'))} className={rowCls}>
                <span>Paste</span>
                <span className="v-kbd">Ctrl+V</span>
              </button>
              <button onClick={() => exec(() => document.execCommand('selectAll'))} className={rowCls}>
                <span>Select All</span>
                <span className="v-kbd">Ctrl+A</span>
              </button>
            </>
          )}

          {activeSub === 'view' && (
            <>
              <button onClick={() => exec(onToggleSidebar)} className={rowCls}>
                <span>Toggle Sidebar</span>
                <span className="v-kbd">Ctrl+Shift+B</span>
              </button>
              <button onClick={() => exec(onOpenSearch)} className={rowCls}>
                <span>Command Palette</span>
                <span className="v-kbd">Ctrl+K</span>
              </button>
              <div className="my-1 mx-1 border-t border-[var(--border-subtle)]" />
              <button
                onClick={() =>
                  exec(() => {
                    if (document.fullscreenElement) void document.exitFullscreen();
                    else void document.documentElement.requestFullscreen();
                  })
                }
                className={rowCls}
              >
                <span>Toggle Full Screen</span>
                <span className="v-kbd">F11</span>
              </button>
            </>
          )}

          {activeSub === 'go' && (
            <>
              <button onClick={() => exec(onGoBack)} className={rowCls}>
                <span>Back</span>
              </button>
              <button onClick={() => exec(onGoForward)} className={rowCls}>
                <span>Forward</span>
              </button>
              <div className="my-1 mx-1 border-t border-[var(--border-subtle)]" />
              <button onClick={() => exec(() => onNavigate('chat'))} className={rowCls}>
                <span>Chats</span>
              </button>
              <button onClick={() => exec(() => onNavigate('projects'))} className={rowCls}>
                <span>Projects</span>
              </button>
              <button onClick={() => exec(() => onNavigate('library'))} className={rowCls}>
                <span>Your library</span>
              </button>
              <button onClick={() => exec(() => onNavigate('explore'))} className={rowCls}>
                <span>Explore</span>
              </button>
            </>
          )}

          {activeSub === 'help' && (
            <>
              <button onClick={() => exec(onOpenHelp)} className={rowCls}>
                <span>Keyboard Shortcuts</span>
              </button>
              <button onClick={() => exec(onOpenSettings)} className={rowCls}>
                <span>Configure BYOK Providers</span>
              </button>
              <div className="my-1 mx-1 border-t border-[var(--border-subtle)]" />
              <button
                onClick={() =>
                  exec(() => void window.vesper.openExternal('https://modelcontextprotocol.io'))
                }
                className={rowCls}
              >
                <span>MCP Documentation</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

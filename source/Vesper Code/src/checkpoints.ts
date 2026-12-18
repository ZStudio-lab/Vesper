import fs from 'fs';
import path from 'path';
import { Message } from '../../shared/types';

export interface FileSnapshot {
  relativePath: string;
  existed: boolean;
  content: string | null;
}

export interface TurnCheckpoint {
  turnIndex: number;
  label: string;
  timestamp: number;
  messagesCount: number;
  files: FileSnapshot[];
}

export class CheckpointManager {
  private checkpoints: TurnCheckpoint[] = [];
  private activeTurnFiles: Map<string, FileSnapshot> = new Map();

  beginTurn(turnIndex: number, label: string, messagesCount: number) {
    this.activeTurnFiles = new Map();
    this.checkpoints.push({
      turnIndex,
      label: label.slice(0, 60),
      timestamp: Date.now(),
      messagesCount,
      files: [],
    });
  }

  recordFileBeforeEdit(workspaceRoot: string, relativePath: string) {
    if (!relativePath || this.activeTurnFiles.has(relativePath)) return;
    const full = path.resolve(workspaceRoot, relativePath);
    if (!full.startsWith(path.resolve(workspaceRoot))) return;
    let existed = false;
    let content: string | null = null;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      existed = true;
      try {
        content = fs.readFileSync(full, 'utf8');
      } catch {
        content = null;
      }
    }
    const snap: FileSnapshot = { relativePath, existed, content };
    this.activeTurnFiles.set(relativePath, snap);
    const latest = this.checkpoints[this.checkpoints.length - 1];
    if (latest) {
      latest.files.push(snap);
    }
  }

  list(): TurnCheckpoint[] {
    return [...this.checkpoints];
  }

  rewindTo(
    workspaceRoot: string,
    messages: Message[],
    turnIndex: number,
    mode: 'both' | 'code' | 'chat' = 'both'
  ): { nextMessages: Message[]; restoredFiles: string[] } {
    const targetPos = this.checkpoints.findIndex((c) => c.turnIndex === turnIndex);
    if (targetPos < 0) {
      return { nextMessages: messages, restoredFiles: [] };
    }
    const target = this.checkpoints[targetPos];
    const restoredFiles: string[] = [];

    if (mode === 'both' || mode === 'code') {
      // Restore files in reverse order from latest checkpoint back to targetPos
      for (let i = this.checkpoints.length - 1; i >= targetPos; i--) {
        const cp = this.checkpoints[i];
        for (const f of cp.files) {
          const full = path.resolve(workspaceRoot, f.relativePath);
          if (!full.startsWith(path.resolve(workspaceRoot))) continue;
          if (!f.existed) {
            if (fs.existsSync(full)) fs.rmSync(full, { force: true });
          } else if (f.content !== null) {
            fs.mkdirSync(path.dirname(full), { recursive: true });
            fs.writeFileSync(full, f.content, 'utf8');
          }
          if (!restoredFiles.includes(f.relativePath)) {
            restoredFiles.push(f.relativePath);
          }
        }
      }
    }

    const nextMessages =
      mode === 'both' || mode === 'chat' ? messages.slice(0, target.messagesCount) : messages;
    if (mode === 'both' || mode === 'chat') {
      this.checkpoints = this.checkpoints.slice(0, targetPos);
    }
    return { nextMessages, restoredFiles };
  }
}

import type { VesperApi } from '../../electron/preload';

declare global {
  interface Window {
    vesper: VesperApi;
  }
}

export {};

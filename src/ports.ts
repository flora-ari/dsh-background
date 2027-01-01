import type { BackgroundConfig, RegionName } from './config.js';

export interface ImageLease {
  url: string;
  release(): void;
}

export interface ImageSource {
  acquire(source: string, thumbnail?: boolean): Promise<ImageLease>;
}

export interface MediaStore extends ImageSource {
  importImage(blob: Blob, compress?: boolean): Promise<string>;
  migrate(config: BackgroundConfig, created?: (source: string) => void): Promise<BackgroundConfig>;
  inline(config: BackgroundConfig): Promise<BackgroundConfig>;
  remove(source: string): Promise<void>;
  dispose(): void;
}

export interface RenderOptions {
  media?: ImageSource;
  onFailure?: (source: string, failed: boolean) => void;
}

export interface Playback {
  next(region: RegionName): void;
  select(region: RegionName, index: number): void;
  setPaused(paused: boolean): void;
}

export interface Preferences {
  load(): { config: BackgroundConfig; error?: string };
  subscribe(listener: (config: BackgroundConfig) => void): () => void;
}

export interface SettingsSession extends Preferences, ImageSource {
  importImage(blob: Blob, compress?: boolean): Promise<string>;
  migrate(config: BackgroundConfig): Promise<BackgroundConfig>;
  inline(config: BackgroundConfig): Promise<BackgroundConfig>;
  preview(config: BackgroundConfig): void;
  cancel(): void;
  save(config: BackgroundConfig): void;
  select(region: RegionName, index: number): void;
  focus(region: RegionName): void;
  failed(source: string): boolean;
  subscribeFailures(listener: () => void): () => void;
}

export type Dictionaries = Record<'zh' | 'en', Record<string, string>>;
export interface Language {
  t(key: string, params?: Record<string, string | number>): string;
  subscribe(listener: () => void): () => void;
  getSnapshot(): string;
}

export interface HostActions extends Preferences {
  toggle(): void;
  next(): void;
  togglePause(): void;
  isPaused(): boolean;
  isHidden(): boolean;
}

declare module '@gcos/io' {
  import type { EventMap } from '../../../.gcos/io/typescript/events';

  export function connect(options: { source: string; url?: string }): Promise<void>;
  export function disconnect(): Promise<void>;
  export function emit<K extends keyof EventMap>(event: K, payload: EventMap[K], options?: { transport?: string }): unknown;
  export function on<K extends keyof EventMap>(event: K, handler: (payload: EventMap[K]) => void): () => void;
}

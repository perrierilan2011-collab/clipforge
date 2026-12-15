import type { AppEventMap } from '../shared/types';

type BroadcastFn = (channel: keyof AppEventMap, payload: unknown) => void;
type NotifyFn = (title: string, body: string) => void;

let broadcastFn: BroadcastFn | null = null;
let notifyFn: NotifyFn | null = null;
let trayRefreshFn: (() => void) | null = null;

export function setBroadcaster(fn: BroadcastFn): void {
  broadcastFn = fn;
}

export function broadcast<K extends keyof AppEventMap>(channel: K, payload: AppEventMap[K]): void {
  broadcastFn?.(channel, payload);
}

export function setOsNotifier(fn: NotifyFn): void {
  notifyFn = fn;
}

export function notifyOs(title: string, body: string): void {
  notifyFn?.(title, body);
}

export function setTrayRefresher(fn: () => void): void {
  trayRefreshFn = fn;
}

export function refreshTray(): void {
  trayRefreshFn?.();
}

export function appToast(kind: 'info' | 'success' | 'error' | 'warning', title: string, message?: string): void {
  broadcast('toast', { kind, title, message });
}

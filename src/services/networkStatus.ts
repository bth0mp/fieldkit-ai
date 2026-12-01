import { useSyncExternalStore } from 'react';
import NetInfo from '@react-native-community/netinfo';

let started = false;
let offline = false;
const subscribers = new Set<() => void>();

/** Keeps NetInfo off the network and off the Wi-Fi name, which needs location on Android. Starts once. */
function start(): void {
  if (started) return;
  started = true;
  NetInfo.configure({ reachabilityShouldRun: () => false, shouldFetchWiFiSSID: false });
  NetInfo.addEventListener((state) => {
    const next = state.isConnected === false;
    if (next === offline) return;
    offline = next;
    subscribers.forEach((notify) => notify());
  });
}

function subscribe(notify: () => void): () => void {
  subscribers.add(notify);
  start();
  return () => { subscribers.delete(notify); };
}

/**
 * The one answer to "is the phone offline?" for services and screens. True only while the device reports that
 * it has no connection; an unknown state counts as online.
 */
export function isOffline(): boolean {
  start();
  return offline;
}

export function useOffline(): boolean {
  return useSyncExternalStore(subscribe, () => offline);
}

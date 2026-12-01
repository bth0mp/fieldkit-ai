import { useRemoteServerStore } from '../stores/remoteServerStore';
import { remoteServerManager } from './remoteServerManager';
import { discoverLANServers, type DiscoveredServer } from './networkDiscovery';
import type { RemoteServer } from '../types';
import logger from '../utils/logger';

const getPort = (endpoint: string): string | null => {
  try { return new URL(endpoint).port; } catch { return null; }
};

export type LANOffer =
  | { kind: 'new'; server: DiscoveredServer }
  | { kind: 'moved'; saved: RemoteServer; server: DiscoveredServer };

export interface LANScan {
  /** How many servers answered, including ones already saved. */
  found: number;
  offers: LANOffer[];
}

/**
 * Scans the network and returns what the user can be offered: servers they have not added, and servers
 * they have saved that seem to answer at a new address. Nothing is added or changed here. Throws if the
 * scan itself fails.
 */
export async function scanLANOffers(): Promise<LANScan> {
  const discovered = await discoverLANServers();
  const saved = useRemoteServerStore.getState().servers;
  const savedEndpoints = new Set(saved.map(s => s.endpoint.replace(/\/$/, '')));
  const offers: LANOffer[] = [];
  for (const d of discovered) {
    if (savedEndpoints.has(d.endpoint.replace(/\/$/, ''))) continue;
    const port = getPort(d.endpoint);
    const samePort = port ? saved.find(s => getPort(s.endpoint) === port) : undefined;
    offers.push(samePort ? { kind: 'moved', saved: samePort, server: d } : { kind: 'new', server: d });
  }
  return { found: discovered.length, offers };
}

/** Like scanLANOffers, for a background scan: a failed scan offers nothing. */
export async function findLANOffers(): Promise<LANOffer[]> {
  try {
    return (await scanLANOffers()).offers;
  } catch (error) {
    logger.warn('[LANServerOffer] LAN discovery skipped:', (error as Error).message);
    return [];
  }
}

/** Carries out an offer the user agreed to. */
export async function acceptLANOffer(offer: LANOffer): Promise<void> {
  if (offer.kind === 'new') {
    const added = await remoteServerManager.addServer({
      name: offer.server.name,
      endpoint: offer.server.endpoint,
      providerType: 'openai-compatible',
    });
    remoteServerManager.testConnection(added.id).catch(() => { });
    return;
  }
  const { saved, server } = offer;
  logger.log('[LANServerOffer] Server moved to new IP, updating:', saved.name, '->', server.endpoint);
  await remoteServerManager.updateServer(saved.id, { endpoint: server.endpoint, name: server.name });
  const store = useRemoteServerStore.getState();
  try { await store.discoverModels(saved.id); } catch { /* offline */ }
  if (store.activeServerId === saved.id && store.activeRemoteTextModelId) {
    try {
      await remoteServerManager.setActiveRemoteTextModel(saved.id, store.activeRemoteTextModelId);
    } catch { /* user can re-select */ }
  }
}

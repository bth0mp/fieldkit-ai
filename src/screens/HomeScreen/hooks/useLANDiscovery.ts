import { useCallback } from 'react';
import { showAlert, hideAlert } from '../../../components';
import { findLANOffers, acceptLANOffer, type LANOffer } from '../../../services/lanServerOffer';
import type { HomeScreenNavigationProp } from './types';
import logger from '../../../utils/logger';

interface LANDiscoveryParams {
  navigation: HomeScreenNavigationProp;
  setAlertState: (state: any) => void;
}

const hostOf = (endpoint: string): string => endpoint.replace(/^https?:\/\//, '');

export function useLANDiscovery({ setAlertState }: LANDiscoveryParams) {
  // Offers are shown one at a time; each is acted on only when the user taps the confirm button.
  const showOffer = useCallback((offers: LANOffer[]) => {
    const [offer, ...rest] = offers;
    if (!offer) return;
    const isNew = offer.kind === 'new';
    const next = () => { if (rest.length > 0) setTimeout(() => showOffer(rest), 300); };
    setAlertState(showAlert(
      isNew ? 'Server found' : 'Server moved?',
      isNew
        ? `Found on your network: ${offer.server.name}. Add it to use its models?`
        : `${offer.saved.name} may have moved to ${hostOf(offer.server.endpoint)}. Use the new address?`,
      [
        { text: 'Not now', style: 'cancel', onPress: next },
        {
          text: isNew ? 'Add' : 'Use new address',
          onPress: () => {
            setAlertState(hideAlert());
            acceptLANOffer(offer)
              .catch(e => {
                logger.warn('[HomeScreen] Could not apply found server:', (e as Error).message);
                setAlertState(showAlert('Could not save server', (e as Error).message));
              })
              .finally(next);
          },
        },
      ],
    ));
  }, [setAlertState]);

  const runLANDiscovery = useCallback(async () => {
    showOffer(await findLANOffers());
  }, [showOffer]);

  return { runLANDiscovery };
}

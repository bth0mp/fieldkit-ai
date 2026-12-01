import { useCallback } from 'react';
import { showAlert, hideAlert } from '../components/CustomAlert';
import { acceptLANOffer, type LANOffer } from '../services/lanServerOffer';
import logger from '../utils/logger';

const hostOf = (endpoint: string): string => endpoint.replace(/^https?:\/\//, '');

/**
 * Shows servers found on the network one at a time. Each is acted on only when the user taps its
 * confirm button.
 */
export function useLANOfferAlerts(setAlertState: (state: any) => void) {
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
                logger.warn('[LANOffer] Could not apply found server:', (e as Error).message);
                setAlertState(showAlert('Could not save server', (e as Error).message));
              })
              .finally(next);
          },
        },
      ],
    ));
  }, [setAlertState]);
  return showOffer;
}

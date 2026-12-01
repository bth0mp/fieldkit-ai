import { useCallback } from 'react';
import { findLANOffers } from '../../../services/lanServerOffer';
import { useLANOfferAlerts } from '../../../hooks/useLANOfferAlerts';
import type { HomeScreenNavigationProp } from './types';

interface LANDiscoveryParams {
  navigation: HomeScreenNavigationProp;
  setAlertState: (state: any) => void;
}

export function useLANDiscovery({ setAlertState }: LANDiscoveryParams) {
  const showOffer = useLANOfferAlerts(setAlertState);

  const runLANDiscovery = useCallback(async () => {
    showOffer(await findLANOffers());
  }, [showOffer]);

  return { runLANDiscovery };
}

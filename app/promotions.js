import React, { useEffect } from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import PromotionsScreen from '../src/screens/PromotionsScreen';
import AppSplashScreen from '../src/components/AppSplashScreen';
import { useAuth } from '../src/context/AuthContext';
import { useAppProfile } from '../src/context/AppContext';
import { getLoggedInRoute } from '../src/utils/campusEmail';
import {
  clearPendingPromo,
  extractPromoTokenFromParams,
  savePendingPromo,
} from '../src/utils/pendingPromoStorage';

export default function PromotionsRoute() {
  const { isReady, isLoggedIn, user } = useAuth();
  const { profile } = useAppProfile();
  const params = useLocalSearchParams();
  const incomingToken = extractPromoTokenFromParams(params);
  const targetRoute = isLoggedIn ? getLoggedInRoute(user, profile) : '/';

  useEffect(() => {
    if (!incomingToken) return;
    if (isReady && isLoggedIn && targetRoute === '/home') {
      void clearPendingPromo();
    } else {
      void savePendingPromo(incomingToken);
    }
  }, [isReady, isLoggedIn, targetRoute, incomingToken]);

  if (!isReady || (isLoggedIn && targetRoute === null)) {
    return <AppSplashScreen />;
  }

  if (!isLoggedIn) {
    return <Redirect href="/" />;
  }

  if (targetRoute && targetRoute !== '/home') {
    return <Redirect href={targetRoute} />;
  }

  return <PromotionsScreen />;
}

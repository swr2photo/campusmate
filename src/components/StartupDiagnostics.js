import React, { useEffect } from 'react';
import { usePathname } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { useAppProfile } from '../context/AppContext';
import { useLaunchFinished, useLaunchHolds } from './launch/launchState';
import { installStartupDiagnostics, recordStartupPhase } from '../utils/startupDiagnostics';

export default function StartupDiagnostics() {
  const { isReady, user } = useAuth();
  const { profile } = useAppProfile();
  const finished = useLaunchFinished(), holds = useLaunchHolds(), pathname = usePathname();
  const signedIn = Boolean(user), profileReady = Boolean(profile);
  useEffect(() => { installStartupDiagnostics(); recordStartupPhase('root-mounted'); return () => recordStartupPhase('root-unmounted'); }, []);
  useEffect(() => { recordStartupPhase('auth-state', { ready: isReady, signedIn }); }, [isReady, signedIn]);
  useEffect(() => { recordStartupPhase('profile-state', { profileReady }); }, [profileReady]);
  useEffect(() => { recordStartupPhase('launch-state', { finished, holds }); }, [finished, holds]);
  useEffect(() => {
    const first = String(pathname || '').split('/').filter(Boolean)[0] || 'login';
    const screen = first.includes('verify') ? 'verify' : ['login', 'home', 'chat', 'discover', 'meetup', 'me', 'setup'].includes(first) ? first : 'other';
    recordStartupPhase('route-state', { screen });
  }, [pathname]);
  return null;
}

export function StartupPhase({ phase }) {
  useEffect(() => { recordStartupPhase(phase); }, [phase]);
  return null;
}

import { NotificationInboxProvider } from '../src/context/NotificationInboxContext';
import { WeatherReactiveProvider } from '../src/context/WeatherContext';
import { AnalyticsProvider } from '../src/context/AnalyticsContext';
import React from 'react';
import { AppState, Linking, Platform, StyleSheet, View } from 'react-native';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SystemNavigationBar } from '../modules/system-navigation-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useAppProfile } from '../src/context/AppContext';
import { getLoggedInRoute } from '../src/utils/campusEmail';
import { clearPendingPromo, extractPromoTokenFromUrl, readPendingPromo, savePendingPromo } from '../src/utils/pendingPromoStorage';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { ChatPresenceProvider } from '../src/context/ChatPresenceContext';
import { ChatImageOutboxProvider } from '../src/context/ChatImageOutboxContext';
import { MembershipProvider } from '../src/context/MembershipContext';
import { ConfirmProvider } from '../src/context/ConfirmContext';
import { ToastProvider } from '../src/context/ToastContext';
import { CallProvider } from '../src/context/CallContext';
import { createNavigationTheme, useTheme } from '../src/theme';
import { useIconFontsReady } from '../src/hooks/useIconFonts';
import OfflineBanner from '../src/components/OfflineBanner';
import NotificationManager from '../src/components/NotificationManager';
import AppUpdateModal from '../src/components/AppUpdateModal';
import KeyRestorePrompt from '../src/components/KeyRestorePrompt';
import MfaApprovalHost from '../src/components/MfaApprovalHost';
import AppSplashScreen from '../src/components/AppSplashScreen';
import LaunchOverlay from '../src/components/launch/LaunchOverlay';
import StartupDiagnostics from '../src/components/StartupDiagnostics';
import { recordStartupPhase } from '../src/utils/startupDiagnostics';
import FeedbackHost from '../src/components/feedback/FeedbackHost';
import MaintenanceGate from '../src/components/MaintenanceGate';
import AppErrorBoundary from '../src/components/AppErrorBoundary';
import AppAlertHost from '../src/components/AppAlertHost';
import InAppNotificationHost from '../src/components/InAppNotificationBanner';
import AppTourOverlay from '../src/components/AppTourOverlay';
import AppText from '../src/components/AppText';
import PlusUpsellHost from '../src/components/PlusUpsellSheet';
import MatchCelebrationHost from '../src/components/match/MatchCelebrationHost';
import { AppTourProvider } from '../src/context/AppTourContext';
import { enforcePhonePortraitLock } from '../src/utils/screenOrientation';
import { requireOptionalNativeModule } from 'expo';
import * as SplashScreen from 'expo-splash-screen';
import { finishLaunch } from '../src/components/launch/launchState';
import { androidGlassHeaderOptions, PUSH_ANIMATION } from '../src/components/GlassStackHeader';

let LinkPreviewProvider = React.Fragment;
try {
  const preview = require('expo-router/build/link/preview/LinkPreviewContext');
  if (preview?.LinkPreviewContextProvider) {
    LinkPreviewProvider = preview.LinkPreviewContextProvider;
  }
} catch (_) {}

// Prevent splash screen from auto-hiding before React tree and launch overlay have mounted
if (Platform.OS !== 'web') {
  SplashScreen.preventAutoHideAsync().catch(() => {});
}

class LaunchErrorBoundary extends React.Component {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(err, info) {
    recordStartupPhase('react-error', {}, { name: err?.name, message: err?.message,
      stack: [err?.stack || '', info?.componentStack || ''].join('\n') });
    console.warn('[LaunchOverlay] Recovered from error in LaunchOverlay:', err);
    try {
      SplashScreen.hideAsync().catch(() => {});
      finishLaunch();
    } catch (_) {}
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

function ColdBootGuard({ children }) {
  const { isReady } = useAuth();
  const iconFontsReady = useIconFontsReady();
  const booting = !iconFontsReady || !isReady;
  if (booting) {
    return <AppSplashScreen />;
  }
  return children;
}

/**
 * Captures incoming campusmate:// or trusted promo links across login/setup
 * and opens /promotions cleanly once the user reaches an active session.
 */
function PromoDeepLinkListener() {
  const { isReady, isLoggedIn, user } = useAuth();
  const { profile } = useAppProfile();
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = React.useRef(pathname);
  pathnameRef.current = pathname;
  const [urlRevision, setUrlRevision] = React.useState(0);
  const lastNavigatedTokenRef = React.useRef('');

  React.useEffect(() => {
    let mounted = true;
    const capture = async (rawUrl, isInitial) => {
      const token = extractPromoTokenFromUrl(rawUrl);
      if (!token) return;
      if (isInitial && pathnameRef.current === '/promotions') return;
      await savePendingPromo(token);
      lastNavigatedTokenRef.current = '';
      if (mounted) setUrlRevision((n) => n + 1);
    };

    void Linking.getInitialURL()
      .then((url) => {
        if (url) void capture(url, true);
      })
      .catch(() => {});

    const subscription = Linking.addEventListener('url', (event) => {
      if (event?.url) void capture(event.url, false);
    });

    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  React.useEffect(() => {
    if (!isReady || !isLoggedIn) return;
    if (getLoggedInRoute(user, profile) !== '/home') return;

    let active = true;
    void (async () => {
      const token = await readPendingPromo();
      if (!active || !token) return;
      await clearPendingPromo();
      if (!active) return;
      if (lastNavigatedTokenRef.current === token && pathname === '/promotions') return;
      lastNavigatedTokenRef.current = token;
      const nextTarget = { pathname: '/promotions', params: { promo: token, tab: 'scan' } };
      if (pathname === '/promotions') router.replace(nextTarget);
      else router.push(nextTarget);
    })();

    return () => {
      active = false;
    };
  }, [isReady, isLoggedIn, user, profile, pathname, router, urlRevision]);

  return null;
}

export default function RootLayout() {
  React.useEffect(() => {
    const applyPreferences = () => {
      void enforcePhonePortraitLock();
      // Keep debug tools accessible through the standard gesture/Metro menu,
      // without a floating control covering consent text, photos or the camera.
      if (__DEV__) {
        try { requireOptionalNativeModule('ExpoDevMenu')?.setToolsButtonVisible?.(false); } catch { /* Older host app. */ }
      }
    };
    applyPreferences();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') applyPreferences();
    });
    return () => listener.remove();
  }, []);

  return (
    <AuthProvider>
      <UserPreferences>
        <RootNavigator />
      </UserPreferences>
    </AuthProvider>
  );
}

function UserPreferences({ children }) {
  const { user } = useAuth();
  return (
    <PreferencesProvider userId={user?.id}>
      <AnalyticsProvider>{children}</AnalyticsProvider>
    </PreferencesProvider>
  );
}

function RootNavigator() {
  const { colors, isDark } = useTheme();
  const navigationTheme = createNavigationTheme(isDark ? DarkTheme : DefaultTheme, colors);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.canvas }}>
      <KeyboardProvider>
      <MembershipProvider>
      <AppProvider>
      <ChatImageOutboxProvider>
      <ChatPresenceProvider>
      <NotificationInboxProvider>
      <WeatherReactiveProvider>
        <CallProvider>
          <ToastProvider>
            <ConfirmProvider>
            <SafeAreaProvider>
              <AppTourProvider>
              <ThemeProvider value={navigationTheme}>
              <StatusBar style={isDark ? 'light' : 'dark'} />
              <SystemNavigationBar style={isDark ? 'light' : 'dark'} />
              <ColdBootGuard>
                <AppErrorBoundary>
                  <View style={[{ flex: 1, width: '100%' }, Platform.OS === 'web' && { maxWidth: 760, alignSelf: 'center' }]}>
                  <LinkPreviewProvider>
                  <Stack
                    screenOptions={{
                      ...androidGlassHeaderOptions,
                      headerShown: false,
                      headerShadowVisible: false,
                      headerBackButtonDisplayMode: 'minimal',
                      headerBackTitle: 'ย้อนกลับ',
                      headerTintColor: colors.ink,
                      headerStyle: { backgroundColor: colors.canvas },
                      headerTitle: ({ children }) => (
                        <AppText style={{ color: colors.ink, fontSize: 18, fontWeight: '700' }}>
                          {children}
                        </AppText>
                      ),
                      headerTitleStyle: { color: colors.ink, fontFamily: 'NotoSansThai_700Bold', fontSize: 18 },
                      contentStyle: { backgroundColor: colors.canvas },
                      animation: PUSH_ANIMATION,
                    }}
                  >
                    <Stack.Screen name="index" options={{ animation: 'none' }} />
                    <Stack.Screen name="verify-campus-email" options={{ animation: 'fade', headerShown: false }} />
                    <Stack.Screen
                      name="setup"
                      options={{
                        headerShown: false,
                        title: 'สร้างโปรไฟล์',
                        headerBackVisible: false,
                        gestureEnabled: false,
                      }}
                    />
                    <Stack.Screen name="(tabs)" options={{ animation: 'none', title: 'หน้าหลัก' }} />
                    <Stack.Screen name="profile" options={{ headerShown: true, title: 'แก้ไขโปรไฟล์' }} />
                    <Stack.Screen name="profile-settings" options={{ headerShown: false }} />
                    <Stack.Screen name="profile-photos" options={{ headerShown: false }} />
                    <Stack.Screen name="settings-detail" options={{ headerShown: false }} />
                    <Stack.Screen name="chat-key-backup" options={{ headerShown: false }} />
                    <Stack.Screen name="account-security" options={{ headerShown: true, title: 'บัญชีและความปลอดภัย' }} />
                    <Stack.Screen name="membership" options={{ headerShown: false, title: 'CampusMate Plus' }} />
                    <Stack.Screen name="promotions" options={{ headerShown: false, title: 'โปรโมชั่นพิเศษ' }} />
                    <Stack.Screen name="likes" options={{ headerShown: true, title: 'ถูกใจ' }} />
                    <Stack.Screen name="notifications" options={{ headerShown: true, title: 'แจ้งเตือน' }} />
                    <Stack.Screen name="appointments" options={{ headerShown: true, title: 'ประวัติการนัดหมาย' }} />
                    <Stack.Screen name="party-finder" options={{ headerShown: true, title: 'หาตี้ใน ม.อ.' }} />
                    <Stack.Screen
                      name="discover-profile"
                      options={{ animation: PUSH_ANIMATION, headerShown: false, gestureEnabled: true }}
                    />
                    <Stack.Screen
                      name="chat-room"
                      options={({ route }) => ({
                        animation: route?.params?.entryAnimation === 'popup' ? 'none' : PUSH_ANIMATION,
                        headerShown: false,
                        gestureEnabled: true,
                      })}
                    />
                    <Stack.Screen name="group-chat" options={{ animation: PUSH_ANIMATION, headerShown: false }} />
                    <Stack.Screen
                      name="matching-filters"
                      options={Platform.OS === 'ios' ? {
                        presentation: 'formSheet',
                        sheetAllowedDetents: [0.92],
                        sheetCornerRadius: 24,
                        sheetGrabberVisible: true,
                        headerShown: false,
                        contentStyle: { backgroundColor: colors.canvas },
                      } : {
                        presentation: 'modal',
                        animation: 'slide_from_bottom',
                        headerShown: false,
                        gestureEnabled: false,
                        contentStyle: { backgroundColor: colors.canvas },
                      }}
                    />
                    <Stack.Screen name="about" options={{ headerShown: true, title: 'เกี่ยวกับ CampusMate' }} />
                    <Stack.Screen name="onboarding" options={{ headerShown: false }} />
                    <Stack.Screen name="legal-notice" options={{ headerShown: true, title: 'ข้อกำหนดทางกฎหมาย' }} />
                    <Stack.Screen name="terms" options={{ headerShown: true, title: 'เงื่อนไขการให้บริการ' }} />
                    <Stack.Screen name="privacy-policy" options={{ headerShown: true, title: 'นโยบายความเป็นส่วนตัว' }} />
                    <Stack.Screen name="community-guidelines" options={{ headerShown: true, title: 'นโยบายชุมชนและความปลอดภัย' }} />
                    <Stack.Screen name="profile-visibility" options={{ headerShown: true, title: 'การแสดงโปรไฟล์' }} />
                  </Stack>
                  </LinkPreviewProvider>
                  </View>
                </AppErrorBoundary>
                <OfflineBanner />
                <NotificationManager />
                <AppUpdateModal />
                <KeyRestorePrompt />
                <MfaApprovalHost />
                <PromoDeepLinkListener />
              </ColdBootGuard>
              <AppTourOverlay />
              {__DEV__ ? <StartupDiagnostics /> : null}
              <PlusUpsellHost />
              <MatchCelebrationHost />

              <InAppNotificationHost />
              <AppAlertHost />
              <FeedbackHost />
              {/* Above the app, below the launch moment: maintenance or an outage. */}
              <MaintenanceGate />
              {/* Last, so the cold-start brand moment covers everything. */}
              <LaunchErrorBoundary>
                <LaunchOverlay />
              </LaunchErrorBoundary>
              </ThemeProvider>
              </AppTourProvider>
            </SafeAreaProvider>
            </ConfirmProvider>
          </ToastProvider>
        </CallProvider>
      </WeatherReactiveProvider>
      </NotificationInboxProvider>
      </ChatPresenceProvider>
      </ChatImageOutboxProvider>
      </AppProvider>
      </MembershipProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

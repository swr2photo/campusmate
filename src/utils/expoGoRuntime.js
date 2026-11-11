import Constants from 'expo-constants';

/**
 * Expo Go cannot ship this project's custom native UI (Native Tabs, SwiftUI
 * Host scenes). Detect the store client only — never treat every Metro
 * development session as Expo Go, or development builds lose their native screens.
 */
export function isExpoGoRuntime() {
  return (
    Constants.appOwnership === 'expo'
    || Constants.executionEnvironment === 'storeClient'
  );
}

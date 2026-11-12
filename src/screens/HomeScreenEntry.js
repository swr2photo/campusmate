import React from 'react';
import { isExpoGoRuntime } from '../utils/expoGoRuntime';

// Isolate the SwiftUI home scene in the crashing Expo Go host, while
// installed builds retain the full native SwiftUI experience.
export const USE_EXPO_GO_HOME = isExpoGoRuntime();

const HomeScreen = USE_EXPO_GO_HOME
  ? require('campusmate-exact/./HomeScreen.js').default
  : require('./HomeScreen').default;

export default function HomeScreenEntry(props) {
  return <HomeScreen {...props} />;
}


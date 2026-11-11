import { NativeModules, Platform } from 'react-native';
import { isExpoGoRuntime } from '../utils/expoGoRuntime';

let runtime;

export function hasNativeCallRuntime() {
  return (Platform.OS === 'ios' || Platform.OS === 'android')
    && !isExpoGoRuntime()
    && Boolean(NativeModules.WebRTCModule && NativeModules.LivekitReactNativeModule);
}

export function initializeNativeCallRuntime() {
  if (!hasNativeCallRuntime()) return null;
  if (runtime) return runtime;

  try {
    const liveKit = require('@livekit/react-native');
    const webRTC = require('@livekit/react-native-webrtc');
    const client = require('livekit-client');
    if (typeof liveKit.registerGlobals !== 'function' || !client.Room || !webRTC.RTCPeerConnection) return null;
    liveKit.registerGlobals();
    runtime = { liveKit, webRTC, client };
    return runtime;
  } catch {
    return null;
  }
}

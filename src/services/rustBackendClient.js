import { fetch } from 'expo/fetch';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createRustBackendClient, normalizeRustOrigin } from './rustBackendProtocol.mjs';
import { performPasskeyMfa } from './passkeyMfa';

// This is an isolated migration client. The full app stays on its existing
// backend until every feature's data and authorization contract is migrated.
let client;
export function getRustBackendClient() {
  if (client) return client;
  let baseURL = process.env.EXPO_PUBLIC_RUST_BACKEND_URL;
  if (!baseURL || baseURL.includes('campusmate-backend-502731779521.fly.dev')) {
    baseURL = 'https://api.getcampusmate.app';
  }
  // Separate credentials for separate HTTPS endpoints. Web sessions stay in memory.
  const origin = normalizeRustOrigin(baseURL);
  const endpointKey = Array.from(origin, char => char.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  const key = `campusmate.native.session.${endpointKey}`;
  let webSession = null;
  // Silent key recovery needs an existing session while the screen is locked.
  // Keep credentials device-bound and unavailable before the first unlock.
  const sessionOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
  const storage = Platform.OS === 'web' ? {
    read: async () => webSession, write: async value => { webSession = value; }, clear: async () => { webSession = null; },
  } : {
    read: async () => {
      let raw = await SecureStore.getItemAsync(key, sessionOptions);
      if (raw) {
        // Upgrade accessibility for sessions written by older builds. An
        // inability to update must not prevent normal foreground sign-in.
        try { await SecureStore.setItemAsync(key, raw, sessionOptions); } catch {}
      }
      if (!raw) {
        const legacyOrigin = 'https://campusmate-backend-502731779521.fly.dev';
        const legacyKey = `campusmate.native.session.${Array.from(legacyOrigin, c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')}`;
        raw = await SecureStore.getItemAsync(legacyKey);
        if (raw) {
          try {
            await SecureStore.setItemAsync(key, raw, sessionOptions);
            await SecureStore.deleteItemAsync(legacyKey);
          } catch {}
        }
      }
      return raw ? JSON.parse(raw) : null;
    },
    write: value => SecureStore.setItemAsync(key, JSON.stringify(value), sessionOptions),
    clear: () => SecureStore.deleteItemAsync(key),
  };
  client = createRustBackendClient({ baseURL, fetch, storage, performSecondFactor: performPasskeyMfa });
  return client;
}

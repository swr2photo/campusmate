import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { useAuth } from './AuthContext';
import { showInAppNotification } from '../components/InAppNotificationBanner';
import {
  enqueueOfflineOperation,
  flushOfflineQueue,
  getOfflineQueueCount,
  isRetryableNetworkError,
  isServerTroubleError,
  subscribeOfflineQueueChanges,
} from '../services/offlineStorage';

// How long the "server trouble" banner outlives the last backend failure.
const SERVER_TROUBLE_TTL_MS = 45000;

export const AppSyncContext = createContext(null);
export const AppConnectivityContext = createContext(null);
export const AppSyncBridgeContext = createContext(null);

/**
 * Isolated Network + Offline Sync domain provider.
 *
 * Isolates all high-frequency sync state (`isSyncing`, `pendingSyncCount`,
 * `lastSyncedAt`, `lastSyncError`, `serverTrouble`, `serverTroubleAt`) into its
 * own provider so sync queue flushes and trouble timers never re-execute the
 * main `AppCoreProvider` hook tree.
 */
export function AppSyncProvider({ children }) {
  const { user } = useAuth();
  const [isOnline, setIsOnline] = useState(true);
  const [networkReady, setNetworkReady] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [lastSyncError, setLastSyncError] = useState(null);
  const [serverTroubleAt, setServerTroubleAt] = useState(0);
  const [serverTrouble, setServerTrouble] = useState(false);
  const [hydratedUserId, setHydratedUserId] = useState(null);

  const activeUserIdRef = useRef(user?.id);
  activeUserIdRef.current = user?.id;
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;
  const pendingSyncCountRef = useRef(pendingSyncCount);
  pendingSyncCountRef.current = pendingSyncCount;
  const previousOnlineRef = useRef(true);
  const networkReadyRef = useRef(false);
  const flushingQueueRef = useRef(false);
  const handlersRef = useRef({
    executeQueuedOperation: null,
    onReconnect: null,
    onSyncedSuccess: null,
    onMessageSyncStatus: null,
  });

  useEffect(() => {
    let active = true;
    const updateNetworkState = (state) => {
      if (!active) return;
      const nextOnline = state.isConnected !== false && (Boolean(state.isConnected) || state.isInternetReachable !== false);
      if (networkReadyRef.current && !previousOnlineRef.current && nextOnline) {
        handlersRef.current.onReconnect?.();
        showInAppNotification({
          title: 'เชื่อมต่อแล้ว',
          message: 'กลับมาเชื่อมต่ออินเทอร์เน็ตแล้ว',
          tone: 'success',
          icon: 'wifi',
        });
      } else if (networkReadyRef.current && previousOnlineRef.current && !nextOnline) {
        showInAppNotification({
          title: 'ขาดการเชื่อมต่อ',
          message: 'คุณกำลังใช้งานในโหมดออฟไลน์',
          tone: 'warning',
          icon: 'wifi.slash',
        });
      }
      previousOnlineRef.current = nextOnline;
      networkReadyRef.current = true;
      isOnlineRef.current = nextOnline;
      setIsOnline(nextOnline);
      setNetworkReady(true);
    };
    const unsubscribe = NetInfo.addEventListener(updateNetworkState);
    NetInfo.fetch().then(updateNetworkState).catch(() => setNetworkReady(true));
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user?.id) {
      setPendingSyncCount(0);
      setHydratedUserId(null);
    }
  }, [user?.id]);

  const refreshQueueCount = useCallback(async () => {
    const uid = activeUserIdRef.current;
    if (!uid) return 0;
    const count = await getOfflineQueueCount(uid);
    if (activeUserIdRef.current === uid) setPendingSyncCount(count);
    return count;
  }, []);

  const queueOperation = useCallback(async (type, payload, options) => {
    const uid = activeUserIdRef.current;
    if (!uid) throw new Error('กรุณาเข้าสู่ระบบก่อนใช้งานออฟไลน์');
    await enqueueOfflineOperation(uid, type, payload, options);
    await refreshQueueCount();
    return { queued: true };
  }, [refreshQueueCount]);

  useEffect(() => subscribeOfflineQueueChanges((changedUserId) => {
    if (changedUserId === user?.id && activeUserIdRef.current === user?.id) {
      void refreshQueueCount();
    }
  }), [refreshQueueCount, user?.id]);

  const runOrQueue = useCallback(async (type, payload, execute, options) => {
    if (!isOnlineRef.current) return queueOperation(type, payload, options);
    try {
      return await execute();
    } catch (error) {
      if (!isRetryableNetworkError(error)) throw error;
      setLastSyncError(error);
      return queueOperation(type, payload, options);
    }
  }, [queueOperation]);

  const syncNow = useCallback(async () => {
    const uid = activeUserIdRef.current;
    if (!uid || !isOnlineRef.current || flushingQueueRef.current) return;
    const executeQueuedOperation = handlersRef.current.executeQueuedOperation;
    if (typeof executeQueuedOperation !== 'function') return;
    const queueCount = await getOfflineQueueCount(uid);
    if (queueCount === 0) {
      setPendingSyncCount(0);
      setLastSyncError(null);
      return;
    }
    flushingQueueRef.current = true;
    setIsSyncing(true);
    setLastSyncError(null);
    try {
      const result = await flushOfflineQueue(uid, async (operation) => {
        if (activeUserIdRef.current !== uid) {
          throw Object.assign(new Error('Account changed'), { code: 'cancelled' });
        }
        await executeQueuedOperation(operation);
        handlersRef.current.onMessageSyncStatus?.(uid, operation, 'sent');
      });
      if (activeUserIdRef.current !== uid) return;
      result.failed.forEach(({ operation }) => {
        handlersRef.current.onMessageSyncStatus?.(uid, operation, 'failed');
      });
      setPendingSyncCount(result.pendingCount);
      if (result.syncedCount > 0) {
        setLastSyncedAt(Date.now());
        handlersRef.current.onSyncedSuccess?.();
        showInAppNotification({
          title: 'ซิงค์ข้อมูลสำเร็จ',
          message: `ส่งข้อมูลที่ค้างไว้ ${result.syncedCount} รายการเรียบร้อยแล้ว`,
          tone: 'success',
          icon: 'arrow.clockwise',
        });
      }
      if (result.retryableError) setLastSyncError(result.retryableError);
      else if (result.failed.length) setLastSyncError(result.failed[0].error);
    } catch (error) {
      if (activeUserIdRef.current !== uid) return;
      setLastSyncError(error);
      await refreshQueueCount();
    } finally {
      flushingQueueRef.current = false;
      if (activeUserIdRef.current === uid) setIsSyncing(false);
    }
  }, [refreshQueueCount]);

  useEffect(() => {
    if (isOnline && hydratedUserId === user?.id && user?.id) void syncNow();
  }, [hydratedUserId, isOnline, syncNow, user?.id]);

  useEffect(() => {
    if (
      !isOnline
      || isSyncing
      || pendingSyncCount === 0
      || hydratedUserId !== user?.id
      || !user?.id
    ) return undefined;

    const retryTimer = setTimeout(() => {
      void syncNow();
    }, lastSyncError ? 15000 : 1000);
    return () => clearTimeout(retryTimer);
  }, [hydratedUserId, isOnline, isSyncing, lastSyncError, pendingSyncCount, syncNow, user?.id]);

  useEffect(() => {
    if (!serverTroubleAt) return undefined;
    setServerTrouble(true);
    const timer = setTimeout(() => setServerTrouble(false), SERVER_TROUBLE_TTL_MS);
    return () => clearTimeout(timer);
  }, [serverTroubleAt]);

  const noteServerTrouble = useCallback((error) => {
    if (isServerTroubleError(error)) setServerTroubleAt(Date.now());
  }, []);

  const registerSyncHandlers = useCallback((nextHandlers) => {
    handlersRef.current = { ...handlersRef.current, ...nextHandlers };
  }, []);

  const syncBridge = useMemo(() => ({
    isOnlineRef,
    pendingSyncCountRef,
    queueOperation,
    runOrQueue,
    syncNow,
    refreshQueueCount,
    noteServerTrouble,
    registerSyncHandlers,
    setHydratedUserId,
    setLastSyncedAt,
    setPendingSyncCount,
  }), [noteServerTrouble, queueOperation, refreshQueueCount, registerSyncHandlers, runOrQueue, syncNow]);

  const connectivitySlice = useMemo(
    () => ({ isOnline, networkReady }),
    [isOnline, networkReady],
  );

  const syncSlice = useMemo(() => ({
    isOnline,
    isSyncing,
    lastSyncError,
    lastSyncedAt,
    networkReady,
    pendingSyncCount,
    serverTrouble: isOnline && serverTrouble,
  }), [isOnline, isSyncing, lastSyncError, lastSyncedAt, networkReady, pendingSyncCount, serverTrouble]);

  return (
    <AppSyncBridgeContext.Provider value={syncBridge}>
      <AppConnectivityContext.Provider value={connectivitySlice}>
        <AppSyncContext.Provider value={syncSlice}>
          {children}
        </AppSyncContext.Provider>
      </AppConnectivityContext.Provider>
    </AppSyncBridgeContext.Provider>
  );
}

export function useAppSyncBridge() {
  return useContext(AppSyncBridgeContext);
}

export function useAppConnectivity() {
  return useContext(AppConnectivityContext) || { isOnline: true, networkReady: false };
}

export const OFFLINE_RETRY_BASE_MS = 1000;
export const OFFLINE_RETRY_MAX_MS = 60000;

export function offlineRetryDelayMs(attempts) {
  return Math.min(OFFLINE_RETRY_MAX_MS, OFFLINE_RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1));
}

export function isOperationDue(operation, now) {
  return !(Number(operation?.nextAttemptAt) > now);
}
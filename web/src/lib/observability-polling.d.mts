export function createObservabilityPoller<T>(options: {
  load: () => Promise<T>;
  onData: (data: T) => void;
  onError: (error: unknown) => void;
  intervalMs: number;
}): { refresh(): void; dispose(): void };

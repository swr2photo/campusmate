import { isStreamUnauthorized, streamAuth } from './api';

export type RealtimeTopic = 'conversations' | 'messages' | 'decisions' | 'notifications' | 'parties' | 'group-messages' | 'calls' | 'profile' | 'account' | 'membership' | 'appointments' | 'blocks' | 'mfa' | 'presence' | 'preferences' | 'resync';

type ChangeSignal = { topic: RealtimeTopic; id?: string };

const RECONNECT_MIN_MS = 5_000;
const RECONNECT_MAX_MS = 120_000;

let eventsUnavailable = false;

function parseEventBlock(block: string): { event: string; data: string } | null {
  let event = 'message';
  const dataLines: string[] = [];
  for (const line of block.split('\n')) {
    if (!line || line.startsWith(':')) continue;
    const separator = line.indexOf(':');
    const field = separator === -1 ? line : line.slice(0, separator);
    const value = separator === -1 ? '' : line.slice(separator + 1).replace(/^ /, '');
    if (field === 'event') event = value;
    else if (field === 'data') dataLines.push(value);
  }
  if (!dataLines.length && event === 'message') return null;
  return { event, data: dataLines.join('\n') };
}

function toSignal(data: string): ChangeSignal | null {
  try {
    const parsed = JSON.parse(data) as { topic?: unknown; id?: unknown };
    if (typeof parsed.topic !== 'string') return null;
    return { topic: parsed.topic as RealtimeTopic, id: typeof parsed.id === 'string' ? parsed.id : undefined };
  } catch {
    return null;
  }
}

export function subscribeRealtime(onChange: (signal: ChangeSignal) => void): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let delay = RECONNECT_MIN_MS;
  let timer: number | null = null;

  if (eventsUnavailable) return () => {};

  const schedule = () => {
    if (stopped || eventsUnavailable) return;
    timer = window.setTimeout(() => void connect(), delay);
    delay = Math.min(delay * 2, RECONNECT_MAX_MS);
  };

  const connect = async () => {
    timer = null;
    if (stopped) return;
    controller = new AbortController();
    try {
      const { url, token } = await streamAuth('/v1/events');
      const response = await fetch(url, {
        method: 'GET',
        redirect: 'error',
        cache: 'no-store',
        signal: controller.signal,
        headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
      });
      if (response.status === 503) {
        eventsUnavailable = true;
        throw new Error('events 503');
      }
      if (!response.ok || !response.body) throw new Error(`events ${response.status}`);
      delay = RECONNECT_MIN_MS;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n?/g, '\n');
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const parsed = parseEventBlock(block);
          if (parsed?.event === 'change') {
            const signal = toSignal(parsed.data);
            if (signal) onChange(signal);
          } else if (parsed?.event === 'resync') {
            onChange({ topic: 'resync' });
          }
          boundary = buffer.indexOf('\n\n');
        }
      }
    } catch (failure) {
      if (stopped || (failure instanceof DOMException && failure.name === 'AbortError')) return;
      if (isStreamUnauthorized(failure)) delay = RECONNECT_MAX_MS;
    } finally {
      controller = null;
    }
    schedule();
  };

  void connect();

  return () => {
    stopped = true;
    if (timer !== null) window.clearTimeout(timer);
    controller?.abort();
  };
}
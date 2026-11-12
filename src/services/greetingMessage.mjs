export const GREETING_MAX_LENGTH = 200;

export function normalizeGreeting(value) {
  if (typeof value !== 'string') return '';
  const collapsed = value.replace(/\s+/g, ' ').trim();
  return Array.from(collapsed).slice(0, GREETING_MAX_LENGTH).join('');
}

export function createGreetingDraft(candidateId, value) {
  if (!candidateId) return null;
  const text = normalizeGreeting(value);
  return text ? { candidateId, text } : null;
}

export function takeGreetingFor(draft, candidateId) {
  if (!draft || draft.candidateId !== candidateId) return { text: '', rest: draft || null };
  return { text: draft.text, rest: null };
}
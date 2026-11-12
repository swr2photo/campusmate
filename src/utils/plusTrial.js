export function trialStatus(config, now = Date.now()) {
  if (!config || config.enabled !== true) return null;
  const startsAt = Number.isSafeInteger(config.startsAt) ? config.startsAt : 0;
  const endsAt = Number.isSafeInteger(config.endsAt) ? config.endsAt : 0;
  if (!startsAt || !endsAt || now < startsAt || now > endsAt) return null;
  return { endsAt, days: 7 };
}
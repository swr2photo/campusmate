export function findRetiredEnvelopeDevice(envelopeDeviceIds, activeDeviceIds, identityDeviceId) {
  return envelopeDeviceIds.find(
    (deviceId) => deviceId !== identityDeviceId && !activeDeviceIds.includes(deviceId)
  ) ?? null;
}

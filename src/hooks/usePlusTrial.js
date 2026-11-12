import { useEffect, useState } from 'react';
import { RUST_BACKEND, publicRpc } from '../services/rust/backend';
import { trialStatus } from '../utils/plusTrial';

export function usePlusTrial() {
  const [config, setConfig] = useState(null);
  useEffect(() => {
    if (!RUST_BACKEND) return undefined;
    let active = true;
    publicRpc('getAppConfig', { id: 'plusTrial' })
      .then((result) => { if (active) setConfig(result?.config || null); })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  return trialStatus(config);
}
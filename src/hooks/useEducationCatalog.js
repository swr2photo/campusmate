import { useEffect, useState } from 'react';
import { EDUCATION_INSTITUTIONS } from '../data/education';
import { RUST_BACKEND, rustClient } from '../services/rust/backend';

// Keep the bundled reference visible during refresh/offline use; never confuse
// a failed request with an empty faculty directory. Backend validates saves.
export function useEducationCatalog(accountId) {
  const [catalog, setCatalog] = useState(EDUCATION_INSTITUTIONS);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!RUST_BACKEND || !accountId) return undefined;
    let active = true;
    setError(null);
    rustClient().request('/v1/education').then(rows => {
      if (!Array.isArray(rows) || !rows.length || rows.some(row => typeof row.id !== 'string' || typeof row.name !== 'string'
        || !Array.isArray(row.domains) || !row.domains.every(x => typeof x === 'string')
        || !Array.isArray(row.faculties) || !row.faculties.every(x => typeof x === 'string'))) throw new Error('ข้อมูลสถาบันไม่ถูกต้อง');
      if (active) setCatalog(rows);
    }).catch(() => { if (active) setError('กำลังใช้รายการสถาบันที่บันทึกไว้ เนื่องจากโหลดรายการล่าสุดไม่สำเร็จ'); });
    return () => { active = false; };
  }, [accountId]);
  return { catalog, error };
}

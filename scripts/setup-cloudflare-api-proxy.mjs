import { resolve } from 'node:path';

const API = 'https://api.cloudflare.com/client/v4';
const ZONE_ID = process.env.CLOUDFLARE_ZONE_ID || '3dd0f976f772d6bfb28fc82710a63a9c';
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;

async function setupCloudflareProxy() {
  console.log('====================================================');
  console.log(' ตั้งค่า Cloudflare Proxy & WAF สำหรับ CampusMate API');
  console.log('====================================================\n');

  if (!TOKEN) {
    console.error('กรุณาระบุ CLOUDFLARE_API_TOKEN ก่อนรันสคริปต์นี้');
    console.log('ตัวอย่าง: $env:CLOUDFLARE_API_TOKEN="your_token_here"; node scripts/setup-cloudflare-api-proxy.mjs');
    process.exit(1);
  }

  const headers = {
    Authorization: `Bearer ${TOKEN}`,
    'Content-Type': 'application/json',
  };

  // 1. ตรวจสอบ DNS records ปัจจุบัน
  console.log(`[1/4] ตรวจสอบ DNS Records ใน Zone ${ZONE_ID}...`);
  const listRes = await fetch(`${API}/zones/${ZONE_ID}/dns_records?per_page=100`, { headers });
  const listData = await listRes.json();
  if (!listData.success) {
    console.error('ดึงข้อมูล DNS records ล้มเหลว:', listData.errors);
    process.exit(1);
  }

  const records = listData.result || [];

  // 2. จัดการ CNAME api -> pe05ld3.campusmate-backend-502731779521.fly.dev (Proxied: true)
  const existingCname = records.find(r => r.name === 'api.getcampusmate.app' && r.type === 'CNAME');
  if (existingCname) {
    console.log(`[2/4] อัปเดต CNAME api.getcampusmate.app (เปิด Cloudflare Proxy)...`);
    const patchRes = await fetch(`${API}/zones/${ZONE_ID}/dns_records/${existingCname.id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        type: 'CNAME',
        name: 'api',
        content: 'pe05ld3.campusmate-backend-502731779521.fly.dev',
        proxied: true,
        ttl: 1,
      }),
    });
    const patchData = await patchRes.json();
    if (patchData.success) {
      console.log('  ✓ CNAME api.getcampusmate.app ได้รับการอัปเดต (Proxied: true)');
    } else {
      console.error('  ✗ อัปเดต CNAME ล้มเหลว:', patchData.errors);
    }
  } else {
    console.log(`[2/4] สร้าง CNAME api.getcampusmate.app (เปิด Cloudflare Proxy)...`);
    const postRes = await fetch(`${API}/zones/${ZONE_ID}/dns_records`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        type: 'CNAME',
        name: 'api',
        content: 'pe05ld3.campusmate-backend-502731779521.fly.dev',
        proxied: true,
        ttl: 1,
      }),
    });
    const postData = await postRes.json();
    if (postData.success) {
      console.log('  ✓ สร้าง CNAME api.getcampusmate.app เรียบร้อย (Proxied: true)');
    } else {
      console.error('  ✗ สร้าง CNAME ล้มเหลว:', postData.errors);
    }
  }

  // 3. จัดการ TXT _fly-ownership.api -> app-pe05ld3
  const existingTxt = records.find(r => r.name.startsWith('_fly-ownership.api') && r.type === 'TXT');
  if (existingTxt) {
    console.log(`[3/4] ตรวจสอบ TXT Ownership Record...`);
    if (existingTxt.content === 'app-pe05ld3') {
      console.log('  ✓ TXT Ownership record มีอยู่แล้วและถูกต้อง');
    } else {
      const updateTxtRes = await fetch(`${API}/zones/${ZONE_ID}/dns_records/${existingTxt.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          type: 'TXT',
          name: '_fly-ownership.api',
          content: 'app-pe05ld3',
          ttl: 1,
        }),
      });
      const updateTxtData = await updateTxtRes.json();
      if (updateTxtData.success) {
        console.log('  ✓ อัปเดต TXT Ownership record สำเร็จ');
      } else {
        console.error('  ✗ อัปเดต TXT ล้มเหลว:', updateTxtData.errors);
      }
    }
  } else {
    console.log(`[3/4] สร้าง TXT Ownership Record...`);
    const postTxtRes = await fetch(`${API}/zones/${ZONE_ID}/dns_records`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        type: 'TXT',
        name: '_fly-ownership.api',
        content: 'app-pe05ld3',
        ttl: 1,
      }),
    });
    const postTxtData = await postTxtRes.json();
    if (postTxtData.success) {
      console.log('  ✓ สร้าง TXT Ownership record สำเร็จ');
    } else {
      console.error('  ✗ สร้าง TXT ล้มเหลว:', postTxtData.errors);
    }
  }

  // 4. ตรวจสอบ SSL/TLS Setting (ควรเป็น Full หรือ Full Strict)
  console.log(`[4/4] ตรวจสอบการตั้งค่า SSL/TLS บน Cloudflare...`);
  const sslRes = await fetch(`${API}/zones/${ZONE_ID}/settings/ssl`, { headers });
  const sslData = await sslRes.json();
  if (sslData.success) {
    console.log(`  โหมด SSL ปัจจุบัน: ${sslData.result?.value}`);
    if (sslData.result?.value !== 'full' && sslData.result?.value !== 'strict') {
      console.log('  กำลังปรับเป็นโหมด "full" เพื่อให้คุยกับ Fly.io ได้อย่างปลอดภัย...');
      await fetch(`${API}/zones/${ZONE_ID}/settings/ssl`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ value: 'full' }),
      });
      console.log('  ✓ ปรับโหมด SSL เป็น "full" สำเร็จ');
    }
  }

  console.log('\n====================================================');
  console.log(' สรุปผล: Cloudflare Proxy ถูกตั้งค่าให้ชี้ไปยัง API แล้ว');
  console.log(' Hostname: https://api.getcampusmate.app');
  console.log('====================================================\n');
}

setupCloudflareProxy().catch(err => {
  console.error('[ERROR]', err);
  process.exit(1);
});

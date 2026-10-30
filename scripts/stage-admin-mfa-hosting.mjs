import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
const site = 'https://getcampusmate.app', stage = path.resolve('artifacts/admin-mfa-20261025/hosting'), dest = path.join(stage, 'public');
mkdirSync(stage, { recursive: true }); cpSync('public', dest, { recursive: true });
const config = JSON.parse(readFileSync('firebase.json', 'utf8'));
writeFileSync(path.join(stage, 'firebase.json'), JSON.stringify({ hosting: { ...config.hosting, public: 'public' } }, null, 2));
const preserved = [], queue = [];
async function live(file) {
  const response = await fetch(`${site}/${file}`, { cache: 'no-store', signal: AbortSignal.timeout(25000) });
  if (!response.ok || new URL(response.url).origin !== site) throw Error(`Cannot preserve live file: ${file} (${response.status})`);
  return response;
}
for (const file of ['index.html', 'reset.html', 'email-verified.html', 'auth-action.html']) {
  const html = await (await live(file)).text(); writeFileSync(path.join(dest, file), html); preserved.push(file);
  for (const match of html.matchAll(/(?:src|href)=["'](\/hosted-assets\/[^"']+)["']/g)) queue.push(match[1].slice(1));
}
const visited = new Set();
while (queue.length) {
  const file = queue.shift(); if (visited.has(file)) continue; visited.add(file);
  const target = path.resolve(dest, file); if (!target.startsWith(dest + path.sep)) throw Error('Invalid public path');
  if (!existsSync(target)) { const response = await live(file); mkdirSync(path.dirname(target), { recursive: true }); writeFileSync(target, Buffer.from(await response.arrayBuffer())); }
  if (file.endsWith('.js') || file.endsWith('.css')) {
    const text = readFileSync(target, 'utf8');
    for (const match of text.matchAll(/["'](\.\/[^"'()\s]+\.(?:js|css))["']/g)) queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(file), match[1])));
  }
}
writeFileSync(path.resolve('artifacts/admin-mfa-20261025/hosting-stage.json'), JSON.stringify({ preserved, referencedAssets: visited.size }, null, 2));
console.log(`Admin hosting staged; preserved ${preserved.length} live pages and checked ${visited.size} referenced assets.`);

import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, '../functions/.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    let v = trimmed.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

import {getEmailSendingConfig,isEmailSendingConfigured} from '../functions/campusEmailMailer.js';
if(!process.argv.includes('--apply'))throw new Error('Load functions/.env and pass --apply');
if(!isEmailSendingConfigured())throw new Error('SMTP credentials are missing');
const c=getEmailSendingConfig();
const payload=JSON.stringify({SMTP_HOST:c.smtpHost,SMTP_PORT:String(c.smtpPort),SMTP_USER:c.smtpUser,SMTP_PASS:c.smtpPass,CAMPUS_EMAIL_FROM:c.fromAddress,CAMPUS_EMAIL_FROM_NAME:c.fromName,RESEND_API_KEY:c.resendApiKey||''});
const call=(args,input)=>process.platform==='win32'?spawnSync('cmd.exe',['/d','/s','/c',`gcloud ${args.join(' ')}`],{input,encoding:'utf8'}):spawnSync('gcloud',args,{input,encoding:'utf8'});
const secret='CAMPUSMATE_ADMIN_SMTP_CONFIG',project='--project=campusmate-7f1ab';
const existing=call(['secrets','describe',secret,project,'--format=value(name)']);
const result=existing.status===0?call(['secrets','versions','add',secret,project,'--data-file=-','--quiet'],payload):call(['secrets','create',secret,project,'--replication-policy=automatic','--data-file=-','--quiet'],payload);
if(result.status!==0)throw new Error('Secret Manager update failed; SMTP credentials were not printed');
console.log(JSON.stringify({configured:true,secret,sender:c.fromAddress}));

import {useEffect,useState} from 'react';
import type {AdminApi} from './admin-users';
type Row=Record<string,any>;

function normalizeRemoteParameters(raw: any): Row[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    return Object.entries(raw).map(([key, val]: [string, any]) => {
      if (val && typeof val === 'object' && 'key' in val) return val;
      const type = typeof val === 'boolean' ? 'BOOLEAN' : typeof val === 'number' ? 'NUMBER' : 'STRING';
      return {
        key,
        type,
        value: typeof val === 'string' ? val : JSON.stringify(val),
        description: '',
        conditional: false,
        usedByApp: true,
      };
    });
  }
  return [];
}

export function AdvancedSettings({settings,api,busy,onRefresh,onNotice}:{settings:Row;api:AdminApi;busy:boolean;onRefresh:()=>Promise<void>;onNotice:(s:string)=>void}){
 const [ops,setOps]=useState<Row>({}),[values,setValues]=useState<Row>({}),[working,setWorking]=useState(false),[error,setError]=useState(''),[checked,setChecked]=useState(false);
 const params = normalizeRemoteParameters(settings.remoteParameters);

 useEffect(()=>{
   setOps(settings.opsConfig||{});
   setValues(Object.fromEntries(params.map((p:Row)=>[p.key,p.value??''])));
   setChecked(false);
 },[settings]);

 const patch=Object.fromEntries(params.filter((p:Row)=>values[p.key]!==undefined&&values[p.key]!==String(p.value??'')).map((p:Row)=>[p.key,values[p.key]]));
 const run=async(fn:()=>Promise<void>)=>{setWorking(true);setError('');try{await fn();}catch(e:any){setError(e.message||'บันทึกไม่สำเร็จ');}finally{setWorking(false);}};

 return <>{error&&<div className="error" role="alert">{error}</div>}<section className="panel"><h2>การส่งอีเมลและประกาศจากแอดมิน</h2><p className="muted">มีผลทันทีต่อคำขอใหม่บนเซิร์ฟเวอร์ การปิดประกาศไม่กระทบคำเตือนด้านความปลอดภัยจากรายงาน</p><label className="toggle"><span>เปิดให้แอดมินส่งแจ้งเตือนแบบกำหนดเอง</span><input type="checkbox" checked={ops.customNotificationsEnabled===true} onChange={e=>setOps({...ops,customNotificationsEnabled:e.target.checked})}/></label><div className="form-grid">{[['maxNotificationRecipients','เพดานผู้รับต่อการส่งประกาศ',1,1000],['notificationCooldownSeconds','เว้นระยะการส่งประกาศ (วินาที)',30,3600],['adminEmailCooldownSeconds','เว้นระยะอีเมลประเภทเดิมต่อบัญชี (วินาที)',60,3600]].map(([key,label,min,max]:any)=><label key={key}>{label}<input aria-label={label} type="number" min={min} max={max} value={ops[key]??''} onChange={e=>setOps({...ops,[key]:Number(e.target.value)})}/><small className="muted">ช่วงที่รองรับ {min}–{max}</small></label>)}</div><button className="primary" disabled={busy||working} onClick={()=>{if(window.confirm('บันทึกนโยบายการส่งอีเมลและประกาศสำหรับระบบจริงหรือไม่?'))void run(async()=>{await api('saveOperations',{config:ops,revision:settings.opsRevision});await onRefresh();onNotice('บันทึกนโยบายการจัดการแล้ว');});}}>บันทึกนโยบายการส่ง</button></section><section className="panel"><h2>แก้ไข Remote Config แบบละเอียด</h2><p className="muted">แก้ค่าปริยายของพารามิเตอร์ที่มีอยู่ เงื่อนไขเฉพาะกลุ่มเดิมยังคงอยู่ แอปที่ติดตั้งอยู่รองรับการโทรและ Spotify ผ่านค่าด้านล่าง ส่วนพารามิเตอร์อื่นมีผลเมื่อมีโค้ดอ่านค่านั้น</p><div className="remote-editor">{params.map((p:Row)=><div className="remote-parameter" key={p.key}><div><strong>{p.key}</strong><span className="badge">{p.type}</span><small>{p.description||'ไม่มีคำอธิบายในระบบ'} · {p.usedByApp?'แอปปัจจุบันอ่านค่านี้':'ยังไม่ยืนยันว่ามีโค้ดใช้งานค่านี้'}</small></div><label>ค่าปริยาย {p.key}{p.type==='BOOLEAN'?<select aria-label={`ค่าปริยาย ${p.key}`} value={values[p.key]??''} onChange={e=>{setValues({...values,[p.key]:e.target.value});setChecked(false);}}><option value="true">true — เปิด</option><option value="false">false — ปิด</option></select>:<textarea aria-label={`ค่าปริยาย ${p.key}`} value={values[p.key]??''} onChange={e=>{setValues({...values,[p.key]:e.target.value});setChecked(false);}}/>}</label>{p.conditional&&<details><summary>ค่าตามเงื่อนไขเฉพาะกลุ่ม</summary><pre>{JSON.stringify(p.conditionalValues,null,2)}</pre></details>}</div>)}</div><div className="settings-actions"><button disabled={busy||working||!Object.keys(patch).length} onClick={()=>void run(async()=>{await api('validateRemoteParameters',{parameters:patch,etag:settings.etag});setChecked(true);onNotice('Firebase ตรวจค่าพารามิเตอร์ผ่านแล้ว ตรวจรายการเปลี่ยนแปลงก่อนเผยแพร่');})}>ตรวจค่ากับ Firebase</button><button className="primary" disabled={busy||working||!checked||!Object.keys(patch).length} onClick={()=>{if(window.confirm('เผยแพร่ Remote Config ที่เปลี่ยนแปลงสำหรับแอปจริงหรือไม่?'))void run(async()=>{await api('saveRemoteParameters',{parameters:patch,etag:settings.etag});await onRefresh();onNotice('เผยแพร่ Remote Config แล้ว');});}}>เผยแพร่ค่าที่ตรวจผ่านแล้ว</button></div>{!!Object.keys(patch).length&&<details open><summary>รายการเปลี่ยนแปลง {Object.keys(patch).length} ค่า</summary><pre>{JSON.stringify(patch,null,2)}</pre></details>}{settings.remoteConditions?.length>0&&<details><summary>เงื่อนไขทั้งหมดในระบบ</summary><pre>{JSON.stringify(settings.remoteConditions,null,2)}</pre></details>}<p className="small muted">Remote Config อาจใช้เวลาตามรอบดึงข้อมูลของแอป (ปัจจุบันประมาณ {settings.systemInfo?.configRefreshMinutes||60} นาที) หากผู้ใช้ตรงเงื่อนไขเฉพาะกลุ่ม ค่าของกลุ่มจะมีผลแทนค่าปริยาย</p></section><section className="panel"><h2>ข้อมูลระบบและข้อจำกัด</h2><dl><dt>โปรเจกต์ Firebase</dt><dd>{settings.systemInfo?.projectId}</dd><dt>ภูมิภาคเซิร์ฟเวอร์</dt><dd>{settings.systemInfo?.region}</dd><dt>การตั้งค่าผู้ส่งอีเมล</dt><dd>{settings.systemInfo?.emailSenderConfigured?'มีการตั้งค่าแล้ว — ตรวจการเชื่อมต่อได้ที่หน้าผู้ใช้':'ยังไม่พบการตั้งค่า'}</dd><dt>ระบบ Push</dt><dd>{settings.systemInfo?.notificationProvider}</dd><dt>การจัดการไฟล์สื่อ</dt><dd>{settings.systemInfo?.mediaSigningConfigured?'มีคีย์ลงนามคำสั่งลบ':'ยังไม่พร้อม'}</dd><dt>แชต</dt><dd>เข้ารหัส E2EE</dd></dl><p className="small muted">รหัสลับผู้ส่งเมล คีย์สื่อ การชำระเงิน และบัญชีผู้ดูแล จัดการผ่านระบบเซิร์ฟเวอร์ ค่าที่ฝังอยู่ในแอปต้องออกเวอร์ชันใหม่จึงจะเปลี่ยนได้ หน้านี้ไม่แสดงรหัสผ่าน โทเค็นหรือกุญแจสนทนา</p></section></>;
}

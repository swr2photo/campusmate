# ตรวจอาการลองยืนยันใบหน้าใหม่ — 25 ตุลาคม 2026

## ขอบเขตและหลักฐานก่อนแก้

ผู้ใช้แจ้งว่ารอบแรกไม่ผ่าน พอกดเริ่มอีกครั้งแสดง “ยังไม่ผ่าน ไม่เป็นไรนะ” ทันที ยังไม่ทราบ reason ที่อยู่ใต้หัวข้อหรือแพลตฟอร์ม จึงไม่สรุปว่าเป็น cooldown จากข้อความหัวข้อเพียงอย่างเดียว

| ส่วน | พบจากโค้ด | ช่องว่าง/การแก้ |
| --- | --- | --- |
| การเริ่มสแกน | `createPhotoVerification().run()` สร้าง session ใหม่ทุกครั้ง ไม่มีการนำผลรอบแรกมาใช้เป็นผลรอบใหม่ | เพิ่มการทดสอบ fail แล้วเริ่มใหม่ด้วย verification/session ID ใหม่ |
| จำนวนรอบ | `identity.rs`: 5 ผล FAILED ภายใน 180 วินาที → cooldown 1,800 วินาที; create จำกัด 6 คำขอต่อนาที | คงการป้องกันเดิม ไม่ใช่จำกัดให้ทำได้รอบเดียว |
| รอบเก่ายังค้าง | หลังบ้านอนุญาต active session เดียว ถ้าขั้นตอนกล้องยกเลิก/ขาดช่วงแล้วรอบยังไม่หมดอายุ จะตอบ `VERIFICATION_IN_PROGRESS`; session อายุ 180 วินาที | แสดงว่าเป็นรอบเก่ายังไม่สิ้นสุด ไม่แสดงเหมือนใบหน้าไม่ผ่านรอบใหม่ |
| ข้อความผลลัพธ์ | `LivenessVerificationSheet` ยังไม่มีหัวข้อเฉพาะ `RATE_LIMITED` และ `VERIFICATION_IN_PROGRESS` จึงตกไปหัวข้อ “ยังไม่ผ่าน” พร้อมเคล็ดลับใบหน้า | แยกหัวข้อและซ่อนเคล็ดลับสแกนสำหรับข้อขัดข้องที่ยังไม่ได้ตรวจใบหน้า |
| ปุ่มลองอีกครั้ง | เปลี่ยนเฉพาะ step กลับ consent; result เก่ายังอยู่ใน state | ล้าง result/stage/notice/gesture ที่จบแล้วก่อนเริ่มรอบใหม่ทันที หากยังมีความยินยอมในหน้าต่างเดิม; ป้องกันการกดซ้ำขณะมีคำขอ |
| การตัดสิน/ข้อมูลชีวมิติ | AWS result + pinned reference comparison และ badge ตัดสินโดย Rust | ไม่เปลี่ยนเกณฑ์ผ่าน ไม่ปลด cooldown และไม่เปลี่ยนข้อมูลชีวมิติจริง |

การแก้รอบนี้เป็นโค้ดแอปและการทดสอบ ไม่มี migration, AWS resource ใหม่ หรือการ deploy หลังบ้าน การลบ/ยกเลิกรอบที่ยัง active ในฐานข้อมูลไม่อยู่ในงานนี้

## ผลตรวจและข้อจำกัด

- ผู้ใช้ระบุ Android และเกิดหลังกด “ลองอีกครั้ง” แต่ไม่ได้ระบุข้อความ reason ใต้หัวข้อ จึงยังยืนยันไม่ได้ว่าเครื่องจริงพบ cooldown หรือ active-session guard
- PASS: `node --test scripts/test-liveness-retry.mjs scripts/test-photo-verification-client.mjs scripts/test-face-gesture-runner.mjs` — 42 รายการ ครอบคลุม fail → retry → verified ด้วย ID ใหม่, กดซ้ำ, ล้างผลเดิม, server ปฏิเสธก่อนเปิดกล้อง, consent และการแยกหัวข้อ
- PASS: Babel แปลง `LivenessVerificationSheet.js` และ `photoVerificationProtocol.mjs` ทั้ง Android/iOS และ `git diff --check`
- NOT RUN: กล้อง Android/iPhone จริง, native build ใหม่, backend tests รอบใหม่ (ไม่มีการแก้ backend)
- หลัง Reload จาก Metro ให้ลองรอบใหม่ หากเห็น “รอบก่อนยังไม่สิ้นสุด” แสดงว่าเซิร์ฟเวอร์ยังไม่เปิดรอบใหม่ ต้องรอรอบเก่าสิ้นสุด ไม่ใช่ผลการเทียบใบหน้าของรอบใหม่
- หากเห็น “พักการสแกนสักครู่” ให้อ่านข้อความย่อย: cooldown `RATE_LIMITED` ระบุประมาณ 30 นาที ส่วน request throttle `resource-exhausted` ให้รอสักครู่ ไม่ถือเป็น face mismatch
- Rollback: ย้อนเฉพาะการเพิ่ม `retry`, การล้าง result และหัวข้อจำแนกเหตุผลในแอป ไม่มี schema/data migration ให้ย้อน และไม่เปลี่ยน decision policy

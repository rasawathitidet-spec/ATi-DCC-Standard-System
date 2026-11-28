# ATi-DCC & Standard System

ระบบควบคุมเอกสาร (ISO 9001 ข้อ 7.5) ของ บริษัท อุตสาหกรรม หลอด อลูมิเนียม จำกัด — Phase 1 ของระบบมาตรฐาน (DCC → CAR/Audit → Risk/KPI/MOC → Management Review)

```
GitHub (โค้ด) ──push main──▶ Vercel (หน้าเว็บ) ──fetch──▶ Google Apps Script (API) ──▶ Google Sheets + Drive
```

- **ติดตั้ง:** [docs/DEPLOY.md](docs/DEPLOY.md)
- **เดโม (ข้อมูลตัวอย่างในเบราว์เซอร์):** https://claude.ai/artifact/RSu7QnrUfsGha1NsheHV8G

## ความสามารถ Phase 1

| เรื่อง | การทำงาน |
| --- | --- |
| รอบทบทวน | QM / PD / WI / EX ทุก 5 ปี · FM / SD ไม่กำหนดรอบ · ตั้งรอบเฉพาะเอกสาร 1–5 ปีได้ · บันทึกผลแทน FM-MG-42 |
| อำนาจอนุมัติ | ผู้ตรวจสอบ/ผู้อนุมัติแยกตามประเภทเอกสาร (ตั้งค่าระบบ > ประเภทเอกสาร) |
| ชั้นความลับ | A ลับมาก · B ใช้ภายใน · C เปิดเผย — เปิดไฟล์ผ่านระบบพร้อมตรวจสิทธิ์ทุกครั้ง |
| อบรมก่อนประกาศใช้ | หลังอนุมัติ รอทุกแผนกบันทึกการอบรม แล้วประกาศใช้และแจกจ่ายเอง |
| สำเนา | สัญลักษณ์ผู้ถือ ●, ◐, - · Controlled / Uncontrolled · เรียกคืนเมื่อออก Rev. ใหม่ |
| นำเข้าทะเบียนเดิม | แท็บ `Import_MasterList` → ตั้งค่าระบบ > นำเข้าทะเบียนเดิม (รับวันที่ พ.ศ.) |
| ความปลอดภัย | ชื่อผู้ใช้ + รหัสผ่าน (แบบเดียวกับระบบ ATi Training: SHA-256 + salt, บังคับเปลี่ยนครั้งแรก, session 6 ชม.) · ผิด 5 ครั้งล็อก 15 นาที · Audit Log · สำรองข้อมูลทุกคืน (เก็บ 30 วัน) |

## โครงสร้างโค้ด

```
src/core.js        ตรรกะทั้งหมด — ใช้ร่วมกันในหน้าเว็บ, เดโม และ Apps Script (เป็น Core.gs)
src/app.js         หน้าเว็บ (Single Page App, ไม่มี framework)
src/api.js         เรียก Apps Script (GAS_URL) หรือ adapter เดโม
src/demo-db.js     ข้อมูลตัวอย่างสำหรับเดโม
gas/Db.gs          ตัวเชื่อม Google Sheets (Sheet เดียว ATi DCC DB: System_*/DCC_*, session ใน CacheService, อ่านพนักงานจาก HR_Employees)
gas/Code.gs        doPost (API), LockService, ล็อกรหัสผ่านผิด, นำเข้าทะเบียน
gas/Setup.gs       setupSystem / importMasterList / resetAdminPassword
gas/Triggers.gs    เตือนทุกเช้า 07:00, สำรองข้อมูลทุกคืน 01:00
build.js           → dist/web (Vercel), dist/demo, dist/apps-script
vercel.json        build + security headers
```

## พัฒนา / ทดสอบ

```bash
npm test                                   # ตรรกะ 12 ข้อ + Apps Script บน Google จำลอง 9 ข้อ (ไม่มี dependency)
GAS_URL=https://script.google.com/macros/s/<id>/exec node build.js   # สร้างหน้าเว็บที่ชี้ไป Apps Script จริง
open dist/demo/index.html                   # เดโม (ล็อกอินด้วยบัญชีทดลอง รหัสผ่าน Demo1234)
python3 test/ui_check.py                    # ทดสอบหน้าจอด้วย Playwright (ต้องมี Chrome)
```

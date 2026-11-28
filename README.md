# ATi-DCC & Standard System

ระบบควบคุมเอกสาร (ISO 9001 ข้อ 7.5) ของ บริษัท อุตสาหกรรม หลอด อลูมิเนียม จำกัด — Phase 1 ของระบบมาตรฐาน (DCC → CAR/Audit → Risk/KPI/MOC → Management Review)

```
GitHub (โค้ด) ──push main──▶ Cloud Build ──▶ Cloud Run (หน้าเว็บ + API, Node.js)
                                                   │  service account
                                   ┌───────────────┴───────────────┐
                            Google Sheets (ฐานข้อมูล)      Shared Drive (ไฟล์เอกสาร)
```

- **ติดตั้งบน Google Cloud:** [docs/DEPLOY.md](docs/DEPLOY.md)
- **เดโม (ข้อมูลตัวอย่างในเบราว์เซอร์):** https://claude.ai/artifact/RSu7QnrUfsGha1NsheHV8G

## ความสามารถ Phase 1

| เรื่อง | การทำงาน |
| --- | --- |
| รอบทบทวน | QM / PD / WI / EX ทุก 5 ปี · FM / SD ไม่กำหนดรอบ · ตั้งรอบเฉพาะเอกสาร 1–5 ปีได้ · บันทึกผลแทน FM-MG-42 |
| อำนาจอนุมัติ | ผู้ตรวจสอบ/ผู้อนุมัติแยกตามประเภทเอกสาร (ตั้งค่าระบบ > ประเภทเอกสาร) |
| ชั้นความลับ | A ลับมาก · B ใช้ภายใน · C เปิดเผย — เปิดไฟล์ผ่านระบบพร้อมตรวจสิทธิ์ทุกครั้ง |
| อบรมก่อนประกาศใช้ | หลังอนุมัติ รอทุกแผนกบันทึกการอบรม แล้วประกาศใช้และแจกจ่ายเอง |
| สำเนา | สัญลักษณ์ผู้ถือ ●, ◐, - · Controlled / Uncontrolled · เรียกคืนเมื่อออก Rev. ใหม่ |
| นำเข้าทะเบียนเดิม | แท็บ `Import_MasterList` ในไฟล์ Core → ตั้งค่าระบบ > นำเข้าทะเบียนเดิม (รับวันที่ พ.ศ.) |
| ความปลอดภัย | รหัสพนักงาน + PIN · PIN ผิด 5 ครั้งล็อก 15 นาที · Audit Log · สำรองข้อมูลทุกคืน |

## โครงสร้างโค้ด

```
src/core.js        ตรรกะทั้งหมด (ใช้ร่วมกันทั้งเซิร์ฟเวอร์และเดโม) — ไม่ผูกกับที่เก็บข้อมูล
src/app.js         หน้าเว็บ (Single Page App, ไม่มี framework)
src/api.js         เรียก /api (หรือ adapter เดโม)
src/demo-db.js     ข้อมูลตัวอย่างสำหรับเดโม
server/index.js    จุดเริ่มบน Cloud Run (อ่าน Environment variables)
server/app.js      Express: หน้าเว็บ, POST /api, POST /tasks/daily|nightly
server/store.js    โหลด Sheets ขึ้นหน่วยความจำ, เขียนกลับแบบ batch (RAW), ไฟล์บน Drive, งานตั้งเวลา
server/google.js   ตัวเชื่อม Google Sheets/Drive API
server/mailer.js   อีเมลผ่าน SMTP ของ Gmail
build.js           สร้าง dist/web/index.html และ dist/demo/index.html
```

## พัฒนาบนเครื่อง

```bash
npm install
npm test            # ทดสอบตรรกะ + เซิร์ฟเวอร์ (Google จำลอง)
npm run dev         # http://localhost:8080 — ใช้ Sheets/Drive จำลอง, ล็อกอิน admin / 123456
```

ทดสอบหน้าจอด้วย Playwright (ต้องมี Chrome): `python3 test/ui_check.py` (ใช้หน้าเดโม)

## หลักการสำคัญ

- Cloud Run ต้องตั้ง **max instances = 1** — เซิร์ฟเวอร์เป็นผู้เขียน Google Sheets รายเดียว คำขอที่เขียนข้อมูลทำทีละคำขอ
- ทุกค่าบันทึกเป็นข้อความ (`valueInputOption: RAW`) — Rev. `00` ไม่กลายเป็น `0` และข้อความที่ขึ้นต้นด้วย `=` ไม่กลายเป็นสูตร
- ถ้าบันทึกลง Sheets ไม่สำเร็จ ระบบโหลดข้อมูลจาก Sheets ใหม่และลบไฟล์ที่อัปโหลดค้าง — Sheets คือข้อมูลจริงเสมอ
- ฐานข้อมูลใหญ่ขึ้นจนช้า: เปลี่ยนเฉพาะ `server/store.js` ไปใช้ Cloud SQL ได้ โดย `src/core.js` และหน้าเว็บไม่ต้องแก้

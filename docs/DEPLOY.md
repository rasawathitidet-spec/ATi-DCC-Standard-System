# ติดตั้ง: Vercel + Google Apps Script + Google Sheets

```
GitHub (โค้ด) ──push main──▶ Vercel (หน้าเว็บ)
                                   │ fetch POST (text/plain)
                                   ▼
                     Google Apps Script Web App (API, LockService)
                          │                          │
                 Google Sheets (ฐานข้อมูล)    Google Drive (ไฟล์เอกสาร)
```

- **Vercel** ให้บริการหน้าเว็บ และ deploy ใหม่อัตโนมัติทุกครั้งที่ push เข้า `main`
- **Apps Script** เป็น API ตัวเดียวที่อ่าน/เขียน Google Sheets — กันข้อมูลชนกันด้วย LockService ไฟล์อัปโหลด (สูงสุด 15 MB) ส่งจากเบราว์เซอร์ตรงไปที่ Apps Script
- ใช้บัญชี Google ของบริษัทที่จะเป็น **เจ้าของระบบ** (แนะนำบัญชีกลางของ DCC)

ใช้เวลาประมาณ 30 นาที

---

## 1. ติดตั้ง Apps Script (API + ฐานข้อมูล)

ไฟล์อยู่ที่โฟลเดอร์ `dist/apps-script/` (สร้างด้วย `node build.js`) หรือดาวน์โหลดจาก GitHub: `gas/*` + `src/core.js` (ใช้เป็น `Core.gs`)

1. เปิด <https://script.google.com> → New project → ตั้งชื่อ `ATi-DCC & Standard System API`
2. Project Settings → ติ๊ก *Show "appsscript.json" manifest file in editor* → วางเนื้อหา `appsscript.json`
3. สร้างไฟล์ Script ชื่อ `Core`, `Db`, `Code`, `Setup`, `Triggers` แล้ววางเนื้อหาไฟล์ที่ชื่อตรงกัน (ลบ `Code.gs` เดิมก่อน) — `Core` ใช้เนื้อหาจาก `src/core.js`
4. **(ถ้าใช้ Shared Drive)** Project Settings → Script Properties → เพิ่ม `ROOT_FOLDER_ID` = รหัสโฟลเดอร์ใน Shared Drive ของ DCC (ถ้าไม่ตั้ง ระบบสร้างโฟลเดอร์ใน My Drive ของเจ้าของ)
5. เลือกฟังก์ชัน `setup` → **Run** → อนุญาตสิทธิ์ (Sheets, Drive, Gmail, Triggers)
   - Execution log จะแสดง: ลิงก์ฐานข้อมูล Core/Logs, โฟลเดอร์ และ **PIN ของบัญชี `admin`** (จดไว้)
   - setup สร้างแท็บทั้งหมด, ประเภทเอกสารตามนโยบาย ATi, แผนก MG/EN และงานอัตโนมัติ (เตือน 07:00, สำรองข้อมูล 01:00)
6. **Deploy → New deployment →** ประเภท *Web app*
   - Execute as: **Me**
   - Who has access: **Anyone** (พนักงานล็อกอินด้วยรหัสพนักงาน + PIN ของระบบ)
   - ถ้าไม่มีตัวเลือก *Anyone* แปลว่าผู้ดูแล Google Workspace ปิดไว้ ต้องขอให้เปิดก่อน
7. คัดลอก **Web app URL** (ลงท้ายด้วย `/exec`) — ใช้ในข้อ 2

## 2. ตั้งค่า Vercel (หน้าเว็บ)

โปรเจกต์ Vercel เชื่อมกับ repo `rasawathitidet-spec/ATi-DCC-Standard-System` แล้ว

1. <https://vercel.com> → โปรเจกต์ `ati-dcc-standard-system` → **Settings → Environment Variables**
2. เพิ่ม `GAS_URL` = Web app URL จากข้อ 1.7 (Environment: Production และ Preview)
3. **Deployments** → deployment ล่าสุด → ⋯ → **Redeploy** (ค่า GAS_URL ถูกฝังตอน build จึงต้อง build ใหม่)
4. คัดลอก URL ของหน้าเว็บ เช่น `https://ati-dcc-standard-system.vercel.app`

## 3. เชื่อมกลับ (ลิงก์ในอีเมล)

Apps Script → Project Settings → Script Properties → เพิ่ม `APP_URL` = URL หน้าเว็บจากข้อ 2.4
(อีเมลแจ้งเตือนจะลิงก์ไปที่หน้าเว็บ เช่น `.../#/dar/...`)

## 4. ตั้งค่าครั้งแรก

1. เปิดหน้าเว็บ → ล็อกอิน `admin` + PIN จากข้อ 1.5 → เปลี่ยน PIN (มุมซ้ายล่าง)
2. ตั้งค่าระบบ → **แผนก**: เพิ่มรหัสแผนกจริงของ ATi
3. ตั้งค่าระบบ → **ประเภทเอกสาร**: ตรวจตารางอำนาจอนุมัติให้ตรง PD-MG-01 Rev.09
4. ตั้งค่าระบบ → **ผู้ใช้งาน**: เพิ่ม DCC, QMR, MD, ผจก.แผนก, หัวหน้าส่วน (ใส่อีเมลเพื่อรับแจ้งเตือน)
5. เพิ่มบัญชี DCC ตัวจริงแล้ว **ปิดใช้งานบัญชี `admin`**
6. นำเข้าทะเบียนเดิม (FM-MG-03): วางข้อมูลในแท็บ `Import_MasterList` ของไฟล์ `ATi-DCC DB — Core` → ตั้งค่าระบบ → **นำเข้าทะเบียนเดิม** → กดนำเข้า (ผลแต่ละแถวอยู่ในคอลัมน์ `result`)

## 5. อัปเดตระบบ

| ส่วนที่เปลี่ยน | ทำอย่างไร |
| --- | --- |
| หน้าเว็บ (`src/app.js`, `src/style.css`, `src/api.js`) | push เข้า `main` → Vercel deploy ให้อัตโนมัติ |
| ตรรกะ (`src/core.js`) หรือ API (`gas/*`) | push เข้า `main` แล้ววางไฟล์ใหม่ใน Apps Script (`Core` = `src/core.js`) → รัน `setup` (เพิ่มแท็บ/คอลัมน์ที่ขาด ไม่ลบข้อมูล) → **Deploy → Manage deployments → Edit → Version: New version** (ห้ามใช้ New deployment เพราะ URL `/exec` จะเปลี่ยน) |

`src/core.js` ถูกใช้ทั้งในหน้าเว็บ (คำนวณวันครบกำหนด) และใน Apps Script — เมื่อแก้ไฟล์นี้ให้อัปเดตทั้งสองฝั่งพร้อมกัน

## 6. ข้อควรรู้

- **ห้ามแก้ชีตในไฟล์ฐานข้อมูลด้วยมือ** (ยกเว้นแท็บ `Import_MasterList`) — ทุกการเปลี่ยนแปลงต้องผ่านระบบเพื่อให้มี Audit Log
- ห้ามย้าย/ลบไฟล์ในโฟลเดอร์ `Files — ต้นฉบับเอกสาร` เพราะระบบอ้างอิงด้วย ID · พนักงานเปิดไฟล์ผ่านระบบ (ตรวจสิทธิ์ตามชั้นความลับ) ไม่ต้องมีสิทธิ์ใน Drive
- อีเมลแจ้งเตือนส่งจาก Gmail ของบัญชีเจ้าของ Apps Script (บัญชี Workspace ส่งอัตโนมัติได้ประมาณ 1,500 ฉบับ/วัน)
- ลืม PIN: ผู้ใช้ทั่วไป → DCC ตั้งใหม่ในหน้าผู้ใช้งาน · บัญชี admin → รันฟังก์ชัน `resetAdminPin` ใน Apps Script แล้วดู PIN ใหม่ใน Execution log
- เมื่อระบบใหญ่ขึ้นจนช้า (หน้าโหลดเกิน 3–5 วินาที หรือ "ระบบกำลังบันทึกข้อมูลของผู้ใช้อื่น" บ่อย) พิจารณาย้ายฐานข้อมูลไป Cloud SQL — `src/core.js` ไม่ต้องแก้ เปลี่ยนเฉพาะตัวเชื่อมฐานข้อมูล

# ติดตั้งบน Google Cloud Run (โปรเจกต์ Default Gemini Project)

ภาพรวม: **GitHub** เก็บโค้ด → ทุกครั้งที่ push เข้า `main` **Cloud Build** สร้าง image และ deploy ขึ้น **Cloud Run** อัตโนมัติ → เซิร์ฟเวอร์อ่าน/เขียน **Google Sheets** และเก็บไฟล์ใน **Shared Drive** ด้วย service account

ทำครั้งเดียว ใช้เวลาประมาณ 30–45 นาที ทุกขั้นทำในหน้าเว็บ Google Cloud Console ได้ (มีคำสั่ง Cloud Shell ไว้ให้ท้ายเอกสารสำหรับผู้ที่ถนัด)

---

## 1. เตรียมโปรเจกต์

1. เปิด <https://console.cloud.google.com> → เลือกโปรเจกต์ **Default Gemini Project** (มุมซ้ายบน) แล้วจด **Project ID**
2. ตรวจว่าโปรเจกต์ผูก Billing แล้ว (Billing → Account) — Cloud Run ต้องมี Billing แม้ใช้งานอยู่ในโควตาฟรี
3. APIs & Services → Enable APIs and services → เปิดทีละตัว:
   - Cloud Run Admin API
   - Cloud Build API
   - Artifact Registry API
   - Google Sheets API
   - Google Drive API
   - Cloud Scheduler API
   - Secret Manager API

## 2. สร้าง service account ของระบบ

IAM & Admin → Service Accounts → Create service account
- ชื่อ: `ati-dcc-run`
- Grant access: เพิ่มบทบาท **Secret Manager Secret Accessor** (บทบาทเดียวที่ต้องใช้ — สิทธิ์ Sheets/Drive ให้ผ่านการแชร์ในข้อ 3)
- จดอีเมลของ service account เช่น `ati-dcc-run@<PROJECT_ID>.iam.gserviceaccount.com`

## 3. Shared Drive และไฟล์ฐานข้อมูล

ใช้บัญชี Google Workspace ของบริษัท (service account ไม่มีพื้นที่ My Drive ของตัวเอง จึงต้องใช้ Shared Drive)

1. Google Drive → Shared drives → New → ตั้งชื่อ `ATi-DCC & Standard System`
2. Manage members → เพิ่มอีเมล service account จากข้อ 2 เป็น **Content manager** (เพิ่ม DCC/QMR เป็นสมาชิกด้วยเพื่อดูไฟล์ได้)
3. ใน Shared Drive นี้สร้าง:
   - โฟลเดอร์ `Files` (ต้นฉบับเอกสาร), `Obsolete` (ฉบับยกเลิก), `Backups` (สำรองฐานข้อมูล)
   - Google Sheets เปล่า 2 ไฟล์: `ATi-DCC DB — Core` และ `ATi-DCC DB — Logs` (ไม่ต้องสร้างแท็บ ระบบสร้างให้เอง)
4. จด ID ของแต่ละรายการ (ส่วนในลิงก์)
   - Sheets: `https://docs.google.com/spreadsheets/d/`**`<ID>`**`/edit`
   - โฟลเดอร์: `https://drive.google.com/drive/folders/`**`<ID>`**

## 4. เก็บรหัสลับใน Secret Manager

Security → Secret Manager → Create secret
- `TASK_KEY` — ตัวอักษรสุ่มยาว 32 ตัวขึ้นไป (ใช้ยืนยันคำสั่งจาก Cloud Scheduler)
- `SMTP_PASS` — App Password ของบัญชีที่ใช้ส่งอีเมล (ดูข้อ 8) — ข้ามได้ถ้ายังไม่ใช้อีเมล

## 5. สร้างบริการ Cloud Run เชื่อมกับ GitHub

Cloud Run → **Deploy container** → **Service** → เลือก **Continuously deploy from a repository (source or function)** → **Set up with Cloud Build**
1. Repository provider: GitHub → Authenticate → เลือก repo `rasawathitidet-spec/ATi-DCC-Standard-System`
2. Branch: `^main$` · Build Type: **Dockerfile** (ที่ `/Dockerfile`) → Save
3. Service name: `ati-dcc` · Region: `asia-southeast1 (Singapore)`
4. Authentication: **Allow public access** (พนักงานล็อกอินด้วยรหัสพนักงาน + PIN ของระบบ)
5. Billing: Request-based · **Service scaling: Auto, Minimum instances 0, Maximum instances 1**
   > ต้องเป็น **1** เท่านั้น — ระบบเขียน Google Sheets จากเครื่องเดียวเพื่อกันข้อมูลชนกัน
   > ถ้าอยากให้เปิดครั้งแรกของวันเร็วขึ้น ตั้ง Minimum = 1 (มีค่าใช้จ่ายรายเดือนเพิ่มเล็กน้อย)
6. Containers → Edit container
   - Port `8080` · Memory `512 MiB` · Request timeout `300`
   - **Variables & Secrets** → Add variable:

| ชื่อ | ค่า |
| --- | --- |
| `CORE_SHEET_ID` | ID ของ `ATi-DCC DB — Core` |
| `LOG_SHEET_ID` | ID ของ `ATi-DCC DB — Logs` |
| `FILES_FOLDER_ID` | ID โฟลเดอร์ `Files` |
| `OBSOLETE_FOLDER_ID` | ID โฟลเดอร์ `Obsolete` |
| `BACKUP_FOLDER_ID` | ID โฟลเดอร์ `Backups` |
| `ADMIN_PIN` | PIN 6 หลักสำหรับบัญชี `admin` ครั้งแรก (ลบออกได้หลังติดตั้ง) |
| `SMTP_USER` | อีเมลที่ใช้ส่งแจ้งเตือน เช่น บัญชีกลางของ DCC (ไม่ใช้อีเมลก็เว้นไว้) |

   - Reference a secret → `TASK_KEY` (Exposed as environment variable, ชื่อ `TASK_KEY`, version latest) และ `SMTP_PASS` ถ้ามี
7. **Security** → Service account: เลือก `ati-dcc-run`
8. กด **Create** — รอ build และ deploy ประมาณ 3–5 นาที

## 6. ตั้ง APP_URL และเข้าใช้งานครั้งแรก

1. คัดลอก URL ของบริการ (เช่น `https://ati-dcc-xxxxx.asia-southeast1.run.app`)
2. Edit & deploy new revision → Variables → เพิ่ม `APP_URL` = URL นั้น (ใช้ทำลิงก์ในอีเมล) → Deploy
3. เปิด URL → ล็อกอิน `admin` + `ADMIN_PIN`
   - ระบบสร้างแท็บทั้งหมดในไฟล์ Core/Logs, ประเภทเอกสารตามนโยบาย ATi และแผนก MG, EN ให้อัตโนมัติ
   - ถ้าขึ้น "เชื่อม Google Sheets ไม่สำเร็จ" ให้ตรวจว่าเพิ่ม service account ใน Shared Drive แล้ว และ ID ถูกต้อง (ดู Logs ของ Cloud Run)
4. เปลี่ยน PIN → ตั้งค่าระบบ: เพิ่มแผนกจริง, ตรวจตารางอำนาจอนุมัติ (ประเภทเอกสาร) ให้ตรง PD-MG-01 Rev.09, เพิ่มผู้ใช้
5. เพิ่มบัญชี DCC ตัวจริงแล้วปิดใช้งานบัญชี `admin` และลบตัวแปร `ADMIN_PIN`

## 7. งานอัตโนมัติด้วย Cloud Scheduler

Cloud Scheduler → Create job (ทำ 2 งาน) · Region เดียวกับ Cloud Run · Timezone **Asia/Bangkok**

| ชื่อ | Frequency | URL (POST) |
| --- | --- | --- |
| `ati-dcc-daily` | `0 7 * * *` | `<APP_URL>/tasks/daily` — อีเมลเตือนรอบทบทวน + สรุปงานให้ DCC |
| `ati-dcc-nightly` | `0 1 * * *` | `<APP_URL>/tasks/nightly` — สำรองฐานข้อมูล (เก็บ 30 วัน) + ล้าง session |

ทั้งสองงาน: Target type HTTP · HTTP method POST · Headers เพิ่ม `X-Task-Key` = ค่าเดียวกับ secret `TASK_KEY` · Attempt deadline `5m`
ทดสอบด้วยปุ่ม **Force run** แล้วดูผลใน Logs ของ Cloud Run

## 8. อีเมลแจ้งเตือน (ไม่บังคับ)

ใช้บัญชี Google Workspace หนึ่งบัญชีเป็นผู้ส่ง (แนะนำบัญชีกลางของ DCC)
1. เปิด 2-Step Verification ให้บัญชีนั้น
2. <https://myaccount.google.com/apppasswords> → สร้าง App Password ชื่อ `ATi-DCC`
3. นำไปใส่ secret `SMTP_PASS` และตั้ง `SMTP_USER` เป็นอีเมลบัญชีนั้น → Deploy revision ใหม่

ถ้าเมนู App Password ไม่มี แปลว่าผู้ดูแล Workspace ปิดไว้ — ระบบยังใช้งานได้ปกติ เพียงไม่ส่งอีเมล

## 9. อัปเดตระบบ

push โค้ดเข้า branch `main` → Cloud Build สร้างและ deploy ให้อัตโนมัติ (ดูสถานะที่ Cloud Build → History)
เมื่อเวอร์ชันใหม่เพิ่มตาราง/คอลัมน์ ระบบเพิ่มให้เองตอนเริ่มทำงาน โดยไม่ลบข้อมูลเดิม

## 10. ข้อควรรู้

- **ห้ามแก้ชีตในไฟล์ Core/Logs ด้วยมือ** ยกเว้นแท็บ `Import_MasterList` — การเปลี่ยนแปลงต้องผ่านระบบเพื่อให้มี Audit Log (ถ้าจำเป็นต้องแก้ ระบบจะเห็นข้อมูลใหม่ภายใน 5 นาที)
- เวลาจัดการไฟล์ใน Shared Drive ห้ามย้าย/ลบไฟล์ในโฟลเดอร์ `Files` เพราะระบบอ้างอิงด้วย ID
- ค่าใช้จ่าย: ระบบใช้งานภายในบริษัทแบบนี้มักอยู่ในโควตาฟรีของ Cloud Run เป็นส่วนใหญ่ มีค่าเก็บ image ใน Artifact Registry เล็กน้อย — ตั้ง Budget alert ที่ Billing → Budgets ไว้ได้
- ไฟล์เอกสารเปิดผ่านระบบเสมอ (ตรวจสิทธิ์ตามชั้นความลับทุกครั้ง) พนักงานไม่ต้องมีสิทธิ์ใน Shared Drive

---

## คำสั่ง Cloud Shell (ทางเลือกแทนข้อ 1, 2, 4)

```bash
PROJECT_ID=<ใส่ Project ID>
gcloud config set project $PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  sheets.googleapis.com drive.googleapis.com cloudscheduler.googleapis.com secretmanager.googleapis.com
gcloud iam service-accounts create ati-dcc-run --display-name="ATi-DCC Cloud Run"
gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:ati-dcc-run@$PROJECT_ID.iam.gserviceaccount.com" --role="roles/secretmanager.secretAccessor"
openssl rand -hex 24 | gcloud secrets create TASK_KEY --data-file=-
gcloud secrets versions access latest --secret=TASK_KEY   # คัดลอกไปใส่ header X-Task-Key ใน Cloud Scheduler
```

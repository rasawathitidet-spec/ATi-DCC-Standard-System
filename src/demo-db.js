/**
 * ATi-DCC — Demo adapter (โหมดเดโม)
 * เก็บข้อมูลในเบราว์เซอร์ (localStorage) พร้อมข้อมูลตัวอย่าง
 */
var DCCMock = (function () {
  'use strict';
  var KEY = 'ati-dcc-demo-v3';
  var DEMO_PASSWORD = 'Demo1234'; // รหัสผ่านของทุกบัญชีในโหมดเดโม

  function sha256(str) {
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    var maxWord = Math.pow(2, 32), result = '', words = [], s = unescape(encodeURIComponent(str));
    var bitLen = s.length * 8, hash = [], k = [], pc = 0, isComp = {}, i, j;
    for (var c = 2; pc < 64; c++) {
      if (!isComp[c]) {
        for (i = 0; i < 313; i += c) isComp[i] = c;
        hash[pc] = (Math.pow(c, 0.5) * maxWord) | 0;
        k[pc++] = (Math.pow(c, 1 / 3) * maxWord) | 0;
      }
    }
    hash = hash.slice(0, 8);
    s += '\x80';
    while (s.length % 64 - 56) s += '\x00';
    for (i = 0; i < s.length; i++) { j = s.charCodeAt(i); words[i >> 2] |= j << ((3 - i) % 4) * 8; }
    words[words.length] = (bitLen / maxWord) | 0;
    words[words.length] = bitLen;
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16), old = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2], a = hash[0], e = hash[4];
        var t1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ ((~e) & hash[6])) + k[i] +
          (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        var t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(t1 + t2) | 0].concat(hash);
        hash[4] = (hash[4] + t1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + old[i]) | 0;
    }
    for (i = 0; i < 8; i++) for (j = 3; j + 1; j--) { var b = (hash[i] >> (j * 8)) & 255; result += ((b < 16) ? 0 : '') + b.toString(16); }
    return result;
  }

  function localIso(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function uuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }
  function storeGet() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function storeSet(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { } }

  // ---------------------------------------------------------------- seed data (ตัวอย่าง — ไม่ใช่ข้อมูลจริงของ ATi)
  var SAMPLE_PDF = { name: 'sample.pdf', mime: 'application/pdf', data: 'JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCA1OTUgODQyXSAvQ29udGVudHMgNCAwIFIgL1Jlc291cmNlcyA8PCAvRm9udCA8PCAvRjEgNSAwIFIgPj4gPj4gPj4KZW5kb2JqCjQgMCBvYmoKPDwgL0xlbmd0aCAxODcgPj4Kc3RyZWFtCkJUIC9GMSAxNiBUZiA2MCA3NjAgVGQgKEFUaS1EQ0MgJiBTdGFuZGFyZCBTeXN0ZW0gLSBzYW1wbGUgY29udHJvbGxlZCBkb2N1bWVudCAoZGVtbykpIFRqIDAgLTI4IFRkIC9GMSAxMSBUZiAoRGVtbyBmaWxlIC0gdGhlIHJlYWwgc3lzdGVtIHNlcnZlcyB0aGUgb3JpZ2luYWwgUERGIGZyb20gR29vZ2xlIERyaXZlLikgVGogRVQKZW5kc3RyZWFtCmVuZG9iago1IDAgb2JqCjw8IC9UeXBlIC9Gb250IC9TdWJ0eXBlIC9UeXBlMSAvQmFzZUZvbnQgL0hlbHZldGljYSA+PgplbmRvYmoKeHJlZgowIDYKMDAwMDAwMDAwMCA2NTUzNSBmIAowMDAwMDAwMDA5IDAwMDAwIG4gCjAwMDAwMDAwNTggMDAwMDAgbiAKMDAwMDAwMDExNSAwMDAwMCBuIAowMDAwMDAwMjQxIDAwMDAwIG4gCjAwMDAwMDA0NzkgMDAwMDAgbiAKdHJhaWxlcgo8PCAvU2l6ZSA2IC9Sb290IDEgMCBSID4+CnN0YXJ0eHJlZgo1NDkKJSVFT0YK' };

  function seed() {
    var today = localIso(new Date());
    function ago(days) { var d = new Date(); d.setDate(d.getDate() - days); return localIso(d); }
    function tsAgo(days) { return new Date(Date.now() - days * 864e5).toISOString(); }
    var U = DCC.util;
    var t = {}; Object.keys(DCC.TABLES).forEach(function (k) { t[k] = []; });
    var nowIso = new Date().toISOString();

    t.Departments = [
      ['MG', 'บริหาร / ระบบคุณภาพ', 'Management'], ['QA', 'ประกันคุณภาพ', 'Quality Assurance'],
      ['QC', 'ควบคุมคุณภาพ', 'Quality Control'], ['PR', 'ผลิต', 'Production'], ['EN', 'วิศวกรรม', 'Engineering'],
      ['PC', 'วางแผนการผลิต', 'Production Control'], ['WH', 'คลังสินค้า', 'Warehouse'], ['PU', 'จัดซื้อ', 'Purchasing'],
      ['SA', 'ขาย', 'Sales'], ['HR', 'ทรัพยากรบุคคล', 'Human Resources'], ['AC', 'บัญชี/การเงิน', 'Accounting']
    ].map(function (r) { return { code: r[0], nameTh: r[1], nameEn: r[2] }; });

    // นโยบาย ATi: QM/PD/WI/EX ทบทวนทุก 5 ปี · FM/SD ไม่กำหนดรอบ
    t.DocTypes = [
      ['QM', 'คู่มือคุณภาพ', 'Quality Manual', 60, 5, 'qmr', 'md'],
      ['PD', 'ระเบียบปฏิบัติงาน', 'Procedure', 60, 3, 'qmr', 'qmr'],
      ['WI', 'วิธีปฏิบัติงาน', 'Work Instruction', 60, 3, 'reviewer', 'manager'],
      ['EX', 'เอกสารภายนอก', 'External Document', 60, 3, 'admin', 'qmr'],
      ['FM', 'แบบฟอร์ม', 'Form', 0, 3, 'reviewer', 'manager'],
      ['SD', 'เอกสารสนับสนุน', 'Supporting Document', 0, 3, 'admin', 'qmr']
    ].map(function (r) { return { code: r[0], nameTh: r[1], nameEn: r[2], reviewMonths: String(r[3]), retentionYears: String(r[4]), reviewerRole: r[5], approverRole: r[6] }; });

    var users = [
      ['dcc', 'สุนิสา ควบคุมดี', 'MG', 'admin'], ['qmr', 'ประเสริฐ มั่นคง', 'MG', 'qmr'], ['md', 'วีระ ผู้นำ', 'MG', 'md'],
      ['prmgr', 'ธนพล บริหารผลิต', 'PR', 'manager'], ['pr01', 'สมชาย ผลิตไว', 'PR', 'reviewer'],
      ['enmgr', 'กิตติ วิศวกร', 'EN', 'manager'], ['en01', 'วิทยา ช่างเก่ง', 'EN', 'reviewer'],
      ['qa01', 'อรทัย ตรวจละเอียด', 'QA', 'reviewer'], ['op01', 'มานพ ขยันยิ่ง', 'PR', 'user']
    ];
    t.Users = users.map(function (r, i) {
      var salt = 'demo-' + r[0];
      return {
        id: 'u' + (i + 1), username: r[0], name: r[1], email: r[0] + '@example.com', dept: r[2], role: r[3], empCode: 'AT' + U.pad(i + 101, 4),
        passwordHash: sha256(DEMO_PASSWORD + salt), salt: salt, forceChange: 'N', active: 'Y', createdAt: nowIso
      };
    });

    // docNo, title, dept, owner, rev, effectiveDaysAgo, ชั้นความลับ, แหล่งที่มา (เอกสารภายนอก)
    var docs = [
      ['QM-MG-01', 'คู่มือคุณภาพ (Quality Manual)', 'MG', 'qmr', 5, 1700, 'C'],
      ['PD-MG-01', 'การควบคุมเอกสาร', 'MG', 'dcc', 8, 1800, 'C'],
      ['PD-MG-02', 'การควบคุมบันทึก', 'MG', 'dcc', 3, 1840, 'C'],
      ['PD-QA-01', 'การควบคุมผลิตภัณฑ์ที่ไม่เป็นไปตามข้อกำหนด', 'QA', 'qa01', 1, 400, 'B'],
      ['WI-PR-01', 'วิธีปฏิบัติงานเครื่องอัดขึ้นรูปหลอด (Impact Extrusion)', 'PR', 'pr01', 4, 200, 'B'],
      ['WI-PR-02', 'วิธีปฏิบัติงานเครื่องพิมพ์ลายหลอด (Printing)', 'PR', 'pr01', 2, 90, 'B'],
      ['WI-QC-01', 'วิธีตรวจสอบขนาดและความหนาผนังหลอด', 'QC', 'qa01', 1, 345, 'B'],
      ['EX-QA-01', 'ข้อกำหนดลูกค้า — หลอดบรรจุยา (Customer Specification)', 'QA', 'qa01', 2, 500, 'A', 'ลูกค้า (Customer Spec)'],
      ['FM-MG-03', 'ทะเบียนควบคุมเอกสาร (Master List)', 'MG', 'dcc', 2, 30, 'C'],
      ['FM-MG-42', 'บันทึกการทบทวนเอกสาร', 'MG', 'dcc', 0, 10, 'C'],
      ['FM-EN-07', 'ประวัติการซ่อมเครื่องจักร', 'EN', 'en01', 2, 60, 'B'],
      ['FM-QC-03', 'บันทึกผลการตรวจสอบหลอดก่อนส่งมอบ', 'QC', 'qa01', 1, 30, 'B'],
      ['SD-QA-01', 'ตารางการสุ่มตัวอย่าง (AQL Sampling Plan)', 'QA', 'qa01', 0, 500, 'B'],
      ['SD-PR-01', 'สูตรผสมแลคเกอร์เคลือบภายในหลอด', 'PR', 'prmgr', 1, 300, 'A']
    ];
    function typeOf(no) { return no.split('-')[0]; }
    function dtOf(code) { return t.DocTypes.filter(function (x) { return x.code === code; })[0]; }
    docs.forEach(function (r, i) {
      var type = typeOf(r[0]), dt = dtOf(type), eff = ago(r[5]), rm = Number(dt.reviewMonths);
      var doc = {
        id: 'd' + (i + 1), docNo: r[0], title: r[1], type: type, dept: r[2], owner: r[3], currentRev: U.pad(r[4], 2),
        status: 'ACTIVE', effectiveDate: eff, reviewMonths: String(rm), nextReviewDate: rm ? U.addMonths(eff, rm) : '',
        retentionYears: dt.retentionYears, obsoleteDate: '', confidentiality: r[6], source: r[7] || '',
        fileUrl: '', fileId: 'sample', createdAt: nowIso, updatedAt: nowIso
      };
      t.Documents.push(doc);
      for (var rv = 0; rv <= r[4]; rv++) {
        var revEff = ago(r[5] + (r[4] - rv) * 240);
        var nextEff = rv < r[4] ? ago(r[5] + (r[4] - rv - 1) * 240) : '';
        t.Revisions.push({
          id: doc.id + '-r' + rv, docId: doc.id, docNo: doc.docNo, rev: U.pad(rv, 2), effectiveDate: revEff,
          changeDesc: rv === 0 ? 'ออกเอกสารครั้งแรก' : ['ปรับปรุงขั้นตอนให้สอดคล้องกับการปฏิบัติงานจริง', 'เพิ่มเกณฑ์การตรวจสอบ', 'แก้ไขผู้รับผิดชอบตามโครงสร้างองค์กรใหม่', 'ปรับรูปแบบตาม ISO 9001:2015'][rv % 4],
          darNo: rv === 0 ? '' : 'DAR-' + revEff.slice(2, 4) + revEff.slice(5, 7) + '-0' + (10 + i),
          fileUrl: '', fileId: rv === r[4] ? 'sample' : '', status: rv === r[4] ? 'CURRENT' : 'OBSOLETE', approvedBy: 'qmr', obsoleteDate: nextEff, createdAt: nowIso
        });
      }
      var depts = [doc.dept].concat(doc.dept === 'QA' ? [] : ['QA']);
      depts.forEach(function (dp, k) {
        t.Distribution.push({ id: doc.id + '-c' + k, docId: doc.id, docNo: doc.docNo, rev: doc.currentRev, copyNo: 'C' + U.pad(k + 1, 2), dept: dp, holder: '', symbol: k === 0 ? '●' : '◐', copyType: 'CONTROLLED', issuedDate: eff, issuedBy: 'dcc', status: 'ISSUED', recalledDate: '', recalledBy: '', note: '' });
      });
    });
    // สำเนา Rev. เก่าที่ยังไม่ได้เรียกคืน + สำเนาไม่ควบคุม
    t.Distribution.push({ id: 'd11-old', docId: 'd11', docNo: 'FM-EN-07', rev: '01', copyNo: 'C02', dept: 'PR', holder: 'ไลน์ผลิต 2', symbol: '◐', copyType: 'CONTROLLED', issuedDate: ago(300), issuedBy: 'dcc', status: 'PENDING_RECALL', recalledDate: '', recalledBy: '', note: '' });
    t.Distribution.push({ id: 'd11-old2', docId: 'd11', docNo: 'FM-EN-07', rev: '01', copyNo: 'C01', dept: 'EN', holder: '', symbol: '●', copyType: 'CONTROLLED', issuedDate: ago(300), issuedBy: 'dcc', status: 'RECALLED', recalledDate: ago(58), recalledBy: 'dcc', note: '' });
    t.Distribution.push({ id: 'd1-unc', docId: 'd1', docNo: 'QM-MG-01', rev: '05', copyNo: 'C03', dept: 'SA', holder: 'แจกลูกค้า (ฉบับอ้างอิง)', symbol: '-', copyType: 'UNCONTROLLED', issuedDate: ago(100), issuedBy: 'dcc', status: 'ISSUED', recalledDate: '', recalledBy: '', note: '' });

    // เอกสารที่ยกเลิกแล้ว ครบอายุจัดเก็บ
    var oEff = ago(2400), oObs = ago(1400);
    t.Documents.push({ id: 'd99', docNo: 'FM-PR-04', title: 'ใบบันทึกการล้างแม่พิมพ์ (ยกเลิก)', type: 'FM', dept: 'PR', owner: 'pr01', currentRev: '01', status: 'OBSOLETE', effectiveDate: oEff, reviewMonths: '0', nextReviewDate: '', retentionYears: '3', obsoleteDate: oObs, confidentiality: 'B', source: '', fileUrl: '', fileId: '', createdAt: nowIso, updatedAt: nowIso });
    t.Revisions.push({ id: 'd99-r1', docId: 'd99', docNo: 'FM-PR-04', rev: '01', effectiveDate: oEff, changeDesc: 'ปรับช่องบันทึก', darNo: '', fileUrl: '', fileId: '', status: 'OBSOLETE', approvedBy: 'qmr', obsoleteDate: oObs, createdAt: nowIso });

    t.DocReviews = [
      { id: 'rv1', docId: 'd1', docNo: 'QM-MG-01', rev: '05', reviewDate: ago(380), result: 'NO_CHANGE', note: 'ทบทวนประจำปีร่วมกับผู้บริหาร เนื้อหายังสอดคล้อง', reviewer: 'qmr', nextReviewDate: U.addMonths(ago(1700), 60), createdAt: tsAgo(380) },
      { id: 'rv2', docId: 'd9', docNo: 'FM-MG-03', rev: '02', reviewDate: ago(20), result: 'NO_CHANGE', note: 'ตรวจทะเบียนก่อน Internal Audit', reviewer: 'dcc', nextReviewDate: '', createdAt: tsAgo(20) }
    ];

    var ym = today.slice(2, 4) + today.slice(5, 7);
    function dar(o) {
      var base = { docId: '', docNo: '', effectiveDate: '', distributeTo: '', confidentiality: 'B', trainingRequired: 'Y', reviewer: '', reviewDate: '', reviewComment: '', approver: '', approveDate: '', approveComment: '', releasedDate: '', resultRev: '', fileUrl: '', fileId: 'sample', updatedAt: nowIso };
      for (var k in o) base[k] = o[k];
      return base;
    }
    t.DARs = [
      dar({ id: 'r1', darNo: 'DAR-' + ym + '-001', reqType: 'REVISE', docId: 'd6', docNo: 'WI-PR-02', title: 'วิธีปฏิบัติงานเครื่องพิมพ์ลายหลอด (Printing)', type: 'WI', dept: 'PR', reason: 'เปลี่ยนหมึกพิมพ์เป็นชนิดใหม่ ต้องปรับค่าอุณหภูมิอบ', changeDesc: 'ข้อ 5.3 อุณหภูมิเตาอบจาก 180°C เป็น 170°C, เพิ่มขั้นตอนตรวจสีทุก 30 นาที', distributeTo: 'PR,QC', requester: 'op01', requesterName: 'มานพ ขยันยิ่ง', requestDate: ago(1), status: 'PENDING_REVIEW' }),
      dar({ id: 'r2', darNo: 'DAR-' + ym + '-002', reqType: 'NEW', title: 'วิธีปฏิบัติงานบำรุงรักษาเชิงป้องกัน (PM) เครื่องอัดขึ้นรูป', type: 'WI', dept: 'EN', reason: 'ยังไม่มีมาตรฐานการทำ PM ที่เป็นลายลักษณ์อักษร (ข้อพบจาก Internal Audit)', changeDesc: 'ออกเอกสารใหม่', distributeTo: 'EN,PR', requester: 'en01', requesterName: 'วิทยา ช่างเก่ง', requestDate: ago(4), status: 'PENDING_APPROVAL', reviewer: 'en01', reviewDate: ago(3), reviewComment: 'ตรวจสอบเนื้อหาแล้ว' }),
      dar({ id: 'r3', darNo: 'DAR-' + ym + '-003', reqType: 'REVISE', docId: 'd3', docNo: 'PD-MG-02', title: 'การควบคุมบันทึก', type: 'PD', dept: 'MG', reason: 'ครบรอบทบทวน 5 ปี และเพิ่มระยะเวลาจัดเก็บบันทึกการอบรม', changeDesc: 'ข้อ 6.2 ตารางระยะเวลาจัดเก็บ: บันทึกการอบรมเก็บตลอดอายุการทำงาน', distributeTo: 'MG,PR', confidentiality: 'C', requester: 'dcc', requesterName: 'สุนิสา ควบคุมดี', requestDate: ago(9), status: 'PENDING_TRAINING', reviewer: 'qmr', reviewDate: ago(8), reviewComment: 'เห็นด้วย', approver: 'qmr', approveDate: ago(6), approveComment: 'อนุมัติ ให้อบรมหัวหน้างานก่อนใช้' }),
      dar({ id: 'r4', darNo: 'DAR-' + ago(60).slice(2, 4) + ago(60).slice(5, 7) + '-004', reqType: 'REVISE', docId: 'd11', docNo: 'FM-EN-07', title: 'ประวัติการซ่อมเครื่องจักร', type: 'FM', dept: 'EN', reason: 'เพิ่มช่องบันทึกสาเหตุและเวลาหยุดเครื่อง', changeDesc: 'เพิ่มช่อง Root cause, Downtime (นาที)', effectiveDate: ago(60), distributeTo: 'EN,PR', trainingRequired: 'N', requester: 'en01', requesterName: 'วิทยา ช่างเก่ง', requestDate: ago(66), status: 'APPROVED', reviewer: 'en01', reviewDate: ago(65), approver: 'enmgr', approveDate: ago(62), approveComment: 'อนุมัติ', releasedDate: ago(62), resultRev: '02' }),
      dar({ id: 'r5', darNo: 'DAR-' + ago(40).slice(2, 4) + ago(40).slice(5, 7) + '-007', reqType: 'CANCEL', docId: 'd10', docNo: 'FM-MG-42', title: 'บันทึกการทบทวนเอกสาร', type: 'FM', dept: 'MG', reason: 'ย้ายไปบันทึกในระบบ ATi-DCC', trainingRequired: 'N', fileId: '', requester: 'dcc', requesterName: 'สุนิสา ควบคุมดี', requestDate: ago(40), status: 'REJECTED', reviewer: 'dcc', reviewDate: ago(39), approver: 'enmgr', approveDate: ago(38), approveComment: 'ให้ใช้แบบฟอร์มคู่ขนานจนกว่าระบบจะผ่าน Internal Audit' })
    ];
    t.TrainingTasks = [
      { id: 't1', darId: 'r3', darNo: t.DARs[2].darNo, docNo: 'PD-MG-02', rev: '04', dept: 'MG', status: 'DONE', completedDate: ago(4), completedBy: 'dcc', ref: 'TR-69-118', note: 'อบรมทีมระบบคุณภาพ 6 คน', createdAt: tsAgo(6) },
      { id: 't2', darId: 'r3', darNo: t.DARs[2].darNo, docNo: 'PD-MG-02', rev: '04', dept: 'PR', status: 'OPEN', completedDate: '', completedBy: '', ref: '', note: '', createdAt: tsAgo(6) }
    ];
    t.Logs = [
      { ts: tsAgo(9), user: 'dcc', action: 'DAR_CREATE', ref: t.DARs[2].darNo, detail: 'PD-MG-02 (REVISE)' },
      { ts: tsAgo(6), user: 'qmr', action: 'DAR_APPROVE', ref: t.DARs[2].darNo, detail: 'อนุมัติแล้ว รออบรม MG, PR ก่อนประกาศใช้' },
      { ts: tsAgo(4), user: 'dcc', action: 'TRAINING_DONE', ref: t.DARs[2].darNo, detail: 'MG · TR-69-118' },
      { ts: tsAgo(4), user: 'en01', action: 'DAR_CREATE', ref: t.DARs[1].darNo, detail: 'WI ใหม่ (NEW)' },
      { ts: tsAgo(3), user: 'en01', action: 'DAR_REVIEW_PASS', ref: t.DARs[1].darNo, detail: 'ตรวจสอบเนื้อหาแล้ว' },
      { ts: tsAgo(1), user: 'op01', action: 'DAR_CREATE', ref: t.DARs[0].darNo, detail: 'WI-PR-02 (REVISE)' }
    ];
    return t;
  }

  function createDb() {
    var t = storeGet();
    if (!t || !t.Users) { t = seed(); storeSet(t); }
    var files = {};
    function save() { storeSet(t); }
    return {
      demo: true,
      remindDays: (window.DCC_CONFIG && window.DCC_CONFIG.REMIND_DAYS) || 30,
      sessionHours: 12,
      all: function (name) { return t[name] || (t[name] = []); },
      insert: function (name, obj) { (t[name] = t[name] || []).push(JSON.parse(JSON.stringify(obj))); save(); },
      update: function (name, key, val, patch) {
        var rows = t[name] || [];
        for (var i = 0; i < rows.length; i++) if (String(rows[i][key]) === String(val)) { Object.assign(rows[i], patch); break; }
        save();
      },
      hash: sha256, uuid: uuid,
      now: function () { return new Date(); },
      today: function () { return localIso(new Date()); },
      saveFile: function (name, mime, b64) {
        // เดโม: เก็บไฟล์ไว้ในหน่วยความจำเท่านั้น (หายเมื่อรีเฟรช)
        var id = uuid(); files[id] = { name: name, mime: mime, data: b64 };
        return { id: id, url: '' };
      },
      readFile: function (id) { return id === 'sample' ? SAMPLE_PDF : (files[id] || null); },
      hrEmployees: function () {
        return t.Users.map(function (u) { return { empCode: u.empCode, name: u.name, nickname: '', department: u.dept, position: u.role, email: u.email }; })
          .concat([{ empCode: 'AT0201', name: 'นางสาว ปวีณา ใจดี', nickname: 'ปุ้ย', department: 'QC', position: 'QC Inspector', email: '' },
            { empCode: 'AT0202', name: 'นาย ศักดิ์ชัย แข็งแรง', nickname: 'ชัย', department: 'PR', position: 'Operator', email: '' }]);
      },
      notify: function (emails, subject) { if (window.console) console.info('[DEMO email]', emails.join(', '), subject); }
    };
  }

  return {
    createDb: createDb, sha256: sha256, DEMO_PASSWORD: DEMO_PASSWORD,
    reset: function () { try { localStorage.removeItem(KEY); } catch (e) { } }
  };
})();


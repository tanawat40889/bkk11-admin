(function () {
"use strict";
const URL_ = "https://cqdzfsucpivsgznfpjxl.supabase.co";
const PUBLISHABLE_KEY = "sb_publishable_XkUBjE3M7HUiuDv7YwsbKA_mSu0ToEc";
const SESSION_KEY = "tokan_session_v1";
const OFFLINE = "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง";
const PHOTO_BUCKET = "form1050-photos";
const $ = id => document.getElementById(id);

const load = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { return null; } };
const save = s => { try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) {} };
const clear = () => { try { localStorage.removeItem(SESSION_KEY); } catch (e) {} };
const fresh = s => !!(s && s.access_token && s.expires_at && s.expires_at * 1000 > Date.now() + 60000);
let refreshing = null;
function refresh(s) {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const cur = load();
    if (cur && s && cur.refresh_token !== s.refresh_token && fresh(cur)) return cur;
    const base = cur && cur.refresh_token ? { ...s, ...cur } : s;
    let r = null, d = null;
    try {
      r = await fetch(`${URL_}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { apikey: PUBLISHABLE_KEY, "content-type": "application/json" }, body: JSON.stringify({ refresh_token: base.refresh_token }) });
      if (r.ok) d = await r.json();
    } catch (e) {}
    if (d && d.access_token) {
      const next = { ...base, access_token: d.access_token, refresh_token: d.refresh_token, expires_at: d.expires_at };
      save(next);
      return next;
    }
    const again = load();
    if (again && again.refresh_token !== base.refresh_token && fresh(again)) return again;
    if (r && [400, 401, 403].includes(r.status)) return null;
    throw new Error(OFFLINE);
  })().finally(() => { refreshing = null; });
  return refreshing;
}
async function call(path, init = {}) {
  let s = load();
  if (!s) throw Object.assign(new Error("signed out"), { status: 401 });
  const fetchWithToken = token => fetch(`${URL_}/rest/v1/${path}`, { method: init.method || "GET", headers: { apikey: PUBLISHABLE_KEY, Authorization: "Bearer " + token, "content-type": "application/json" }, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  let r = await fetchWithToken(s.access_token);
  if (r.status === 401) {
    s = await refresh(s);
    if (!s) throw Object.assign(new Error("expired"), { status: 401 });
    r = await fetchWithToken(s.access_token);
  }
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) {  }
  if (!r.ok) throw Object.assign(new Error((data && data.message) || `HTTP ${r.status}`), { status: r.status, code: data && data.code });
  return data;
}
const rpc = (name, args = {}) => call(`rpc/${name}`, { method: "POST", body: args });

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

async function storage(path, init = {}) {
  let s = load();
  if (!s) throw Object.assign(new Error("signed out"), { status: 401 });
  const send = token => fetch(`${URL_}/storage/v1/${path}`, { ...init, headers: { apikey: PUBLISHABLE_KEY, Authorization: "Bearer " + token, ...init.headers } });
  let r = await send(s.access_token);
  if (r.status === 401) {
    s = await refresh(s);
    if (s) r = await send(s.access_token);
  }
  return r;
}
const photoDelete = path => storage(`object/${PHOTO_BUCKET}/${path}`, { method: 'DELETE' }).catch(() => null);
async function photoLoad(path) {
  const res = await storage(`object/authenticated/${PHOTO_BUCKET}/${path}`);
  if (!res.ok) throw new Error('โหลดรูปไม่สำเร็จ');
  return URL.createObjectURL(await res.blob());
}
async function photoUpload(blob) {
  const path = `${crypto.randomUUID()}.jpg`;
  const res = await storage(`object/${PHOTO_BUCKET}/${path}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }, body: blob });
  if (!res.ok) throw new Error('อัปโหลดรูปไม่สำเร็จ');
  return path;
}

const MAX_BATCH = 10;
let formRows = [];
const formSel = new Set();
const selectable = r => r.status !== 'rejected';
const bulkWarn = t => { $('formBulkWarn').hidden = !t; $('formBulkWarn').textContent = t || ''; };
const syncChecks = () => document.querySelectorAll('.frm-pick input').forEach(c => { c.checked = formSel.has(Number(c.dataset.id)); });
const fmtDateTime = d => new Date(d).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });

async function refreshFormBadge() {
  try {
    const n = (await rpc('form1050_admin_list', { p_status: 'pending', p_limit: 500 })).length;
    $('formCount').textContent = n;
    $('formCount').hidden = !n;
  } catch {   }
}

let listSeq = 0;
async function renderForms() {
  const seq = ++listSeq;
  const list = $('formList');
  list.replaceChildren(el('p', 'dim', 'กำลังโหลด…'));
  formRows = [];
  updateBulk();
  try {
    const f = $('formStatus').value;
    const status = { pending: 'pending', approved_unsent: 'approved', sent: 'approved', rejected: 'rejected' }[f] || null;
    let rows = await rpc('form1050_admin_list', { p_status: status, p_limit: 200 });
    if (seq !== listSeq) return;
    if (f === 'approved_unsent') rows = rows.filter(r => !r.emailed_at);
    if (f === 'sent') rows = rows.filter(r => r.emailed_at);
    const tf = $('formType').value;
    if (tf) rows = rows.filter(r => (r.form_type || '1050') === tf);
    list.replaceChildren();
    if (!rows.length) list.append(el('p', 'dim', f === 'pending' ? 'ไม่มีแบบฟอร์มที่รอตรวจสอบ' : 'ไม่มีแบบฟอร์มในสถานะนี้'));
    formRows = rows;
    for (const id of [...formSel]) if (!rows.some(r => r.id === id && selectable(r))) formSel.delete(id);
    rows.forEach(r => list.append(formRow(r)));
    updateBulk();
    refreshFormBadge();
    renderPhotoStats();
  } catch (e) {
    if (seq !== listSeq) return;
    list.replaceChildren(el('p', 'err-note', e.code === '42501' ? 'ไม่มีสิทธิ์ดูแบบฟอร์ม' : e.message));
  }
}

async function renderPhotoStats() {
  const line = $('formPhotoStats'), btn = $('formOrphanBtn');
  try {
    const [st] = await rpc('form1050_photo_stats');
    const mb = st.bytes / 1048576;
    line.textContent = `รูปที่เก็บไว้ ${st.files} ไฟล์ · ${mb < 0.1 && st.files ? '< 0.1' : mb.toFixed(1)} MB (ฟรี 1,000 MB)`;
    const orphans = st.orphans || [];
    btn.hidden = !orphans.length;
    btn.textContent = `ลบรูปค้างที่ไม่มีฟอร์ม (${orphans.length} ไฟล์)`;
    btn.onclick = async () => {
      if (!confirm(`ลบรูปค้าง ${orphans.length} ไฟล์ที่ไม่มีฟอร์มไหนใช้อยู่?`)) return;
      btn.disabled = true;
      await Promise.all(orphans.map(photoDelete));
      btn.disabled = false;
      renderPhotoStats();
    };
  } catch { line.textContent = ''; btn.hidden = true; }
}

function formRow(r) {
  const card = el('div', 'frm');
  const head = el('div', 'acc-head');
  const label = form1050State(r).label;
  if (selectable(r)) {
    const pick = el('label', 'frm-pick');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = formSel.has(r.id);
    cb.setAttribute('aria-label', `เลือก ${r.name_snap || r.mt_co}`);
    cb.dataset.id = r.id;
    cb.addEventListener('change', () => {
      if (cb.checked && formSel.size >= MAX_BATCH) { cb.checked = false; bulkWarn(`เลือกได้ไม่เกิน ${MAX_BATCH} ฉบับต่อเมล`); return; }
      if (cb.checked) formSel.add(r.id); else formSel.delete(r.id);
      bulkWarn('');
      updateBulk();
    });
    pick.append(cb);
    head.append(pick);
  }
  head.append(el('b', '', r.name_snap || `รหัส ${r.mt_co}`), el('span', 'chip-state', `แบบ ${r.form_type || '1050'}`), form1050Chip(r));
  if (r.edited_by_admin) head.append(el('span', 'chip-state', 'แอดมินแก้ไขแล้ว'));
  if (r.photo_path) head.append(el('span', 'chip-state', 'มีรูป'));
  card.append(head, form1050Steps(r), el('p', 'dim', `รหัส ${r.mt_co} · ส่งเมื่อ ${fmtDateTime(r.submitted_at)} โดย ${r.submitter_name || 'บัญชี staff'}`));
  if (r.reviewed_at) card.append(el('p', 'dim', `${r.status === 'rejected' ? 'ไม่อนุมัติ' : 'อนุมัติ'}เมื่อ ${fmtDateTime(r.reviewed_at)}${r.reviewer_name ? ' โดย ' + r.reviewer_name : ''}`));
  if (r.emailed_at) card.append(el('p', 'dim', `ส่งอีเมลแล้วเมื่อ ${fmtDateTime(r.emailed_at)} ถึง ${r.emailed_to}`));
  if (r.admin_note) card.append(el('p', 'frm-note', `หมายเหตุ: ${r.admin_note}`));
  const b = el('button', 'btn-outline', 'เปิด / แก้ไข');
  b.type = 'button';
  b.addEventListener('click', () => openFormRow(r));
  card.append(b);
  return card;
}

async function callFormMail(body) {
  let s = load();
  if (!s) throw new Error('หมดเวลาเข้าสู่ระบบ กรุณาเข้าใหม่');
  const send = token => fetch(`${URL_}/functions/v1/form1050-mail`, { method: 'POST', headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let res;
  try { res = await send(s.access_token); } catch (e) { throw new Error('เชื่อมต่อไม่ได้'); }
  if (res.status === 401) {
    s = await refresh(s);
    if (s) res = await send(s.access_token);
  }
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || d.message || `ส่งอีเมลไม่สำเร็จ (${res.status})`);
  return d;
}

const blobToB64 = blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(blob); });

function updateBulk() {
  const pick = formRows.filter(selectable), sel = pick.filter(r => formSel.has(r.id));
  $('formBulk').hidden = !pick.length;
  $('formSelAll').checked = !!sel.length && sel.length === Math.min(pick.length, MAX_BATCH);
  const p = sel.filter(r => r.status !== 'approved').length;
  $('formSelCount').textContent = sel.length ? `เลือก ${sel.length} ฉบับ (รออนุมัติ ${p} · อนุมัติแล้ว ${sel.length - p})` : 'ติ๊กเลือกฟอร์มที่จะส่งอีเมลพร้อมกัน';
  $('formBulkBtn').disabled = !sel.length;
}

async function bulkSend() {
  const sel = formRows.filter(r => selectable(r) && formSel.has(r.id));
  if (!sel.length) return;
  if (sel.length > MAX_BATCH) { bulkWarn(`เลือกได้ไม่เกิน ${MAX_BATCH} ฉบับต่อเมล (ตอนนี้เลือก ${sel.length})`); return; }
  const pending = sel.filter(r => r.status !== 'approved'), photos = sel.filter(r => r.photo_path).length;
  if (!confirm(`${pending.length ? `อนุมัติ ${pending.length} ฉบับ และ` : ''}ส่งอีเมลเดียวรวม ${sel.length} ฉบับ\n(แนบรูปฟอร์ม ${sel.length} ไฟล์${photos ? ` + รูปถ่าย ${photos} ไฟล์` : ''})`)) return;
  const btn = $('formBulkBtn'), msg = $('formBulkMsg');
  const say = (t, kind) => { msg.hidden = !t; msg.textContent = t || ''; msg.className = `status ${kind || ''}`; };
  btn.disabled = true;
  const urls = [];
  try {
    for (let i = 0; i < pending.length; i++) {
      say(`กำลังอนุมัติ ${i + 1}/${pending.length}…`, 'busy');
      await rpc('form1050_admin_save', { p_id: pending[i].id, p_data: null, p_status: 'approved', p_note: pending[i].admin_note || null, p_photo_path: null, p_clear_photo: false });
    }
    const items = [];
    for (let i = 0; i < sel.length; i++) {
      say(`กำลังสร้างรูปฟอร์ม ${i + 1}/${sel.length}…`, 'busy');
      const r = sel[i];
      let url = null;
      if (r.photo_path) {
        try { url = await photoLoad(r.photo_path); urls.push(url); } catch { throw new Error(`โหลดรูปถ่ายของ ${r.name_snap || r.mt_co} ไม่สำเร็จ`); }
      }
      items.push({ id: r.id, image: await toJpegB64(await renderFormPng(r.form_type || '1050', r.data, url)) });
    }
    say('กำลังส่งอีเมล…', 'busy');
    const d = await callFormMail({ items });
    formSel.clear();
    say(`ส่งอีเมลเดียวรวม ${d.count} ฉบับ${d.photos ? ` (มีรูปถ่าย ${d.photos} รูป)` : ''} ไปที่ ${sentTo(d)} แล้ว`, 'ok');
  } catch (e) {
    say(`ไม่สำเร็จ: ${e.message}${pending.length ? ' (ฉบับที่อนุมัติไปแล้วยังคงอนุมัติอยู่ เลือกซ้ำแล้วกดส่งอีกครั้งได้)' : ''}`, 'err');
  } finally {
    urls.forEach(u => URL.revokeObjectURL(u));
    await renderForms();
  }
}

async function toJpegB64(blob) {
  const img = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);
  img.close();
  const jpg = await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.92));
  if (!jpg) throw new Error('สร้างรูปแบบฟอร์มไม่สำเร็จ');
  return blobToB64(jpg);
}

const sentTo = d => `${d.to}${d.cc ? ` (CC ${d.cc})` : ''}`;

async function emailForm(id, extra) {
  const blob = await extra.renderPng();
  if (!blob) throw new Error('สร้างรูปแบบฟอร์มไม่สำเร็จ');
  return callFormMail({ id, image: await toJpegB64(blob) });
}

const MAIL_FIELDS = { to: 'mailTo', cc: 'mailCc', subject: 'mailSubject', body: 'mailBody' };
const mailValues = () => Object.fromEntries(Object.entries(MAIL_FIELDS).map(([key, id]) => [key, $(id).value]));
const MAIL_SAMPLE = { 'จำนวน': '2', 'แบบฟอร์ม': '1020, 1050', 'รายการเอกสาร': '- แบบขอเสนอหัวหน้า 1020 จำนวน 1 ชุด\n- แบบติดต่องานทะเบียน 1050 จำนวน 1 ชุด', 'ไฟล์แนบ': 'แบบขอเสนอหัวหน้า 1020\n1234567.jpg\n\nแบบติดต่องานทะเบียน 1050\n2345678.jpg\n2345678-photo.jpg' };
const mailFill = text => text.replace(/\{(จำนวน|แบบฟอร์ม|รายการเอกสาร|ไฟล์แนบ)\}/g, (_, key) => MAIL_SAMPLE[key]);
let mailLoaded = false;

function mailSay(text, kind) {
  const status = $('mailStatus');
  status.hidden = !text;
  status.textContent = text || '';
  status.className = `status ${kind || ''}`;
}

const mailBusy = busy => { $('mailSave').disabled = $('mailTest').disabled = busy || !mailLoaded; };

function mailPreview() {
  const v = mailValues();
  $('mailPreview').replaceChildren(
    el('p', 'dim', `ถึง: ${v.to.trim() || $('mailTo').placeholder || 'ที่อยู่เดิมของระบบ'}`),
    ...(v.cc.trim() ? [el('p', 'dim', `CC: ${v.cc.trim()}`)] : []),
    el('b', '', mailFill(v.subject)),
    el('pre', '', mailFill(v.body)));
}

function mailShow(s) {
  for (const [key, id] of Object.entries(MAIL_FIELDS)) $(id).value = s[key] || '';
  $('mailBy').textContent = s.updated_at ? `แก้ล่าสุด ${fmtDateTime(s.updated_at)}${s.updated_by ? ' โดย ' + s.updated_by : ''}` : '';
  mailPreview();
}

async function mailSender() {
  const line = $('mailSender');
  line.textContent = 'กำลังตรวจบัญชีผู้ส่ง…';
  try {
    const d = await callFormMail({ action: 'status' });
    $('mailTo').placeholder = d.default_to || '';
    line.textContent = d.ready ? `ส่งจาก ${d.from}` : 'ยังส่งอีเมลไม่ได้: ยังไม่ได้ใส่ GMAIL_USER และ GMAIL_APP_PASSWORD ที่ Supabase > Edge Functions > Secrets';
    mailPreview();
  } catch (e) {
    line.textContent = `ตรวจบัญชีผู้ส่งไม่ได้: ${e.message}`;
  }
}

async function openMailSettings() {
  mailLoaded = false;
  mailShow({});
  $('mailSender').textContent = '';
  $('mailSet').showModal();
  mailSay('กำลังโหลด…', 'busy');
  mailBusy(true);
  try {
    mailShow(await rpc('form_mail_settings_get'));
    mailLoaded = true;
    mailSay('');
    mailSender();
  } catch (e) {
    mailSay(`โหลดการตั้งค่าไม่สำเร็จ: ${e.message}`, 'err');
  }
  mailBusy(false);
}

async function saveMailSettings(thenTest) {
  if (!mailLoaded) return;
  mailBusy(true);
  mailSay('กำลังบันทึก…', 'busy');
  try {
    mailShow(await rpc('form_mail_settings_save', { p_data: mailValues() }));
    if (thenTest) {
      mailSay('บันทึกแล้ว กำลังส่งทดสอบ…', 'busy');
      const d = await callFormMail({ action: 'test' });
      mailSay(`บันทึกแล้ว และส่งทดสอบไปที่ ${d.to} แล้ว`, 'ok');
    } else {
      mailSay('บันทึกแล้ว', 'ok');
    }
  } catch (e) {
    mailSay(e.message, 'err');
  }
  mailBusy(false);
}

const formState = () => JSON.stringify([...document.querySelectorAll('#form1050Page .f1050-t, #form1050Page .f1050-d, #form1050Page .f1050-c, #form1050Page .f1050-sig img')].map(e => e.matches('input') ? e.value : e.getAttribute(e.matches('img') ? 'src' : 'aria-pressed')));

async function openFormRow(r) {

  let photoUrl = null, photoNote = '';
  if (r.photo_path) {
    try { photoUrl = await photoLoad(r.photo_path); } catch { photoNote = ' · โหลดรูปไม่สำเร็จ'; }
  }

  let savedState = '';
  const save = async (values, extra, status, note) => {
    const state = formState();
    let newPath = null;
    if (extra.photoBlob) newPath = await photoUpload(extra.photoBlob);
    let oldPath;
    try {
      oldPath = await rpc('form1050_admin_save', {
        p_id: r.id, p_data: state === savedState ? null : values, p_status: status, p_note: note,
        p_photo_path: newPath, p_clear_photo: !!extra.photoRemoved,
      });
    } catch (e) { if (newPath) photoDelete(newPath); throw e; }
    savedState = state;
    if (oldPath) photoDelete(oldPath);
    await renderForms();
  };

  const approveAndMail = async (v, x) => {
    await save(v, x, 'approved', r.admin_note || null);
    try {
      const d = await emailForm(r.id, x);
      await renderForms();
      return `อนุมัติแล้ว ส่งอีเมลไปที่ ${sentTo(d)} แล้ว`;
    } catch (e) {
      throw new Error(`อนุมัติแล้ว แต่ส่งอีเมลไม่สำเร็จ: ${e.message} (แก้ปัญหาแล้วกดปุ่มส่งอีเมลอีกครั้ง)`);
    }
  };
  const actions = [{ label: 'บันทึกการแก้ไข', run: async (v, x) => { await save(v, x, null, null); return 'บันทึกการแก้ไขแล้ว'; } }];
  if (r.status === 'approved') {
    actions.push({
      label: 'ส่งอีเมลอีกครั้ง', kind: 'primary', confirm: 'ส่งอีเมลฟอร์มนี้อีกครั้ง? (จะบันทึกการแก้ไขที่ทำไว้ก่อน)',
      run: async (v, x) => { await save(v, x, null, null); const d = await emailForm(r.id, x); await renderForms(); return `ส่งอีเมลไปที่ ${sentTo(d)} แล้ว`; },
    });
  } else {
    actions.push({ label: 'อนุมัติ + ส่งอีเมล', kind: 'primary', close: true, confirm: 'อนุมัติแบบฟอร์มนี้ และส่งอีเมลพร้อมไฟล์แนบ?', run: approveAndMail });
  }
  actions.push({
    label: 'ไม่อนุมัติ', kind: 'danger', close: true,
    run: async (v, x) => {
      const note = prompt('เหตุผลที่ไม่อนุมัติ (ใส่หรือไม่ใส่ก็ได้)', r.admin_note || '');
      if (note === null) throw new Error('ยกเลิก ยังไม่ได้เปลี่ยนสถานะ');
      await save(v, x, 'rejected', note);
      return 'บันทึกว่าไม่อนุมัติแล้ว';
    },
  });
  if (r.status !== 'pending') actions.push({ label: 'ย้ายกลับเป็นรออนุมัติ', run: async (v, x) => { await save(v, x, 'pending', null); return 'ย้ายกลับเป็นรออนุมัติแล้ว'; } });
  actions.push({
    label: 'ลบ', kind: 'danger', close: true, confirm: `ลบแบบฟอร์มของ ${r.name_snap || r.mt_co} ถาวร? (รวมรูป กู้คืนไม่ได้)`,
    run: async () => {
      const oldPath = await rpc('form1050_admin_delete', { p_id: r.id });
      if (oldPath) photoDelete(oldPath);
      await renderForms();
      return 'ลบแล้ว';
    },
  });
  const label = form1050State(r).label;
  const ftype = r.form_type || '1050';
  openForm(ftype, null, {
    title: `${FORM_TYPES[ftype].th} · ${r.name_snap || r.mt_co}`,
    meta: `สถานะ: ${label} · ส่งเมื่อ ${fmtDateTime(r.submitted_at)} โดย ${r.submitter_name || 'บัญชี staff'}${r.admin_note ? ' · หมายเหตุ: ' + r.admin_note : ''}${photoNote}`,
    hint: `แก้ไขได้ทุกช่อง รวมถึงเพิ่ม/เปลี่ยน/ลบรูป กด "บันทึกการแก้ไข" เพื่อเก็บไว้ หรือกด ${r.status === 'approved' ? '"ส่งอีเมลอีกครั้ง" เพื่อเก็บการแก้ไขและส่งอีเมลพร้อมรูปฟอร์มที่แก้แล้ว' : '"อนุมัติ + ส่งอีเมล" เพื่อเก็บการแก้ไข อนุมัติ และส่งอีเมลพร้อมรูปฟอร์มที่แก้แล้ว'}`,
    values: r.data,
    photoUrl,
    fileName: `${ftype}-${r.mt_co}`,
    actions,
  });
  savedState = formState();
}

function deny(text, needSignIn, canRetry) {
  $('msg').textContent = text;
  $('msg').hidden = false;
  $('msg').classList.toggle('err-note', !needSignIn);
  $('signin-hint').hidden = !needSignIn;
  $('retry').hidden = !canRetry;
  $('content').hidden = true;
}

function initUi() {
  $('formStatus').addEventListener('change', () => { formSel.clear(); renderForms(); });
  $('formType').addEventListener('change', () => { formSel.clear(); renderForms(); });
  $('formSelAll').addEventListener('change', e => {
    const rows = formRows.filter(selectable);
    formSel.clear();
    if (e.target.checked) rows.slice(0, MAX_BATCH).forEach(r => formSel.add(r.id));
    bulkWarn(e.target.checked && rows.length > MAX_BATCH ? `เลือกได้ไม่เกิน ${MAX_BATCH} ฉบับต่อเมล จึงเลือก ${MAX_BATCH} ฉบับแรกจากทั้งหมด ${rows.length} ฉบับ ส่งชุดนี้เสร็จแล้วค่อยเลือกชุดถัดไป` : '');
    syncChecks();
    updateBulk();
  });
  $('formBulkBtn').addEventListener('click', bulkSend);
  $('formReload').addEventListener('click', renderForms);
  $('mailSetBtn').addEventListener('click', openMailSettings);
  $('mailClose').addEventListener('click', () => $('mailSet').close());
  $('mailForm').addEventListener('submit', e => { e.preventDefault(); saveMailSettings(false); });
  $('mailForm').addEventListener('input', mailPreview);
  $('mailTest').addEventListener('click', () => saveMailSettings(true));
}

async function start() {
  $('msg').textContent = 'กำลังโหลด…';
  $('msg').classList.remove('err-note');
  $('msg').hidden = false;
  $('signin-hint').hidden = true;
  $('retry').hidden = true;
  let s = load();
  if (!s) return deny('ยังไม่ได้เข้าสู่ระบบ', true);
  if (!fresh(s)) {
    try { s = await refresh(s); } catch (e) { return deny(e.message, false, true); }
    if (!s) { clear(); return deny('หมดเวลาเข้าสู่ระบบ', true); }
  }
  AdminNav.resolve(rpc);
  try {
    await rpc('form1050_admin_list', { p_status: 'pending', p_limit: 1 });
  } catch (e) {
    if (e.status === 401) return deny('หมดเวลาเข้าสู่ระบบ', true);
    if (e.code === '42501' || e.status === 403) return deny('หน้านี้เปิดได้เฉพาะหัวหน้ายุวชนชาย ระดับรวมภาค', false);
    return deny(e.status === undefined ? OFFLINE : 'โหลดไม่สำเร็จ ลองรีเฟรชหน้านี้อีกครั้ง', false, true);
  }
  $('msg').hidden = true;
  $('content').hidden = false;
  renderForms();
}

initUi();
if (location.hash === '#approved_unsent') $('formStatus').value = 'approved_unsent';
$('retry').addEventListener('click', start);
start();
})();

"use strict";

(() => {
  const SPECS = window.FORM_SPECS;

  const FORMS = {
    '1050': { th: 'แบบติดต่องานทะเบียน 1050', short: '1050', image: 'assets/form1050.png', photo: { x: 474.5, y: 108.2, w: 80.7, h: 93.7 },

      sigs: [
        { id: 'L', x: 150, y: 727, w: 165, h: 24, code: 'id6b', chip: { x: 322, y: 733 } },
        { id: 'R', x: 418, y: 686, w: 130, h: 20, code: 'id6a', chip: { x: 552, y: 689 } },
      ] },
    '1020': { th: 'แบบขอเสนอหัวหน้า 1020', short: '1020', image: 'assets/form1020.png' },
    '2020': { th: 'แบบติดต่อบัตรสมาชิกบำรุง 2020', short: '2020', image: 'assets/form2020.png' },
  };
  window.FORM_TYPES = FORMS;
  const REGION = 'มหานคร 3';
  let type = null, spec = null;

  const TEXT_PT = 10.5;
  const DIGIT_PT = 11.5;
  const INK = '#0a2a6e';

  const PHOTO_W = 360, PHOTO_H = 418, PHOTO_MAX_BYTES = 70000;
  const DESIGN_W = 920;
  const COARSE = window.matchMedia('(pointer: coarse)').matches;
  const pctX = v => `${(v / spec.w * 100).toFixed(3)}%`;
  const pctY = v => `${(v / spec.h * 100).toFixed(3)}%`;
  const sizeCss = pt => `calc(${pt} * var(--pt))`;

  let dlg = null, page = null, fitBox = null, scroller = null, ro = null, fileInput = null, photoBox = null;
  let sig = {};
  let sigEls = {};
  let photo = { blob: null, url: null, existing: false, removed: false };
  let current = null;
  let busy = false;

  function build() {
    dlg = document.createElement('dialog');
    dlg.id = 'formModal';
    dlg.innerHTML = `
      <div class="form-bar">
        <div class="form-title" id="f1050Title"></div>
        <p class="form-meta" id="f1050Meta" hidden></p>
        <div class="form-actions" id="f1050Actions"></div>
        <p class="form-hint" id="f1050Hint"></p>
        <p class="form-status" id="f1050Status" role="status" hidden></p>
      </div>
      <div class="form-scroll">
        <div class="form-fit"><div class="form-page" id="form1050Page"><img src="assets/form1050.png" alt="แบบติดต่องานทะเบียน 1050" draggable="false"></div></div>
      </div>`;
    document.body.append(dlg);
    page = dlg.querySelector('#form1050Page');
    fitBox = dlg.querySelector('.form-fit');
    scroller = dlg.querySelector('.form-scroll');

    fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.hidden = true;
    fileInput.addEventListener('change', onPickPhoto);
    dlg.append(fileInput);

    page.addEventListener('input', e => {
      const t = e.target;
      if (t.classList.contains('f1050-t')) { fit(t); return; }
      if (!t.classList.contains('f1050-d')) return;
      t.value = t.value.replace(/\D/g, '').slice(-1);
      if (t.value) rowInputs(t)[Number(t.dataset.k) + 1]?.focus();
    });
    page.addEventListener('keydown', e => {
      const t = e.target;
      if (!t.classList.contains('f1050-d')) return;
      const row = rowInputs(t), k = Number(t.dataset.k);
      if (e.key === 'Backspace' && !t.value) { row[k - 1]?.focus(); }
      else if (e.key === 'ArrowLeft') { row[k - 1]?.focus(); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { row[k + 1]?.focus(); e.preventDefault(); }
    });
    page.addEventListener('paste', e => {
      const t = e.target;
      if (!t.classList.contains('f1050-d')) return;
      const digits = (e.clipboardData?.getData('text') || '').replace(/\D/g, '');
      if (!digits) return;
      e.preventDefault();
      const row = rowInputs(t);
      let k = Number(t.dataset.k);
      for (const d of digits) { if (!row[k]) break; row[k++].value = d; }
      row[Math.min(k, row.length - 1)].focus();
    });

    ro = new ResizeObserver(() => {
      const s = Math.max(0.2, Math.min(1, (scroller.clientWidth - 24) / DESIGN_W));
      fitBox.style.setProperty('--s', s.toFixed(4));
    });
    ro.observe(scroller);

    const reset = () => { if (crop.el) { crop.el.hidden = true; if (crop.prevSrc) URL.revokeObjectURL(crop.prevSrc.url); crop.prevSrc = null; } clearAll(); current = null; };
    dlg.addEventListener('close', reset);
  }

  function mountForm(t) {
    resetPhoto(false);
    type = t;
    spec = SPECS[t];
    page.querySelectorAll('.f1050-t, .f1050-d, .f1050-c, .f1050-photo, .f1050-sig, .f1050-sigbtn').forEach(e => e.remove());
    photoBox = null;
    sigEls = {};
    const bg = page.querySelector('img');
    bg.src = FORMS[t].image;
    bg.alt = FORMS[t].th;

    for (const f of spec.fields) {
      const i = document.createElement('input');
      i.type = 'text';
      i.className = 'f1050-t';
      i.dataset.id = f.id;
      i.autocomplete = 'off';
      i.spellcheck = false;
      i.setAttribute('aria-label', /name/.test(f.id) ? 'ชื่อ-สกุล' : 'ช่องกรอก');
      Object.assign(i.style, { left: pctX(f.x), top: pctY(f.y - 1), width: pctX(f.w), height: pctY(f.h + 1) });
      const extra = Math.max(0, 0.38 * (f.h - 15.4));
      if (extra) i.style.paddingTop = `calc(${extra.toFixed(2)} * var(--pt))`;
      page.append(i);
    }
    for (const b of spec.boxes) {
      b.xs.forEach((x, k) => {
        const i = document.createElement('input');
        i.type = 'text';
        i.inputMode = 'numeric';
        i.maxLength = 1;
        i.className = 'f1050-d';
        i.dataset.row = b.id;
        i.dataset.k = k;
        i.autocomplete = 'off';
        i.setAttribute('aria-label', `เลขหมายประจำตัว หลักที่ ${k + 1}`);
        Object.assign(i.style, { left: pctX(x), top: pctY(b.y), width: pctX(b.w), height: pctY(b.h) });
        page.append(i);
      });
    }
    for (const c of spec.circles) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'f1050-c';
      btn.dataset.id = c.id;
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('aria-label', 'ติ๊กเลือก');
      Object.assign(btn.style, { left: pctX(c.x), top: pctY(c.y), width: pctX(c.w ?? c.s), height: pctY(c.h ?? c.s) });
      btn.addEventListener('click', () => btn.setAttribute('aria-pressed', String(btn.getAttribute('aria-pressed') !== 'true')));
      page.append(btn);
    }
    const ph = FORMS[t].photo;
    if (ph) {
      photoBox = document.createElement('div');
      photoBox.className = 'f1050-photo';
      Object.assign(photoBox.style, { left: pctX(ph.x), top: pctY(ph.y), width: pctX(ph.w), height: pctY(ph.h) });
      photoBox.innerHTML = '<img class="f1050-photo-img" alt="รูปถ่าย" hidden><button type="button" class="f1050-photo-pick" aria-label="เพิ่มหรือเปลี่ยนรูปถ่าย"><span>เพิ่มรูป</span></button>';
      photoBox.querySelector('.f1050-photo-pick').addEventListener('click', () => fileInput.click());
      page.append(photoBox);
    }
    for (const sg of FORMS[t].sigs || []) {
      const box = document.createElement('div');
      box.className = 'f1050-sig';
      Object.assign(box.style, { left: pctX(sg.x), top: pctY(sg.y), width: pctX(sg.w), height: pctY(sg.h) });
      const img = document.createElement('img');
      img.alt = 'ลายเซ็น';
      img.draggable = false;
      img.hidden = true;
      box.append(img);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'f1050-sigbtn';
      btn.hidden = true;
      Object.assign(btn.style, { left: pctX(sg.chip.x), top: pctY(sg.chip.y) });
      btn.addEventListener('click', () => onSigBtn(sg));
      page.append(box, btn);
      sigEls[sg.id] = { box, img, btn };
    }
  }

  const mySig = () => current?.opts?.mySig || null;
  const isMe = () => !!mySig() && mySig().self === current.d?.id;

  const sigAllowed = sg => sg.id === 'L' || !!mySig();
  function refreshSigs() {
    for (const sg of FORMS[type]?.sigs || []) {
      const e = sigEls[sg.id];
      if (!e) continue;
      const on = !!sig[sg.id];
      e.img.hidden = !on;
      if (on) e.img.src = sig[sg.id]; else e.img.removeAttribute('src');
      e.btn.hidden = !(on || sigAllowed(sg));
      e.btn.textContent = on ? '× ลบ' : '+ เซ็น';
      e.btn.setAttribute('aria-label', on ? 'เอาลายเซ็นออก' : sg.id === 'L' ? 'ให้เจ้าของข้อมูลเซ็น' : 'ใส่ลายเซ็นของฉัน');
    }
  }
  function resetSigs() { sig = {}; refreshSigs(); }
  function rowEmpty(rowId) { return ![...page.querySelectorAll(`.f1050-d[data-row="${rowId}"]`)].some(i => i.value); }
  function placeSig(sg, png, code) {
    sig[sg.id] = png;

    if (rowEmpty(sg.code)) setDigits(sg.code, sg.id === 'R' ? code : current.d?.id);
    refreshSigs();
  }
  async function onSigBtn(sg) {
    if (sig[sg.id]) { delete sig[sg.id]; refreshSigs(); return; }
    if (!sigAllowed(sg)) return;
    let ms = mySig();
    if (sg.id === 'L' && !isMe()) {
      const r = await window.openSignatureEditor({ oneOff: true, title: 'ลายมือชื่อผู้ยื่น (ให้เจ้าของข้อมูลเซ็น)' });
      if (r?.png) placeSig(sg, r.png, null);
      return;
    }
    if (!ms.png && current.opts.needSignature) {
      const r = await current.opts.needSignature();
      if (!r?.png) return;
      current.opts.mySig = ms = { png: r.png, code: r.code, self: ms.self };
    }
    if (ms.png) placeSig(sg, ms.png, ms.code);
  }

  const photoImg = () => photoBox.querySelector('.f1050-photo-img');
  const hasPhoto = () => !!photo.url;

  function showPhoto(url) {
    photoImg().src = url;
    photoImg().hidden = false;
    photoBox.classList.add('has-photo');
  }

  function resetPhoto(markRemoved) {
    if (!photoBox) return;
    const hadServer = photo.existing || photo.removed;
    if (photo.url) URL.revokeObjectURL(photo.url);
    photoImg().hidden = true;
    photoImg().removeAttribute('src');
    photoBox.classList.remove('has-photo');
    photo = { blob: null, url: null, existing: false, removed: !!markRemoved && hadServer };
    if (!markRemoved) discardSource();
    updatePhotoButtons();
  }

  let photoSrc = null;
  const crop = { el: null, view: null, img: null, zoom: null, label: null, mode: 'new', prevSrc: null, vw: 0, vh: 0, z: 1, tx: 0, ty: 0, base: 1, pointers: new Map(), last: null };
  const MAX_ZOOM = 4;

  function buildCropper() {
    const el = document.createElement('div');
    el.className = 'f1050-crop';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'ปรับรูปถ่าย');
    el.innerHTML = `
      <div class="f1050-crop-card">
        <p class="f1050-crop-title">ลากรูปเพื่อเลื่อนตำแหน่ง · เลื่อนแถบ (หรือหยิกนิ้ว) เพื่อปรับขนาด</p>
        <div class="f1050-crop-view"><img class="f1050-crop-img" alt="" draggable="false"></div>
        <label class="f1050-crop-zoom"><span>ขนาด</span><input type="range" min="1" max="${MAX_ZOOM}" step="0.01" value="1" aria-label="ขนาดรูป"><output>100%</output></label>
        <div class="f1050-crop-actions">
          <button type="button" data-crop="cancel">ยกเลิก</button>
          <button type="button" data-crop="ok" class="primary">ใช้รูปนี้</button>
        </div>
      </div>`;
    dlg.append(el);
    Object.assign(crop, { el, view: el.querySelector('.f1050-crop-view'), img: el.querySelector('.f1050-crop-img'),
      zoom: el.querySelector('input[type=range]'), label: el.querySelector('output') });
    el.querySelector('[data-crop=cancel]').addEventListener('click', closeCropper);
    el.querySelector('[data-crop=ok]').addEventListener('click', applyCrop);
    crop.zoom.addEventListener('input', () => setZoom(Number(crop.zoom.value), crop.vw / 2, crop.vh / 2));

    const v = crop.view;
    v.addEventListener('pointerdown', e => { try { v.setPointerCapture(e.pointerId); } catch {   } crop.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); crop.last = null; });
    v.addEventListener('pointermove', e => {
      const p = crop.pointers.get(e.pointerId);
      if (!p) return;
      const prev = [...crop.pointers.values()].map(q => ({ ...q }));
      p.x = e.clientX; p.y = e.clientY;
      const cur = [...crop.pointers.values()];
      if (cur.length >= 2) {
        const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
        const r = v.getBoundingClientRect();
        const mx = (cur[0].x + cur[1].x) / 2 - r.left, my = (cur[0].y + cur[1].y) / 2 - r.top;
        const pmx = (prev[0].x + prev[1].x) / 2 - r.left, pmy = (prev[0].y + prev[1].y) / 2 - r.top;
        crop.tx += mx - pmx; crop.ty += my - pmy;
        const d0 = dist(prev[0], prev[1]);
        if (d0 > 0) setZoom(crop.z * dist(cur[0], cur[1]) / d0, mx, my);
        else paintCrop();
      } else {
        const q = prev[0];
        crop.tx += p.x - q.x; crop.ty += p.y - q.y;
        paintCrop();
      }
    });
    const up = e => { crop.pointers.delete(e.pointerId); };
    v.addEventListener('pointerup', up);
    v.addEventListener('pointercancel', up);
    v.addEventListener('wheel', e => {
      e.preventDefault();
      const r = v.getBoundingClientRect();
      setZoom(crop.z * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
  }

  function paintCrop() {
    const sc = crop.base * crop.z, w = photoSrc.img.naturalWidth * sc, h = photoSrc.img.naturalHeight * sc;
    crop.tx = Math.min(0, Math.max(crop.vw - w, crop.tx));
    crop.ty = Math.min(0, Math.max(crop.vh - h, crop.ty));
    Object.assign(crop.img.style, { width: `${w}px`, height: `${h}px`, transform: `translate(${crop.tx}px, ${crop.ty}px)` });
    crop.zoom.value = String(crop.z);
    crop.label.textContent = `${Math.round(crop.z * 100)}%`;
  }

  function setZoom(z, cx, cy) {
    z = Math.min(MAX_ZOOM, Math.max(1, z));
    const oldSc = crop.base * crop.z, newSc = crop.base * z;
    crop.tx = cx - (cx - crop.tx) / oldSc * newSc;
    crop.ty = cy - (cy - crop.ty) / oldSc * newSc;
    crop.z = z;
    paintCrop();
  }

  function openCropper(mode) {
    if (!crop.el) buildCropper();
    crop.mode = mode;
    crop.pointers.clear();
    crop.img.src = photoSrc.url;
    crop.el.hidden = false;
    const r = crop.view.getBoundingClientRect();
    crop.vw = r.width; crop.vh = r.height;
    crop.base = Math.max(crop.vw / photoSrc.img.naturalWidth, crop.vh / photoSrc.img.naturalHeight);

    crop.z = photoSrc.z;
    crop.tx = photoSrc.tx == null ? (crop.vw - photoSrc.img.naturalWidth * crop.base * crop.z) / 2 : photoSrc.tx * crop.vw;
    crop.ty = photoSrc.ty == null ? (crop.vh - photoSrc.img.naturalHeight * crop.base * crop.z) / 2 : photoSrc.ty * crop.vh;
    paintCrop();
    crop.el.querySelector('[data-crop=ok]').focus();
  }

  function closeCropper() {
    crop.el.hidden = true;
    crop.img.removeAttribute('src');
    if (crop.mode === 'new') {
      URL.revokeObjectURL(photoSrc.url);
      photoSrc = crop.prevSrc;
      crop.prevSrc = null;
      updatePhotoButtons();
    }
  }

  function discardSource() {
    if (photoSrc) URL.revokeObjectURL(photoSrc.url);
    photoSrc = null;
    updatePhotoButtons();
  }

  async function renderCrop() {
    const img = photoSrc.img, sc = crop.base * crop.z;
    const cv = document.createElement('canvas');
    cv.width = PHOTO_W; cv.height = PHOTO_H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, PHOTO_W, PHOTO_H);
    ctx.drawImage(img, -crop.tx / sc, -crop.ty / sc, crop.vw / sc, crop.vh / sc, 0, 0, PHOTO_W, PHOTO_H);
    let blob = null;
    for (const q of [0.82, 0.72, 0.62, 0.5, 0.4]) {
      blob = await new Promise(res => cv.toBlob(res, 'image/jpeg', q));
      if (blob && blob.size <= PHOTO_MAX_BYTES) break;
    }
    if (!blob) throw new Error('ย่อรูปไม่สำเร็จ');
    return blob;
  }

  async function applyCrop() {
    const okBtn = crop.el.querySelector('[data-crop=ok]');
    okBtn.disabled = true;
    try {
      const blob = await renderCrop();
      if (crop.mode === 'new' && crop.prevSrc) { URL.revokeObjectURL(crop.prevSrc.url); crop.prevSrc = null; }
      photoSrc.z = crop.z;
      photoSrc.tx = crop.tx / crop.vw;
      photoSrc.ty = crop.ty / crop.vh;
      if (photo.url) URL.revokeObjectURL(photo.url);
      photo = { blob, url: URL.createObjectURL(blob), existing: photo.existing, removed: false };
      showPhoto(photo.url);
      updatePhotoButtons();
      crop.el.hidden = true;
      crop.img.removeAttribute('src');
      setStatus(`ใส่รูปแล้ว (ย่อเหลือ ${Math.max(1, Math.round(blob.size / 1024))} KB)`, 'ok');
    } catch (e) { setStatus(e.message || 'ใส่รูปไม่สำเร็จ', 'err'); }
    finally { okBtn.disabled = false; }
  }

  async function onPickPhoto() {
    const f = fileInput.files[0];
    fileInput.value = '';
    if (!f) return;
    if (!/^image\//.test(f.type)) { setStatus('ไฟล์ที่เลือกไม่ใช่รูปภาพ', 'err'); return; }
    setStatus('กำลังเปิดรูป…', 'busy');
    const url = URL.createObjectURL(f);
    let img;
    try { img = await loadImg(url); } catch { URL.revokeObjectURL(url); setStatus('เปิดรูปนี้ไม่ได้ ลองเลือกรูปอื่น (JPG หรือ PNG)', 'err'); return; }
    crop.prevSrc = photoSrc;
    photoSrc = { url, img, z: 1, tx: null, ty: null };
    setStatus('', '');
    openCropper('new');
  }

  function updatePhotoButtons() {
    const del = dlg?.querySelector('[data-photo-del]');
    if (del) del.hidden = !hasPhoto();
    const adj = dlg?.querySelector('[data-photo-adjust]');
    if (adj) adj.hidden = !photoSrc || !hasPhoto();
  }

  const photoExtra = () => ({ photoBlob: photo.blob, photoRemoved: photo.removed && !photo.blob, renderPng });

  const rowInputs = t => [...page.querySelectorAll(`.f1050-d[data-row="${t.dataset.row}"]`)];
  const textField = id => page.querySelector(`.f1050-t[data-id="${id}"]`);

  function fit(i) {
    if (COARSE) return;
    let s = TEXT_PT;
    i.style.fontSize = sizeCss(s);
    while (i.scrollWidth > i.clientWidth && s > 6) { s -= 0.5; i.style.fontSize = sizeCss(s); }
  }
  const fitAll = () => page.querySelectorAll('.f1050-t').forEach(i => { if (i.value) fit(i); });

  function clearAll() {
    if (!page) return;
    page.querySelectorAll('.f1050-t').forEach(i => { i.value = ''; i.style.fontSize = ''; });
    page.querySelectorAll('.f1050-d').forEach(i => { i.value = ''; });
    page.querySelectorAll('.f1050-c').forEach(b => b.setAttribute('aria-pressed', 'false'));
    resetPhoto(false);
    resetSigs();
  }

  const thaiToday = () => { const d = new Date(); return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear() + 543}`; };

  function setDigits(rowId, str) {
    page.querySelectorAll(`.f1050-d[data-row="${rowId}"]`).forEach((i, k) => { i.value = /\d/.test(str?.[k] || '') ? str[k] : ''; });
  }

  const id8 = x => String(x || '').replace(/\D/g, '').slice(0, 8);
  const todayParts = () => { const n = new Date(); return { d: String(n.getDate()), m: String(n.getMonth() + 1), y: String(n.getFullYear() + 543) }; };

  const PREFILL = {
    '1050': d => ({ text: { name: d.name, khet: d.khet, tambon: d.tambon, moo: d.moo, date: d.date || thaiToday() }, digits: { idtop: id8(d.id) } }),
    '1020': d => {
      const t = todayParts(), me = d.me || {};
      return {
        text: {
          p1_name: d.name, p1_old_pos: d.po, p1_old_region: REGION, p1_old_rwp: d.rwp, p1_old_phak: d.phak, p1_old_khet: d.khet, p1_old_tambon: d.tambon, p1_old_moo: d.moo,
          rq_name: me.name, rq_pos: me.po, rq_region: me.name ? REGION : '', rq_rwp: me.rwp, rq_phak: me.phak, rq_khet: me.khet, rq_d: t.d, rq_m: t.m, rq_y: t.y,
        },
        digits: { p1_id: id8(d.id), ...(me.id ? { rq_id: id8(me.id) } : {}) },
      };
    },
    '2020': d => {
      const t = todayParts();
      return { text: { s1_d: t.d, s1_m: t.m, s1_y: t.y, s1_name: d.name, s1_fa: d.fa, s1_region: REGION, s1_rwp: d.rwp, s1_phak: d.phak, s1_khet: d.khet, s1_pname: d.name }, digits: { s1_id: id8(d.id) } };
    },
  };
  const HINTS = {
    '1050': 'ช่องส่วนบนสุดกรอกให้แล้ว คลิกช่องจุดไข่ปลาเพื่อพิมพ์หรือแก้ไข คลิกวงกลมเพื่อติ๊ก ปุ่ม "+ เซ็น" ข้างช่องลงชื่อใส่ลายเซ็นที่เก็บไว้ ข้อมูลในหน้าต่างนี้ไม่ถูกเก็บไว้ ปิดแล้วหาย',
    '1020': 'ลำดับที่ 1 และ "รายละเอียดผู้ขอ" กรอกให้แล้ว (ระบบการใหม่ หน้าที่เสนอใหม่ ลำดับที่ 2-4 กรอกเองได้) ทุกช่องแก้ไขได้ ข้อมูลในหน้าต่างนี้ไม่ถูกเก็บไว้ ปิดแล้วหาย',
    '2020': 'ใบแรกกรอกให้แล้ว (ใบที่ 2-3 กรอกเองได้ ติ๊กช่องที่ต้องการด้วย) ทุกช่องแก้ไขได้ ข้อมูลในหน้าต่างนี้ไม่ถูกเก็บไว้ ปิดแล้วหาย',
  };
  function fillFromMember(d) { apply(PREFILL[type](d || {})); }

  function collect() {
    const text = {}, digits = {}, ticks = [];
    page.querySelectorAll('.f1050-t').forEach(i => { const v = i.value.trim(); if (v) text[i.dataset.id] = v; });
    for (const b of spec.boxes) {
      const s = [...page.querySelectorAll(`.f1050-d[data-row="${b.id}"]`)].map(i => i.value || ' ').join('');
      if (s.trim()) digits[b.id] = s;
    }
    page.querySelectorAll('.f1050-c[aria-pressed="true"]').forEach(b => ticks.push(b.dataset.id));
    const out = { text, digits, ticks };
    if (Object.keys(sig).length) out.sig = { ...sig };
    return out;
  }

  function apply(v) {
    clearAll();
    for (const [id, val] of Object.entries(v?.text || {})) { const i = textField(id); if (i && val) i.value = String(val); }
    for (const [row, s] of Object.entries(v?.digits || {})) setDigits(row, String(s));
    for (const id of v?.ticks || []) page.querySelector(`.f1050-c[data-id="${id}"]`)?.setAttribute('aria-pressed', 'true');
    if (v?.sig) {
      const okPng = u => typeof u === 'string' && u.startsWith('data:image/png;base64,');
      if (okPng(v.sig.png)) for (const id of v.sig.slots || []) { if (sigEls[id]) sig[id] = v.sig.png; }
      for (const id of Object.keys(sigEls)) if (okPng(v.sig[id])) sig[id] = v.sig[id];
    }
    refreshSigs();
  }

  function setStatus(text, kind) {
    const s = dlg.querySelector('#f1050Status');
    s.hidden = !text;
    s.textContent = text || '';
    s.className = `form-status ${kind || ''}`;
  }

  function renderActions() {
    const box = dlg.querySelector('#f1050Actions');
    box.replaceChildren();
    const add = (label, kind, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (kind) b.className = kind;
      b.addEventListener('click', onClick);
      box.append(b);
      return b;
    };
    for (const a of current.opts.actions || []) {
      add(a.label, a.kind, async () => {
        if (busy) return;
        if (a.confirm && !window.confirm(a.confirm)) return;
        busy = true;
        box.querySelectorAll('button').forEach(b => { b.disabled = true; });
        setStatus('กำลังดำเนินการ…', 'busy');
        try {
          const msg = await a.run(collect(), photoExtra());
          setStatus(msg || 'เรียบร้อย', 'ok');
          if (a.close) setTimeout(() => { if (dlg.open) dlg.close(); }, 1100);
          else box.querySelectorAll('button').forEach(b => { b.disabled = false; });
        } catch (e) {
          setStatus(e.message || 'ไม่สำเร็จ ลองใหม่อีกครั้ง', 'err');
          box.querySelectorAll('button').forEach(b => { b.disabled = false; });
        } finally { busy = false; }
      });
    }
    if (current.opts.refill && current.d) add('กรอกใหม่จากข้อมูล', '', () => { fillFromMember(current.d); requestAnimationFrame(fitAll); });
    if (FORMS[type].photo && current.opts.photoEditable !== false) {
      add('📷 เพิ่ม/เปลี่ยนรูป', '', () => fileInput.click());
      const adj = add('ปรับตำแหน่ง/ขนาดรูป', '', () => openCropper('adjust'));
      adj.dataset.photoAdjust = '1';
      adj.hidden = !photoSrc || !hasPhoto();
      const del = add('ลบรูป', '', () => { resetPhoto(true); discardSource(); setStatus('เอารูปออกแล้ว', 'ok'); });
      del.dataset.photoDel = '1';
      del.hidden = !hasPhoto();
    }
    add('ล้างทั้งหมด', '', () => { const had = photo.existing || photo.removed; clearAll(); if (had) photo.removed = true; });
    add('บันทึกเป็นรูป', '', savePng);
    add('ปิด', '', () => dlg.close());
  }

  async function savePng() {
    const blob = await renderPng();
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${current?.opts.fileName || type}.png`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  const baseImgs = {};
  let fontsReady = false;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const loadImg = url => new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('โหลดรูปไม่สำเร็จ'));
    i.src = url;
  });
  async function baseImage(t) {
    if (!baseImgs[t]) baseImgs[t] = await loadImg(FORMS[t].image);
    return baseImgs[t];
  }
  async function ensureFonts() {
    if (fontsReady) return;

    await Promise.race([document.fonts.load(`${TEXT_PT}px Prompt`, 'ก').catch(() => {}), sleep(2000)]);
    fontsReady = true;
  }

  async function renderValuesPng(t, values, photoUrl) {
    const sp = SPECS[t];
    const [img] = await Promise.all([baseImage(t), ensureFonts()]);
    const W = img.naturalWidth, H = img.naturalHeight, kpt = W / sp.w;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, W, H);
    ctx.fillStyle = INK;
    ctx.strokeStyle = INK;
    ctx.textBaseline = 'alphabetic';

    for (const f of sp.fields) {
      const v = values?.text?.[f.id];
      if (!v) continue;
      let pt = TEXT_PT;
      ctx.font = `${pt * kpt}px Prompt, sans-serif`;
      while (pt > 6 && ctx.measureText(v).width > (f.w - 2) * kpt) { pt -= 0.5; ctx.font = `${pt * kpt}px Prompt, sans-serif`; }
      ctx.textAlign = 'left';
      ctx.fillText(v, (f.x + 1) * kpt, (f.y + f.h * 0.69) * kpt);
    }
    ctx.textAlign = 'center';
    ctx.font = `500 ${DIGIT_PT * kpt}px Prompt, sans-serif`;
    for (const b of sp.boxes) {
      const s = String(values?.digits?.[b.id] || '');
      b.xs.forEach((x, k) => { if (/\d/.test(s[k] || '')) ctx.fillText(s[k], (x + b.w / 2) * kpt, (b.y + b.h * 0.8) * kpt); });
    }
    const ph = FORMS[t].photo;
    if (photoUrl && ph) {
      try { ctx.drawImage(await loadImg(photoUrl), ph.x * kpt, ph.y * kpt, ph.w * kpt, ph.h * kpt); } catch {   }
    }
    if (values?.sig && FORMS[t].sigs) {
      for (const sg of FORMS[t].sigs) {
        const u = values.sig[sg.id] || (values.sig.slots?.includes(sg.id) ? values.sig.png : null);
        if (!u) continue;
        try {
          const si = await loadImg(u);
          const k = Math.min(sg.w / si.naturalWidth, sg.h / si.naturalHeight), w = si.naturalWidth * k, h = si.naturalHeight * k;
          ctx.drawImage(si, (sg.x + (sg.w - w) / 2) * kpt, (sg.y + sg.h - h) * kpt, w * kpt, h * kpt);
        } catch {   }
      }
    }
    ctx.lineWidth = 1.7 * kpt;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const ticks = new Set(values?.ticks || []);
    for (const c of sp.circles) {
      if (!ticks.has(c.id)) continue;
      const w = c.w ?? c.s, h = c.h ?? c.s;
      ctx.beginPath();
      ctx.moveTo((c.x + w * 0.2) * kpt, (c.y + h * 0.55) * kpt);
      ctx.lineTo((c.x + w * 0.43) * kpt, (c.y + h * 0.78) * kpt);
      ctx.lineTo((c.x + w * 0.82) * kpt, (c.y + h * 0.2) * kpt);
      ctx.stroke();
    }
    return new Promise(res => cv.toBlob(res, 'image/png'));
  }
  window.renderFormPng = renderValuesPng;
  window.renderForm1050Png = (values, photoUrl) => renderValuesPng('1050', values, photoUrl);
  const renderPng = () => renderValuesPng(type, collect(), photo.url);

  const STEP_LABELS = ['ส่งแบบฟอร์ม', 'ตรวจสอบ/อนุมัติ', 'ส่งอีเมลถึงสมาคม'];
  window.form1050State = f => {
    if (f.status === 'rejected') return { label: 'ไม่อนุมัติ', kind: 'danger', step: 2, rejected: true };
    if (f.status === 'approved') return f.emailed_at ? { label: 'ส่งอีเมลแล้ว', kind: 'ok', step: 4 } : { label: 'อนุมัติแล้ว · รอส่งอีเมล', kind: 'info', step: 3 };
    return { label: 'รอตรวจสอบ', kind: 'warn', step: 2 };
  };
  window.form1050Chip = f => {
    const st = window.form1050State(f), c = document.createElement('span');
    c.className = `f1050-chip ${st.kind}`;
    c.textContent = st.label;
    return c;
  };
  window.form1050Steps = f => {
    const st = window.form1050State(f), ol = document.createElement('ol');
    ol.className = 'f1050-steps';
    ol.setAttribute('aria-label', `สถานะ: ${st.label}`);
    STEP_LABELS.forEach((t, i) => {
      const n = i + 1, li = document.createElement('li');
      li.textContent = n === 2 && st.rejected ? 'ไม่อนุมัติ' : t;
      li.className = st.rejected ? (n === 1 ? 'done' : n === 2 ? 'bad' : 'skip') : n < st.step ? 'done' : n === st.step ? 'cur' : '';
      ol.append(li);
    });
    return ol;
  };

  function openForm(t, d, opts = {}) {
    if (!FORMS[t]) throw new Error(`ไม่รู้จักแบบฟอร์ม ${t}`);
    if (!dlg) build();
    if (t !== type) mountForm(t);
    current = { d, opts };
    dlg.querySelector('#f1050Title').textContent = opts.title || FORMS[t].th;
    const meta = dlg.querySelector('#f1050Meta');
    meta.hidden = !opts.meta;
    meta.textContent = opts.meta || '';
    dlg.querySelector('#f1050Hint').textContent = opts.hint || HINTS[t];
    setStatus('', '');
    busy = false;
    if (opts.values) apply(opts.values);
    else {
      fillFromMember(d);

      const ms = mySig();
      if (ms?.png && FORMS[t].sigs) placeSig(FORMS[t].sigs.find(g => g.id === (ms.self === d?.id ? 'L' : 'R')), ms.png, ms.code);
    }
    refreshSigs();
    if (opts.photoUrl && photoBox) { photo = { blob: null, url: opts.photoUrl, existing: true, removed: false }; showPhoto(opts.photoUrl); }
    updatePhotoButtons();
    renderActions();
    if (!dlg.open) dlg.showModal();
    requestAnimationFrame(fitAll);
  }
  window.openForm = openForm;
  window.openForm1050 = (d, opts) => openForm('1050', d, opts);
})();

(function () {
  "use strict";
  const URL_ = "https://cqdzfsucpivsgznfpjxl.supabase.co";
  const PUBLISHABLE_KEY = "sb_publishable_XkUBjE3M7HUiuDv7YwsbKA_mSu0ToEc";
  const SESSION_KEY = "tokan_session_v1";
  const OFFLINE = "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง";

const LEVELS = ['rwp', 'phak', 'khet', 'tambon', 'moo'];
const LEVEL_TH = { rwp: 'รวมภาค', phak: 'ภาค', khet: 'เขต', tambon: 'ตำบล', moo: 'หมู่' };
const NO_RENAME = new Set(['rwp', 'phak']);

const $ = id => document.getElementById(id);
const OPEN_KEY = 'areas_open_v1';

let areas = [];
let aliases = [];
let stats = new Map();
let mismatches = [];
let open = new Set();
let query = '';
let sheetId = null;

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
const api = path => call(path);
const rpc = (name, args = {}) => call(`rpc/${name}`, { method: "POST", body: args });

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
const SVG_NS = 'http://www.w3.org/2000/svg';
function icon(kind) {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('viewBox', '0 0 16 16');
  s.setAttribute('class', `ico ico-${kind}`);
  s.setAttribute('aria-hidden', 'true');
  const svgPath = document.createElementNS(SVG_NS, 'path');
  svgPath.setAttribute('d', kind === 'chev' ? 'M6 3.5 10.5 8 6 12.5' : 'M4 4l8 8M12 4l-8 8');
  s.append(svgPath);
  return s;
}
const fmt = n => Number(n).toLocaleString('th');

function showMsg(text, bad) {
  const m = $('msg');
  m.textContent = text;
  m.hidden = !text;
  m.classList.toggle('err-note', !!bad);
}

async function loadAll() {
  const [a, al, st, mm] = await Promise.all([
    api('areas?select=*&order=sort_order,id&limit=5000'),
    api('area_aliases?select=*&order=alias&limit=5000'),
    rpc('area_stats'),
    rpc('area_mismatches'),
  ]);
  areas = a; aliases = al; mismatches = mm;
  stats = new Map(st.map(r => [r.area_id, Number(r.members)]));
}

const childrenOf = id => areas.filter(a => a.parent_id === id);
const byId = id => areas.find(a => a.id === id);
const aliasesOf = id => aliases.filter(x => x.area_id === id);
const nextLevel = a => LEVELS[LEVELS.indexOf(a.level) + 1];
function pathOf(a) {
  const parts = [];
  for (let x = a; x; x = x.parent_id == null ? null : byId(x.parent_id)) parts.unshift(x.name);
  return parts;
}

function shownSet() {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const hit = areas.filter(a => a.name.toLowerCase().includes(q) || aliasesOf(a.id).some(x => x.alias.toLowerCase().includes(q)));
  const out = new Set();
  const down = a => { out.add(a.id); childrenOf(a.id).forEach(down); };
  hit.forEach(a => {
    down(a);
    for (let x = a; x && x.parent_id != null; x = byId(x.parent_id)) out.add(x.parent_id);
  });
  return out;
}

function renderSummary() {
  const countAtLevel = levelName => areas.filter(a => a.level === levelName).length;
  const total = areas.filter(a => a.level === 'rwp').reduce((t, a) => t + (stats.get(a.id) ?? 0), 0);
  $('summary').textContent = `${countAtLevel('phak')} ภาค · ${countAtLevel('khet')} เขต · ${countAtLevel('tambon')} ตำบล · ${countAtLevel('moo')} หมู่ · สมาชิก ${fmt(total)} คน`;
}

function renderTree() {
  renderSummary();
  const shown = shownSet();
  const root = $('tree');
  root.replaceChildren();
  const treeList = el('ul', 'tree-ul');
  areas.filter(a => a.parent_id == null && (!shown || shown.has(a.id))).forEach(a => treeList.append(renderNode(a, shown)));
  root.append(treeList);
  $('noHit').hidden = !shown || shown.size > 0;
  const allOpen = areas.filter(a => childrenOf(a.id).length).every(a => open.has(a.id));
  $('toggleAll').textContent = allOpen ? 'ยุบทั้งหมด' : 'ขยายทั้งหมด';
  $('toggleAll').hidden = !!shown;
}

function renderNode(a, shown) {
  const kids = childrenOf(a.id).filter(k => !shown || shown.has(k.id));
  const expandable = childrenOf(a.id).length > 0;
  const isOpen = shown ? true : open.has(a.id);
  const li = el('li', `node lv-${a.level}`);
  const row = el('div', 'row');

  const main = el('button', 'main');
  main.type = 'button';
  if (expandable) {
    main.setAttribute('aria-expanded', String(isOpen));
    main.addEventListener('click', () => {
      if (shown) return;
      isOpen ? open.delete(a.id) : open.add(a.id);
      try { localStorage.setItem(OPEN_KEY, JSON.stringify([...open])); } catch {  }
      renderTree();
    });
  } else {
    main.addEventListener('click', () => openSheet(a.id));
  }
  main.append(expandable ? icon('chev') : el('span', 'ico-gap'), el('span', 'name', a.name), el('span', 'count', `${fmt(stats.get(a.id) ?? 0)} คน`));
  const edit = el('button', 'edit', 'แก้ไข');
  edit.type = 'button';
  edit.setAttribute('aria-label', `แก้ไข ${LEVEL_TH[a.level]}${a.name}`);
  edit.addEventListener('click', () => openSheet(a.id));
  row.append(main, edit);
  li.append(row);

  const aliasItems = aliasesOf(a.id);
  if (aliasItems.length) li.append(el('p', 'aliases', `ชื่อสำรอง: ${aliasItems.map(x => x.alias).join(', ')}`));
  if (kids.length && isOpen) {
    const treeList = el('ul', 'tree-ul');
    kids.forEach(k => treeList.append(renderNode(k, shown)));
    li.append(treeList);
  }
  return li;
}

function setStatus(text, kind) {
  const s = $('sheetStatus');
  s.textContent = text || '';
  s.className = `status ${kind || ''}`;
  s.hidden = !text;
}

function openSheet(id) {
  sheetId = id;
  $('sheetBody').replaceChildren();
  renderSheet();
  setStatus('');
  if (!$('sheet').open) $('sheet').showModal();
}

const pending = new Set();
let queue = Promise.resolve(), failure = '';
function act(name, args, okText, saved) {
  const key = name + JSON.stringify(args);
  if (pending.has(key)) return;
  if (!pending.size) failure = '';
  pending.add(key);
  setStatus('กำลังบันทึก…', 'busy');
  queue = queue.then(async () => {
    try {
      await rpc(name, args);
      await loadAll();
      renderAll();
      if (sheetId != null && !byId(sheetId)) $('sheet').close();
      else renderSheet(saved);
    } catch (e) {
      failure = e.code === '42501' ? 'ไม่มีสิทธิ์จัดการพื้นที่' : e.message;
    }
    pending.delete(key);
    if (pending.size) setStatus('กำลังบันทึก…', 'busy');
    else setStatus(failure || okText, failure ? 'err' : 'ok');
  });
}

function section(title, ...kids) {
  const s = el('section', 'sec');
  s.append(el('h3', '', title), ...kids);
  return s;
}

function textForm(label, placeholder, value, btnLabel, onSubmit) {
  const formEl = el('form', 'inline-form');
  const labelEl = el('label');
  labelEl.append(el('span', 'sr', label));
  const inputEl = el('input');
  inputEl.type = 'text'; inputEl.maxLength = 100; inputEl.required = true; inputEl.autocomplete = 'off'; inputEl.placeholder = placeholder; inputEl.defaultValue = value; inputEl.name = label;
  labelEl.append(inputEl);
  const actionBtn = el('button', 'btn-solid', btnLabel);
  actionBtn.type = 'submit';
  formEl.append(labelEl, actionBtn);
  formEl.addEventListener('submit', e => {
    e.preventDefault();
    const typed = inputEl.value.trim();
    onSubmit(typed, { name: label, value: typed });
  });
  return formEl;
}

const sheetInputs = () => [...$('sheetBody').querySelectorAll('input')];
function typedState(saved) {
  return sheetInputs().map(i => {
    const justSaved = !!saved && i.name === saved.name && i.value.trim() === saved.value;
    const keep = i.value !== i.defaultValue && !justSaved;
    return { name: i.name, value: i.value, keep, focus: i === document.activeElement && !justSaved };
  });
}
function restoreTyped(state) {
  sheetInputs().forEach(i => {
    const was = state.find(x => x.name === i.name);
    if (!was) return;
    if (was.keep) i.value = was.value;
    if (was.focus) i.focus();
  });
}

function renderSheet(saved) {
  const typed = typedState(saved);
  const body = $('sheetBody');
  body.replaceChildren();
  const a = byId(sheetId);
  if (!a) return;
  const memberCount = stats.get(a.id) ?? 0, kids = childrenOf(a.id), childLevel = nextLevel(a);
  $('sheetPath').textContent = pathOf(a).slice(0, -1).join(' › ');
  $('sheetTitle').textContent = a.name;
  $('sheetMeta').textContent = `${LEVEL_TH[a.level]} · สมาชิก ${fmt(memberCount)} คน${kids.length ? ` · ${kids.length} ${LEVEL_TH[childLevel]}` : ''}`;

  if (NO_RENAME.has(a.level)) {
    body.append(section('ชื่อ', el('p', 'dim', `ยังเปลี่ยนชื่อ${LEVEL_TH[a.level]}ไม่ได้ เพราะโปรเจกต์อื่นยังใช้ชื่อนี้อยู่`)));
  } else {
    const formEl = textForm('ชื่อ', 'ชื่อพื้นที่', a.name, 'บันทึกชื่อ', (name, saved) => {
      if (name === a.name) return setStatus('ชื่อเหมือนเดิม', 'err');
      act('area_rename', { p_id: a.id, p_name: name }, 'เปลี่ยนชื่อแล้ว', saved);
    });
    body.append(section('ชื่อ', formEl, el('p', 'dim', memberCount ? `จะแก้ชื่อในข้อมูลสมาชิก ${fmt(memberCount)} คนให้ด้วย และเก็บชื่อเดิมเป็นชื่อสำรอง` : 'ยังไม่มีสมาชิกในพื้นที่นี้')));
  }

  if (childLevel) {
    body.append(section(`เพิ่ม${LEVEL_TH[childLevel]}ใน ${a.name}`,
      textForm(`ชื่อ${LEVEL_TH[childLevel]}ใหม่`, `ชื่อ${LEVEL_TH[childLevel]}ใหม่`, '', 'เพิ่ม', (name, saved) => {
        open.add(a.id);
        act('area_add', { p_parent: a.id, p_name: name }, `เพิ่ม${LEVEL_TH[childLevel]} "${name}" แล้ว`, saved);
      })));
  }

  const aliasItems = aliasesOf(a.id);
  const chips = el('div', 'chips');
  aliasItems.forEach(x => {
    const aliasChip = el('span', 'alias', x.alias);
    const removeButton = el('button', 'alias-x');
    removeButton.type = 'button';
    removeButton.setAttribute('aria-label', `ลบชื่อสำรอง ${x.alias}`);
    removeButton.append(icon('x'));
    removeButton.addEventListener('click', () => act('area_alias_delete', { p_alias_id: x.id }, 'ลบชื่อสำรองแล้ว'));
    aliasChip.append(removeButton);
    chips.append(aliasChip);
  });
  body.append(section('ชื่อสำรอง',
    el('p', 'dim', 'ชื่อที่โปรเจกต์หรือไฟล์อื่นสะกดต่างออกไป ระบบจะรู้ว่าเป็นพื้นที่เดียวกัน'),
    aliasItems.length ? chips : el('p', 'dim', 'ยังไม่มี'),
    textForm('ชื่อสำรองใหม่', 'เพิ่มชื่อสำรอง', '', 'เพิ่ม', (alias, saved) => act('area_alias_add', { p_id: a.id, p_alias: alias }, 'เพิ่มชื่อสำรองแล้ว', saved))));

  const sibs = areas.filter(x => (x.parent_id ?? 0) === (a.parent_id ?? 0));
  if (sibs.length > 1) {
    const i = sibs.findIndex(x => x.id === a.id);
    const go = d => {
      const ids = sibs.map(x => x.id);
      [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
      act('area_reorder', { p_ids: ids }, 'จัดลำดับแล้ว');
    };
    const moveUpButton = el('button', 'btn-outline', 'เลื่อนขึ้น'), down = el('button', 'btn-outline', 'เลื่อนลง');
    moveUpButton.type = down.type = 'button';
    moveUpButton.disabled = i === 0; down.disabled = i === sibs.length - 1;
    moveUpButton.addEventListener('click', () => go(-1)); down.addEventListener('click', () => go(1));
    const r = el('div', 'btn-row');
    r.append(moveUpButton, down);
    body.append(section('ลำดับ', el('p', 'dim', `ลำดับที่ ${i + 1} จาก ${sibs.length} ในกลุ่มเดียวกัน`), r));
  }

  const deleteButton = el('button', 'btn-danger', `ลบ${LEVEL_TH[a.level]}นี้`);
  deleteButton.type = 'button';
  const blockReason = kids.length ? `ลบไม่ได้ ยังมี${LEVEL_TH[childLevel]}อยู่ข้างใน ${kids.length} แห่ง ต้องลบข้างในก่อน`
    : memberCount ? `ลบไม่ได้ ยังมีสมาชิก ${fmt(memberCount)} คนอยู่ในพื้นที่นี้` : '';
  deleteButton.disabled = !!blockReason;
  deleteButton.addEventListener('click', () => {
    if (!confirm(`ลบ${LEVEL_TH[a.level]} "${a.name}" ?`)) return;
    act('area_delete', { p_id: a.id }, 'ลบแล้ว');
  });
  body.append(section('ลบ', deleteButton, blockReason ? el('p', 'dim', blockReason) : el('p', 'dim', 'ลบแล้วย้อนกลับไม่ได้')));
  restoreTyped(typed);
}

function renderMismatch() {
  const list = $('mmList');
  list.replaceChildren();
  const badge = $('mmCount');
  badge.hidden = !mismatches.length;
  badge.textContent = mismatches.length;
  if (!mismatches.length) return list.append(el('p', 'ok-note', 'ชื่อพื้นที่ทุกแห่งในข้อมูลสมาชิก ตรงกับโครงสร้างแล้ว'));
  mismatches.forEach(m => {
    const names = [m.rwp_name, m.phak_name, m.khet_name, m.tambon_name, m.moo_name];
    const badIndex = LEVELS.indexOf(m.bad_level);
    const card = el('div', 'mm');
    card.append(el('p', 'mm-title', `${LEVEL_TH[m.bad_level]} "${names[badIndex] ?? 'ไม่ระบุ'}" ยังไม่มีในโครงสร้าง`));
    card.append(el('p', 'dim', `${names.filter(n => n != null).join(' › ')} · สมาชิก ${fmt(m.members)} คน`));
    const parent = badIndex > 0 && areas.find(a => a.level === LEVELS[badIndex - 1] && pathOf(a).join('\u0001') === names.slice(0, badIndex).join('\u0001'));
    if (parent && names[badIndex]) {
      const actionBtn = el('button', 'btn-solid', `เพิ่ม${LEVEL_TH[m.bad_level]}นี้เข้าโครงสร้าง`);
      actionBtn.type = 'button';
      const note = el('p', 'err-note');
      note.setAttribute('role', 'alert');
      note.hidden = true;
      actionBtn.addEventListener('click', async () => {
        actionBtn.disabled = true;
        note.hidden = true;
        try { await rpc('area_add', { p_parent: parent.id, p_name: names[badIndex] }); await loadAll(); renderAll(); }
        catch (e) { actionBtn.disabled = false; note.textContent = e.code === '42501' ? 'ไม่มีสิทธิ์จัดการพื้นที่' : e.message; note.hidden = false; }
      });
      card.append(actionBtn, note);
    } else card.append(el('p', 'dim', badIndex > 1 ? `ต้องเพิ่ม${LEVEL_TH[LEVELS[badIndex - 1]]}ที่อยู่ข้างบนก่อน` : 'เพิ่มชื่อนี้จากหน้านี้ไม่ได้ ตรวจการสะกดชื่อในข้อมูลสมาชิก'));
    list.append(card);
  });
}

const ACTION_TH = { add: 'เพิ่ม', rename: 'เปลี่ยนชื่อ', delete: 'ลบ', alias_add: 'เพิ่มชื่อสำรอง', alias_delete: 'ลบชื่อสำรอง', reorder: 'เรียงลำดับ', access_block: 'ปลดสิทธิ์', access_unblock: 'คืนสิทธิ์' };
async function renderLog() {
  const list = $('logList');
  list.replaceChildren(el('p', 'dim', 'กำลังโหลด…'));
  try {
    const rows = await rpc('area_changes_list', { p_limit: 100 });
    list.replaceChildren();
    if (!rows.length) return list.append(el('p', 'dim', 'ยังไม่มีการแก้ไข'));
    rows.forEach(r => {
      const d = r.detail || {};
      const extra = r.action === 'rename' && d.from != null ? ` (ชื่อเดิม "${d.from}"${d.members == null ? '' : ` · สมาชิก ${d.members} คน`})` : d.alias ? ` "${d.alias}"` : '';
      const li = el('div', 'log');
      li.append(el('p', 'log-title', `${ACTION_TH[r.action] || r.action}${r.level ? LEVEL_TH[r.level] : ''}${extra}`),
        el('p', '', r.path || ''),
        el('p', 'dim', `${new Date(r.at).toLocaleString('th-TH')} · ${r.by_name || '-'}`));
      list.append(li);
    });
  } catch (e) { list.replaceChildren(el('p', 'err-note', e.message)); }
}

function renderAll() { renderTree(); renderMismatch(); }

function initUi() {
  document.querySelector("#paneTree .help").open = matchMedia("(min-width: 1100px)").matches;
  $('search').addEventListener('input', e => { query = e.target.value; renderTree(); });
  $('toggleAll').addEventListener('click', () => {
    const parents = areas.filter(a => childrenOf(a.id).length);
    const allOpen = parents.every(a => open.has(a.id));
    open = new Set(allOpen ? [] : parents.map(a => a.id));
    try { localStorage.setItem(OPEN_KEY, JSON.stringify([...open])); } catch {  }
    renderTree();
  });
  $('sheetClose').addEventListener('click', () => $('sheet').close());
  let pressedBackdrop = false;
  const sheetEdited = () => [...$('sheet').querySelectorAll('input')].some(i => i.value !== i.defaultValue);
  $('sheet').addEventListener('pointerdown', e => { pressedBackdrop = e.target === $('sheet'); });
  $('sheet').addEventListener('click', e => { if (pressedBackdrop && e.target === $('sheet') && !sheetEdited()) $('sheet').close(); });
  $('sheet').addEventListener('close', () => { sheetId = null; });
}

function initTabs() {
  document.querySelectorAll('[data-tab]').forEach(t => t.addEventListener('click', () => {
    document.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', String(x === t)));
    $('paneTree').hidden = t.dataset.tab !== 'tree';
    $('paneMismatch').hidden = t.dataset.tab !== 'mismatch';
    $('paneLog').hidden = t.dataset.tab !== 'log';
    if (t.dataset.tab === 'log') renderLog();
  }));
}

function failed(text) {
  showMsg(text, true);
  $('retry').hidden = false;
}

async function start() {
  $('retry').hidden = true;
  $('signin-hint').hidden = true;
  showMsg('กำลังโหลด…');
  let s = load();
  const until = s && s.profile && s.profile.session_until;
  if (!s || (until && Date.now() >= Date.parse(until))) { $('signin-hint').hidden = false; return showMsg('ยังไม่ได้เข้าสู่ระบบ'); }
  if (!fresh(s)) {
    try { s = await refresh(s); } catch (e) { return failed(e.message); }
    if (!s) { clear(); $('signin-hint').hidden = false; return showMsg('หมดเวลาเข้าสู่ระบบ'); }
  }
  $('who').textContent = (s.profile && s.profile.name) || '';
  AdminNav.resolve(rpc);
  try {
    try { open = new Set(JSON.parse(localStorage.getItem(OPEN_KEY)) || []); } catch (e) { open = new Set(); }
    await loadAll();
  } catch (e) {
    if (e.status === 401) { $('signin-hint').hidden = false; return showMsg('หมดเวลาเข้าสู่ระบบ'); }
    if (e.code === '42501' || e.status === 403) return showMsg('หน้านี้เปิดได้เฉพาะหัวหน้ายุวชนชาย ระดับรวมภาค');
    return failed(e.status === undefined ? OFFLINE : `โหลดข้อมูลไม่สำเร็จ (${e.message})`);
  }
  if (!open.size) areas.filter(a => a.level === 'rwp' || a.level === 'phak').forEach(a => open.add(a.id));
  showMsg('');
  $('content').hidden = false;
  renderAll();
}

initTabs();
initUi();
$('retry').addEventListener('click', start);
start();
})();

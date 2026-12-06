(function () {
  "use strict";
  const URL_ = "https://cqdzfsucpivsgznfpjxl.supabase.co";
  const PUBLISHABLE_KEY = "sb_publishable_XkUBjE3M7HUiuDv7YwsbKA_mSu0ToEc";
  const SESSION_KEY = "tokan_session_v1";
  const OFFLINE = "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง";
  const FEATURES = [["items", "ต้องส่ง"], ["access", "จัดการสิทธิ์"], ["maps", "แผนที่"], ["study", "กลุ่มการศึกษา"]];
  const YMD_ONLY = ["maps", "study"];
  const LABEL = { ...Object.fromEntries(FEATURES), signin: "เข้าระบบ" };
  const DEVICE_LIMIT = 3;

  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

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
  async function rest(path, init, what) {
    let s = load();
    if (!s) throw Object.assign(new Error("signed out"), { status: 401 });
    const fetchWithToken = token => fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { apikey: PUBLISHABLE_KEY, Authorization: "Bearer " + token, "content-type": "application/json" } });
    let r = await fetchWithToken(s.access_token);
    if (r.status === 401) {
      s = await refresh(s);
      if (!s) throw Object.assign(new Error("expired"), { status: 401 });
      r = await fetchWithToken(s.access_token);
    }
    const responseText = await r.text();
    if (!r.ok) { let detail = ""; try { detail = JSON.parse(responseText).message || ""; } catch (e) {} throw Object.assign(new Error(what + " " + r.status), { status: r.status, detail }); }
    return responseText ? JSON.parse(responseText) : null;
  }
  const rpc = (fn, body) => rest("rpc/" + fn, { method: "POST", body: JSON.stringify(body || {}) }, fn);

  function show(view) {
    for (const id of ["loading", "login", "denied", "app"]) $(id).hidden = id !== view;
    document.body.classList.toggle("shell", view === "app");
    $("logout").hidden = !(view === "app" || view === "denied");
    if (view !== "app") $("who").textContent = "";
  }
  function showLogin(msg) {
    show("login");
    for (const id of ["open-forms", "open-areas", "open-access"]) $(id).hidden = true;
    resetLinks();
    $("login-err").textContent = msg || "";
    $("login-err").hidden = !msg;
    (($("login-name").value ? $("login-code") : $("login-name"))).focus();
  }

  function deniedView(text, canRetry) {
    show("denied");
    $("denied-text").textContent = text;
    $("denied-retry").hidden = !canRetry;
  }

  let isOwner = false, canRights = false;
  let linksStale = true, linkSeq = 0;
  let people = [], mode = "all", query = "", faFilter = "", sortKey = "name", sortDir = 1;
  let devices = new Map();
  const devicesOf = p => devices.get(p.ref) || [];
  const norm = s => String(s == null ? "" : s).toLowerCase().replace(/\s+/g, "");
  const allowed = (p, f) => p.is_owner || !YMD_ONLY.includes(f) || (p.fa || "").trim() === "ยุวชนชาย";
  const has = (p, f) => p.is_owner || (allowed(p, f) && (p.features || []).includes(f));
  const hasAny = p => p.is_owner || FEATURES.some(([f]) => has(p, f));
  const canSignIn = p => p.signin !== false;
  const fmtDate = v => { if (!v) return "–"; const d = new Date(v); return isNaN(d) ? "–" : d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }); };

  function setStatus(msg, bad) { const s = $("status"); s.textContent = msg || ""; s.classList.toggle("bad", !!bad); }

  const compareThai = (a, b) => String(a || "").localeCompare(String(b || ""), "th");
  const SORTS = {
    name: (a, b) => compareThai(a.name, b.name),
    po: (a, b) => compareThai(a.po, b.po),
    fa: (a, b) => compareThai(a.fa, b.fa),
    area: (a, b) => compareThai(a.phak, b.phak) || compareThai(a.khet, b.khet),
    when: (a, b) => (Date.parse(a.last_login) || 0) - (Date.parse(b.last_login) || 0),
    signin: (a, b) => Number(canSignIn(a)) - Number(canSignIn(b)),
    items: (a, b) => Number(has(a, "items")) - Number(has(b, "items")),
    maps: (a, b) => Number(has(a, "maps")) - Number(has(b, "maps")),
    study: (a, b) => Number(has(a, "study")) - Number(has(b, "study")),
    access: (a, b) => Number(has(a, "access")) - Number(has(b, "access"))
  };
  const sorted = list => list.map((p, i) => [p, i]).sort((x, y) => sortDir * SORTS[sortKey](x[0], y[0]) || compareThai(x[0].name, y[0].name) || x[1] - y[1]).map(x => x[0]);

  function renderFaOptions() {
    const sel = $("fa"), faList = [...new Set(people.map(p => p.fa).filter(Boolean))].sort(compareThai);
    sel.replaceChildren(new Option("ทุกฝ่าย", ""), ...faList.map(f => new Option(f, f)));
    if (!faList.includes(faFilter)) faFilter = "";
    sel.value = faFilter;
    renderFilterToggle();
  }
  function renderFilterToggle() {
    const on = !!faFilter || mode !== "all";
    $("filterToggle").textContent = on ? "กรองอยู่" : "ตัวกรอง";
    $("filterToggle").classList.toggle("ghost", !on);
  }
  function renderSort() {
    for (const header of document.querySelectorAll("#tbl thead th[data-sort]")) header.setAttribute("aria-sort", header.dataset.sort === sortKey ? (sortDir === 1 ? "ascending" : "descending") : "none");
    $("sortkey").value = sortKey;
    $("sortdir").textContent = sortDir === 1 ? "↑" : "↓";
  }

  function visible() {
    const q = norm(query);
    return people.filter(p => {
      if (faFilter && p.fa !== faFilter) return false;
      if (mode === "some" && !hasAny(p)) return false;
      if (mode === "none" && hasAny(p)) return false;
      if (mode === "many" && devicesOf(p).length <= DEVICE_LIMIT) return false;
      return !q || norm([p.name, p.po, p.fa, p.phak, p.khet].join(" ")).includes(q);
    });
  }

  function renderRows() {
    const list = sorted(visible());
    renderSort();
    $("rows").replaceChildren(...list.map(p => {
      const row = el("tr");
      row.dataset.ref = p.ref;
      const nameCell = el("td", "nm"), name = el("span", "name", p.name || "-");
      nameCell.append(name);
      if (p.is_owner) nameCell.append(el("span", "badge", "เจ้าของ"));
      const seen = devicesOf(p).length;
      if (seen) {
        const chip = el("button", seen > DEVICE_LIMIT ? "devchip many" : "devchip", `${seen} เครื่อง`);
        chip.type = "button";
        chip.setAttribute("aria-label", `ดูเครื่องของ ${p.name}: ${seen} เครื่อง${seen > DEVICE_LIMIT ? " เกินเกณฑ์" : ""}`);
        chip.addEventListener("click", () => showDevices(p));
        nameCell.append(chip);
      }
      row.append(nameCell, el("td", "po sub", p.po || ""), el("td", "fa sub", p.fa || ""), el("td", "ar sub", [p.phak && "ภาค" + p.phak, p.khet && "เขต" + p.khet].filter(Boolean).join(" · ")), el("td", "when", fmtDate(p.last_login)));
      for (const [key, label] of [["signin", "เข้าระบบ"], ...FEATURES]) {
        const cell = el("td", "chk"), labelEl = el("label"), checkboxEl = el("input");
        checkboxEl.type = "checkbox";
        checkboxEl.dataset.feature = key;
        checkboxEl.checked = key === "signin" ? canSignIn(p) : has(p, key);
        checkboxEl.disabled = locked(p, key);
        if (YMD_ONLY.includes(key)) cell.classList.add("ymd");
        if (!allowed(p, key)) cell.classList.add("na");
        checkboxEl.title = p.is_owner ? "เจ้าของใช้ได้ทุกอย่างเสมอ" : !allowed(p, key) ? "เฉพาะฝ่ายยุวชนชาย" : key === "access" && !isOwner ? "เฉพาะเจ้าของที่ติ๊กช่องนี้ได้" : key === "signin" && !canSignIn(p) ? "ถูกปลดสิทธิ์: ติ๊กเพื่อคืนสิทธิ์ (ต้องออกลิงก์ใหม่ให้เขา)" : "";
        checkboxEl.setAttribute("aria-label", `${label}: ${p.name}`);
        checkboxEl.addEventListener("change", () => toggle(p, key, checkboxEl, row));
        const state = el("span", "state");
        state.setAttribute("aria-hidden", "true");
        labelEl.append(checkboxEl, el("span", "sr", label), state);
        cell.append(labelEl);
        row.append(cell);
      }
      return row;
    }));
    $("empty").hidden = list.length > 0;
    $("tbl").hidden = list.length === 0;
  }

  const deviceName = agent => {
    const system = /iPad/.test(agent) ? "iPad" : /iPhone/.test(agent) ? "iPhone" : /Android/.test(agent) ? "Android" : /Windows/.test(agent) ? "Windows" : /Macintosh/.test(agent) ? "Mac" : /Linux/.test(agent) ? "Linux" : "ไม่ทราบเครื่อง";
    const browser = /Line\//.test(agent) ? "ในแอป LINE" : /FBAN|FBAV|Instagram/.test(agent) ? "ในแอปอื่น" : /Edg/.test(agent) ? "Edge" : /CriOS|Chrome\//.test(agent) ? "Chrome" : /FxiOS|Firefox\//.test(agent) ? "Firefox" : /Safari\//.test(agent) ? "Safari" : /iPhone|iPad/.test(agent) ? "ไอคอนหน้าจอโฮม" : "";
    return [system, browser].filter(Boolean).join(" · ");
  };
  const fmtSeen = v => new Date(v).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" });

  function showDevices(p) {
    $("devTitle").textContent = p.name;
    $("devList").replaceChildren(...devicesOf(p).map(d => {
      const item = el("li");
      item.append(el("b", null, deviceName(d.agent)), el("span", "sub", `IP ${d.ip || "ไม่ทราบ"}`), el("span", "sub", `ใช้ล่าสุด ${fmtSeen(d.last_seen)} · ครั้งแรก ${fmtSeen(d.first_seen)}`));
      return item;
    }));
    $("devDlg").showModal();
  }

  function renderRowsFromTop() {
    renderRows();
    for (const box of document.querySelectorAll("#paneRights .split, #paneRights .tablewrap")) box.scrollTop = 0;
  }

  const locked = (p, key) => !!p.is_owner || (key === "access" && !isOwner) || !allowed(p, key);

  async function toggle(p, key, checkboxEl, row) {
    const want = checkboxEl.checked;
    const question = key === "signin" && !want ? `ถอนสิทธิ์เข้าระบบของ ${p.name}? ลิงก์ถาวรจะถูกยกเลิกและออกจากระบบทุกเครื่องทันที` : key === "access" && want ? `ให้ ${p.name} จัดการสิทธิ์ของคนอื่นได้?` : "";
    if (question && !confirm(question)) { checkboxEl.checked = !want; return; }
    checkboxEl.disabled = true;
    row.classList.add("saving");
    setStatus("กำลังบันทึก…");
    try {
      let on;
      if (key === "signin") {
        on = await rpc("access_signin_set", { p_ref: p.ref, p_on: want });
        p.signin = !!on;
      } else {
        on = await rpc("access_set", { p_ref: p.ref, p_feature: key, p_on: want });
        p.features = (p.features || []).filter(f => f !== key);
        if (on) p.features.push(key);
      }
      checkboxEl.checked = !!on;
      if (key === "signin") linksStale = true;
      setStatus(key === "signin"
        ? `บันทึกแล้ว: ${p.name} · ${on ? "คืนสิทธิ์เข้าระบบ (ต้องออกลิงก์ใหม่ให้เขา)" : "ปลดสิทธิ์แล้ว ออกจากระบบทุกเครื่อง"}`
        : `บันทึกแล้ว: ${p.name} · ${LABEL[key]} ${on ? "ใช้ได้" : "ใช้ไม่ได้"}`);
      loadLog();
    } catch (e) {
      checkboxEl.checked = !want;
      setStatus(e.status === 403 || e.status === 401 ? "ไม่มีสิทธิ์ทำรายการนี้ (เฉพาะเจ้าของระบบ)" : e.status === 400 && e.detail ? e.detail : "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", true);
    } finally {
      checkboxEl.disabled = locked(p, key);
      row.classList.remove("saving");
    }
  }

  async function loadLog() {
    try {
      const changes = await rpc("access_changes_list", { p_limit: 30 });
      $("log").replaceChildren(...(changes.length ? changes : [{ target_name: "ยังไม่มีการเปลี่ยนแปลง" }]).map(c => el("li", null,
        (c.at ? new Date(c.at).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) + " · " : "") +
        (c.action ? (c.action === "grant" ? "ติ๊ก " : "เอาติ๊กออก ") + (LABEL[c.feature] || c.feature) + " · " : "") + (c.target_name || ""))));
    } catch (e) {  }
  }

  async function loadPeople() {
    setStatus("");
    try {
      const [list, seen] = await Promise.all([rpc("access_people"), rpc("access_devices").catch(() => [])]);
      people = list;
      devices = new Map();
      for (const d of seen || []) devices.set(d.ref, [...(devices.get(d.ref) || []), d]);
    } catch (e) {
      if (e.status === 401) return start();
      if (e.status !== 403 && people.length) return setStatus("โหลดใหม่ไม่สำเร็จ กำลังแสดงรายการเดิม", true);
      deniedView(e.status === undefined ? OFFLINE : e.status === 403 ? "หน้านี้เปิดได้เฉพาะเจ้าของระบบและคนที่ได้รับสิทธิ์จัดการสิทธิ์" : "โหลดรายชื่อไม่สำเร็จ ลองรีเฟรชหน้านี้อีกครั้ง", e.status !== 403);
      return;
    }
    renderFaOptions();
    renderRows();
    loadLog();
  }

  const SEARCH_COLS = "mt_co,given_name,family_name,position_name,division_name,khet_name,tambon_name,moo_name";
  const linkFailure = (e, otherwise) => e.status === 403 || e.status === 401 ? "ไม่มีสิทธิ์จัดการสิทธิ์เข้าระบบ" : e.detail || otherwise;
  function linkError(text) { $("linkErr").textContent = text; $("linkErr").hidden = !text; }
  function resetLinks() {
    linkSeq++;
    linksStale = true;
    linkError("");
    $("linkSearch").value = "";
    $("linkTotal").textContent = "";
    $("linkList").replaceChildren();
  }

  const asLinkRow = m => ({ mt_co: m.mt_co, name: [m.given_name, m.family_name].filter(Boolean).join(" "), po: m.position_name, fa: m.division_name, area: [m.khet_name, m.tambon_name, m.moo_name].filter(Boolean).join(" › "), link_state: null, link_at: null, link_by: null, blocked: false, blocked_at: null });

  async function searchMembers(term, listed) {
    const like = `*${term}*`;
    const found = await rest("tokan?" + new URLSearchParams({ select: SEARCH_COLS, or: `(given_name.ilike.${like},family_name.ilike.${like})`, order: "given_name", limit: "20" }), { method: "GET" }, "search");
    return found.map(m => listed.find(x => x.mt_co === m.mt_co) || asLinkRow(m));
  }

  async function loadLinks() {
    const seq = ++linkSeq;
    linksStale = false;
    linkError("");
    if (!$("linkList").children.length) $("linkList").replaceChildren(el("p", "loading", "กำลังโหลด…"));
    try {
      const term = $("linkSearch").value.replace(/[,()*%\\]/g, "").trim();
      const listed = await rpc("access_list");
      const rows = term ? await searchMembers(term, listed) : listed;
      if (seq !== linkSeq) return;
      $("linkTotal").textContent = !term && rows.length ? `คนที่มีลิงก์เข้าระบบหรือถูกปลดสิทธิ์ ${rows.length} คน` : "";
      $("linkList").replaceChildren(...(rows.length ? rows.map(linkCard) : [el("p", "empty", term ? "ไม่พบสมาชิกที่ตรงกับคำค้น" : "ยังไม่มีใครมีลิงก์เข้าระบบ")]));
    } catch (e) {
      if (seq !== linkSeq) return;
      linksStale = true;
      $("linkTotal").textContent = "";
      $("linkList").replaceChildren();
      linkError(linkFailure(e, "โหลดรายการไม่สำเร็จ ลองกด ค้นหา อีกครั้ง"));
    }
  }

  function linkCard(r) {
    const card = el("div", "linkrow"), info = el("div", "linkinfo"), head = el("div", "linkhead");
    head.append(el("b", "name", r.name || "-"));
    if (r.blocked) head.append(el("span", "chip-state danger", "ถูกปลดสิทธิ์"));
    else if (r.link_state === "active") head.append(el("span", "chip-state ok", "ลิงก์ใช้งานอยู่"));
    else if (r.link_state === "revoked") head.append(el("span", "chip-state", "ลิงก์ถูกยกเลิก"));
    info.append(head, el("p", "sub", [r.po, r.fa, r.area].filter(Boolean).join(" · ")));
    if (r.link_at && !r.blocked) info.append(el("p", "sub", `ออกลิงก์ ${fmtDate(r.link_at)}${r.link_by ? " โดย " + r.link_by : ""}`));
    if (r.blocked && r.blocked_at) info.append(el("p", "sub", "ปลดสิทธิ์เมื่อ " + fmtDate(r.blocked_at)));
    card.append(info);
    if (r.mt_co == null) { card.append(el("p", "err", "ข้อมูลรายการนี้ไม่ครบ จึงปลดหรือคืนสิทธิ์จากหน้านี้ไม่ได้")); return card; }
    const button = el("button", r.blocked ? "btn ghost" : "btn danger", r.blocked ? "คืนสิทธิ์" : "ปลดสิทธิ์");
    button.type = "button";
    button.setAttribute("aria-label", `${button.textContent} ${r.name || ""}`);
    button.addEventListener("click", () => setBlock(r, button, card));
    card.append(button);
    return card;
  }

  async function setBlock(r, button, card) {
    const block = !r.blocked;
    if (!confirm(block ? `ปลดสิทธิ์ ${r.name}?\nลิงก์ใช้ไม่ได้ ออกจากระบบทุกเครื่อง และเข้าไม่ได้ทุกวิธี จนกว่าจะคืนสิทธิ์` : `คืนสิทธิ์ให้ ${r.name}?\n(เขาต้องมีลิงก์ใหม่จึงจะเข้าระบบได้)`)) return;
    button.disabled = true;
    card.querySelector(".err")?.remove();
    try {
      await rpc("access_set_block", { p_mt_co: r.mt_co, p_block: block });
    } catch (e) {
      button.disabled = false;
      const note = el("p", "err", linkFailure(e, "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"));
      note.setAttribute("role", "alert");
      card.append(note);
      return;
    }
    await loadLinks();
    if (canRights) await loadPeople();
  }

  function selectTab(name) {
    for (const [key, tab, pane] of [["rights", "tabRights", "paneRights"], ["links", "tabLinks", "paneLinks"]]) {
      $(tab).setAttribute("aria-selected", String(key === name));
      $(pane).hidden = key !== name;
    }
    if (name === "links" && linksStale) loadLinks();
  }

  async function start() {
    show("loading");
    let s = load();
    if (!s) return showLogin();
    if (!fresh(s)) {
      try { s = await refresh(s); } catch (e) { return deniedView(e.message, true); }
      if (!s) { clear(); return showLogin("หมดเวลาเข้าสู่ระบบ กรุณาเข้าใหม่"); }
    }
    let me;
    try { me = await rpc("access_my"); } catch (e) {
      if (e.status === 401) { clear(); return showLogin("หมดเวลาเข้าสู่ระบบ กรุณาเข้าใหม่"); }
      return deniedView(e.status === undefined ? OFFLINE : "ตรวจสอบสิทธิ์ไม่ได้ ลองรีเฟรชหน้านี้อีกครั้ง", e.status !== 403);
    }
    const prof = (load() || {}).profile || {};
    const { leader, manager } = await AdminNav.resolve((fn, body) => fn === "access_my" ? Promise.resolve(me) : rpc(fn, body));
    if (!manager && !leader) {
      deniedView("บัญชีนี้ยังไม่ได้รับสิทธิ์จัดการสิทธิ์ (เปิดได้เฉพาะเจ้าของระบบ คนที่เจ้าของติ๊กให้ และหัวหน้ายุวชนชาย ระดับรวมภาค) · ถ้าเข้าด้วยบัญชีอื่น กด ออกจากระบบ แล้วเข้าใหม่", false);
      $("who").textContent = prof.name || "";
      return;
    }
    isOwner = !!me.owner;
    canRights = manager;
    people = [];
    $("rows").replaceChildren();
    resetLinks();
    show("app");
    $("who").textContent = (prof.name || "") + (isOwner ? " · เจ้าของ" : "");
    $("tabs").hidden = !leader;
    $("tabRights").hidden = !manager;
    $("tabLinks").hidden = !leader;
    selectTab(manager ? "rights" : "links");
    if (manager) await loadPeople();
  }

  $("login-form").addEventListener("submit", async e => {
    e.preventDefault();
    $("login-go").disabled = true;
    $("login-err").hidden = true;
    try {
      const r = await fetch(`${URL_}/functions/v1/login`, { method: "POST", headers: { apikey: PUBLISHABLE_KEY, "content-type": "application/json" }, body: JSON.stringify({ name: $("login-name").value, code: $("login-code").value }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.session) { showLogin(d.error && d.error !== "server" ? d.error : "เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง"); return; }
      save({ ...d.session, profile: d.profile });
      $("login-code").value = "";
      await start();
    } catch (err) {
      showLogin("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง");
    } finally {
      $("login-go").disabled = false;
    }
  });
  $("logout").addEventListener("click", () => { clear(); showLogin(); });
  $("tabRights").addEventListener("click", () => selectTab("rights"));
  $("tabLinks").addEventListener("click", () => selectTab("links"));
  $("linkForm").addEventListener("submit", e => { e.preventDefault(); document.querySelector("#paneLinks .scroll").scrollTop = 0; loadLinks(); });
  $("linkSearch").addEventListener("input", e => { if (!e.target.value) loadLinks(); });
  $("reload").addEventListener("click", loadPeople);
  $("denied-retry").addEventListener("click", start);
  $("devClose").addEventListener("click", () => $("devDlg").close());
  $("q").addEventListener("input", e => { query = e.target.value; renderRowsFromTop(); });
  $("mode").addEventListener("change", e => { mode = e.target.value; renderFilterToggle(); renderRowsFromTop(); });
  $("fa").addEventListener("change", e => { faFilter = e.target.value; renderFilterToggle(); renderRowsFromTop(); });
  $("filterToggle").addEventListener("click", () => $("filterToggle").setAttribute("aria-expanded", String($("rightsBar").classList.toggle("filters-open"))));
  for (const header of document.querySelectorAll("#tbl thead th[data-sort]")) header.querySelector("button").addEventListener("click", () => {
    sortDir = sortKey === header.dataset.sort ? -sortDir : 1;
    sortKey = header.dataset.sort;
    renderRowsFromTop();
  });
  $("sortkey").addEventListener("change", e => { sortKey = e.target.value; renderRowsFromTop(); });
  $("sortdir").addEventListener("click", () => { sortDir = -sortDir; renderRowsFromTop(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || $("app").hidden) return;
    linksStale = true;
    if (canRights) loadPeople();
    if (!$("paneLinks").hidden) loadLinks();
  });

  function fitHeight() {
    const view = window.visualViewport;
    if (view && view.scale > 1.01) return;
    const typing = !!document.activeElement && document.activeElement.matches("input[type=search], input[type=text], input[type=password]");
    let height = view ? view.height : innerHeight;
    if (navigator.standalone && !typing) {
      const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height), landscape = innerWidth > innerHeight;
      if (innerWidth === (landscape ? long : short)) height = Math.max(height, landscape ? short : long);
    }
    document.documentElement.style.setProperty("--app-h", Math.round(height) + "px");
    document.body.classList.toggle("compact", typing && height < 480);
    if (typing && document.body.classList.contains("shell")) window.scrollTo(0, 0);
  }
  for (const name of ["resize", "orientationchange", "pageshow"]) addEventListener(name, fitHeight);
  if (window.visualViewport) visualViewport.addEventListener("resize", fitHeight);
  fitHeight();
  $("help").open = $("hist").open = matchMedia("(min-width: 1440px)").matches;

  start();
})();

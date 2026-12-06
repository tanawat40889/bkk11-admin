(function () {
  "use strict";
  const URL_ = "https://cqdzfsucpivsgznfpjxl.supabase.co";
  const PUBLISHABLE_KEY = "sb_publishable_XkUBjE3M7HUiuDv7YwsbKA_mSu0ToEc";
  const SESSION_KEY = "tokan_session_v1";
  const OFFLINE = "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง";
  const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const MONTHS_LONG = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
  const CALL = [["none", "ยังไม่โทร"], ["called", "โทรแล้ว"], ["noanswer", "ไม่รับสาย"]];
  const REPLY = [["yes", "มา"], ["no", "ไม่มา"], ["unsure", "ยังไม่แน่"]];
  const FILTERS = [["all", "ทั้งหมด"], ["todo", "ยังไม่โทร"], ["yes", "ว่ามา"], ["car", "ต้องการรถ"]];
  const PHONE_ICON = "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z";

  const $ = id => document.getElementById(id);
  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value == null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? "" : value);
    }
    node.append(...kids.flat().filter(kid => kid != null && kid !== false));
    return node;
  }
  function icon(d) {
    const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    path.setAttribute("d", d);
    svg.append(path);
    return svg;
  }

  const load = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { return null; } };
  const store = s => { try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) {} };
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
        store(next);
        return next;
      }
      const again = load();
      if (again && again.refresh_token !== base.refresh_token && fresh(again)) return again;
      if (r && [400, 401, 403].includes(r.status)) return null;
      throw new Error(OFFLINE);
    })().finally(() => { refreshing = null; });
    return refreshing;
  }
  async function rpc(fn, body) {
    let s = load();
    if (!s) throw Object.assign(new Error("signed out"), { status: 401 });
    const send = token => fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: PUBLISHABLE_KEY, Authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify(body) });
    let r = await send(s.access_token);
    if (r.status === 401) {
      s = await refresh(s);
      if (!s) throw Object.assign(new Error("expired"), { status: 401 });
      r = await send(s.access_token);
    }
    const text = await r.text();
    if (!r.ok) {
      let detail = "";
      try { detail = JSON.parse(text).message || ""; } catch (e) {}
      throw Object.assign(new Error(fn + " " + r.status), { status: r.status, detail });
    }
    return text ? JSON.parse(text) : null;
  }
  const errorText = e => e.status === 403 ? "ไม่มีสิทธิ์ใช้กลุ่มการศึกษา" : e.status === 401 ? "หมดเวลาเข้าสู่ระบบ" : e.status === 400 && e.detail ? e.detail : "ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่";

  const THIRD_WEEK_STARTS_ON_DAY = 15;
  const bangkokToday = () => {
    const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).split("-");
    return { year: Number(y), month: Number(m), day: Number(d) };
  };
  const checklistPeriod = t => {
    const total = t.year * 12 + t.month - 1 + (t.day >= THIRD_WEEK_STARTS_ON_DAY ? 1 : 0);
    return { year: Math.floor(total / 12), month: total % 12 + 1 };
  };
  let today = bangkokToday();
  let year = checklistPeriod(today).year, month = checklistPeriod(today).month, viewYear = today.year;
  function rollChecklistPeriod() {
    const before = checklistPeriod(today);
    today = bangkokToday();
    const after = checklistPeriod(today);
    if (before.year === after.year && before.month === after.month) return false;
    if (year !== before.year || month !== before.month) return false;
    year = after.year;
    month = after.month;
    return true;
  }
  let tab = "list", filter = "all", board = null, loadedAt = 0, seq = 0;

  const compareThai = (a, b) => String(a || "").localeCompare(String(b || ""), "th");
  const squash = s => String(s || "").toLowerCase().replace(/[\s็-๎]+/g, "");
  const digits = p => String(p || "").split(/[,/]|หรือ/).map(x => x.replace(/[^\d+]/g, "")).find(x => x.length >= 9) || "";
  const pretty = n => /^0\d{9}$/.test(n) ? `${n.slice(0, 3)}-${n.slice(3, 6)}-${n.slice(6)}` : n;
  function phones(m) {
    const app = digits(m.phone), sheet = digits(m.sheet_phone), out = [];
    if (app) out.push({ n: app, from: "ในแอป" });
    if (sheet && sheet !== app) out.push({ n: sheet, from: "ในชีต" });
    return out;
  }
  const follow = m => ({ call_status: "none", reply: null, need_car: false, note: null, ...m.followup });
  const active = () => board.members.filter(m => m.active);
  const fullName = m => [m.first_name, m.last_name].filter(Boolean).join(" ");
  const lastText = m => m.last
    ? "มาล่าสุด " + MONTHS[m.last.month - 1] + (m.last.year !== today.year ? " " + (m.last.year + 543) : "")
    : m.in_sheet ? "ยังไม่เคยมา" : "ไม่มีในชีต";
  function byKhet(list) {
    const groups = new Map();
    for (const m of list) {
      const key = m.khet || "";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(m);
    }
    return [...groups].sort((a, b) => (!a[0] - !b[0]) || compareThai(a[0], b[0]));
  }
  const khetTitle = (khet, list) => el("h3", { class: "group", text: `${khet ? "เขต" + khet : "ไม่ระบุเขต"} · ${list.length}` });
  const syncedText = () => board.synced_at
    ? "ดึงจากชีตล่าสุด " + new Date(board.synced_at).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "ยังไม่เคยดึงจากชีต";

  let toastTimer = 0;
  function say(text, bad) {
    const box = $("status");
    box.textContent = text;
    box.classList.toggle("bad", !!bad);
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.hidden = true; }, bad ? 5000 : 1800);
  }

  function showState(state, text) {
    $("msg").hidden = state !== "msg";
    $("msg").textContent = text || "";
    $("signin-hint").hidden = state !== "signin";
    $("content").hidden = state !== "content";
    if (state !== "content") $("add").hidden = true;
  }

  async function reload(quiet) {
    const mine = ++seq;
    if (!load()) return showState("signin");
    if (!quiet) { $("pane").replaceChildren(el("p", { class: "loading empty", text: "กำลังโหลด…" })); renderChrome(); }
    try {
      await Promise.all([...queue.values()]);
      const next = await rpc("study_board", { p_year: year, p_month: month });
      if (mine !== seq) return;
      board = next;
      loadedAt = Date.now();
      showState("content");
      render();
    } catch (e) {
      if (mine !== seq) return;
      if (e.status === 401) return showState("signin");
      if (quiet && board) return;
      board = null;
      if (e.status === 403) return showState("msg", errorText(e));
      showState("content");
      renderChrome();
      $("pane").replaceChildren(el("p", { class: "err-note", text: errorText(e) }), el("p", { class: "foot" }, el("button", { type: "button", class: "btn", text: "ลองอีกครั้ง", onclick: () => reload() })));
    }
  }

  const queue = new Map();
  function saveFollowup(m, patch) {
    const y = year, mo = month;
    m.followup = { ...follow(m), ...patch };
    render();
    const run = (queue.get(m.id) || Promise.resolve())
      .then(() => rpc("study_followup", { p_member: m.id, p_year: y, p_month: mo, p_patch: patch }))
      .then(() => say("บันทึกแล้ว"), e => { say(errorText(e), true); setTimeout(() => reload(true), 0); });
    queue.set(m.id, run);
  }

  function renderChrome() {
    for (const button of document.querySelectorAll(".tabs [data-tab]")) button.setAttribute("aria-selected", String(button.dataset.tab === tab));
    $("period").hidden = tab === "people";
    const yearly = tab === "year";
    $("periodLabel").textContent = yearly ? "ปี " + (viewYear + 543) : `${MONTHS_LONG[month - 1]} ${year + 543}`;
    $("prev").disabled = yearly ? viewYear <= 2025 : year <= 2025 && month <= 1;
    $("next").disabled = yearly ? viewYear >= today.year : year * 12 + month >= today.year * 12 + today.month + 1;
    $("add").hidden = tab !== "people" || !board;
  }

  function render() {
    if (!board) return;
    renderChrome();
    const count = board.unmatched.length;
    $("unmatchedCount").textContent = count;
    $("unmatchedCount").hidden = !count;
    const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null;
    const view = { list: viewList, round: viewRound, year: viewWholeYear, people: viewPeople }[tab];
    $("pane").replaceChildren(...view().flat(Infinity).filter(Boolean));
    if (focused) { const again = $("pane").querySelector(`[data-k="${focused}"]`); if (again) again.focus({ preventScroll: true }); }
  }

  const stat = (label, value, bad) => el("div", { class: "stat" + (bad ? " bad" : "") }, el("b", { text: String(value) }), el("span", { text: label }));

  function toggle(m, kind, label, on, patch) {
    return el("button", { type: "button", "data-k": kind + m.id, "aria-pressed": String(on), "aria-label": `${label}: ${m.nickname}`, text: label, onclick: () => saveFollowup(m, patch) });
  }

  function checkRow(m) {
    const f = follow(m), list = phones(m);
    const sub = [m.grade, lastText(m), f.call_status === "noanswer" && "ไม่รับสาย", f.reply === "no" && "ว่าไม่มา", f.reply === "unsure" && "ยังไม่แน่", f.note && "มีหมายเหตุ"].filter(Boolean).join(" · ");
    return el("li", { "data-id": m.id },
      el("div", { class: "line" },
        el("div", { class: "grow" }, el("button", { type: "button", class: "name", "data-k": "n" + m.id, onclick: () => openPerson(m) }, el("b", { text: m.nickname }), el("small", { text: sub }))),
        list.length ? el("a", { class: "call", href: "tel:" + list[0].n, "aria-label": `โทรหา ${m.nickname} ${pretty(list[0].n)}` }, icon(PHONE_ICON)) : el("span", { class: "nophone", text: "ไม่มีเบอร์" })),
      el("div", { class: "toggles" },
        toggle(m, "c", "โทรแล้ว", f.call_status === "called", { call_status: f.call_status === "called" ? "none" : "called" }),
        toggle(m, "r", "ว่ามา", f.reply === "yes", f.reply === "yes" ? { reply: null } : { reply: "yes", call_status: "called" }),
        toggle(m, "v", "ต้องการรถ", f.need_car, { need_car: !f.need_car })),
      filter === "car" && el("div", { class: "ride" },
        m.map && /^https:\/\//.test(m.map) && el("a", { href: m.map, target: "_blank", rel: "noopener noreferrer", text: "เปิดแผนที่บ้าน" }),
        list.map(p => el("a", { href: "tel:" + p.n, text: `${pretty(p.n)} (${p.from})` }))));
  }

  function viewList() {
    const all = active();
    const pass = { all: () => true, todo: m => follow(m).call_status !== "called", yes: m => follow(m).reply === "yes", car: m => follow(m).need_car }[filter];
    const shown = all.filter(pass);
    return [
      el("div", { class: "stats" },
        stat("โทรแล้ว", `${all.filter(m => follow(m).call_status === "called").length}/${all.length}`),
        stat("ว่ามา", all.filter(m => follow(m).reply === "yes").length),
        stat("ต้องการรถ", all.filter(m => follow(m).need_car).length)),
      el("div", { class: "chips", role: "group", "aria-label": "กรองรายชื่อ" }, FILTERS.map(([key, label]) =>
        el("button", { type: "button", "data-k": "f" + key, "aria-pressed": String(filter === key), text: label, onclick: () => { filter = key; render(); } }))),
      shown.length ? byKhet(shown).map(([khet, list]) => [khetTitle(khet, list), el("ul", { class: "list" }, list.map(checkRow))]) : el("p", { class: "empty", text: "ไม่มีรายชื่อในตัวกรองนี้" })
    ];
  }

  const simpleRow = (m, note) => el("li", null, el("button", { type: "button", class: "name", "data-k": "n" + m.id, onclick: () => openPerson(m) }, el("b", { text: m.nickname }), el("small", { text: note })));

  function viewRound() {
    const all = active(), checked = board.filled.includes(month);
    const said = all.filter(m => follow(m).reply === "yes");
    const came = board.members.filter(m => m.months.includes(month));
    const missed = checked ? said.filter(m => !m.months.includes(month)) : [];
    const surprise = checked && board.followed ? came.filter(m => follow(m).reply !== "yes") : [];
    const section = (title, list, note, none) => [
      el("h3", { class: "section", text: `${title} · ${list.length}` }),
      list.length ? el("ul", { class: "list" }, list.map(m => simpleRow(m, [m.grade, m.khet && "เขต" + m.khet, note(m)].filter(Boolean).join(" · ")))) : el("p", { class: "hint", text: none })
    ];
    return [
      el("div", { class: "stats" }, stat("ตอบว่ามา", said.length), stat("มาจริง", checked ? came.length : "–"), stat("ว่ามาแต่ไม่มา", checked ? missed.length : "–", missed.length > 0)),
      !checked && el("p", { class: "hint", text: "ชีตยังไม่มีการเช็กชื่อเดือนนี้ จึงยังเทียบไม่ได้" }),
      checked && section("ตอบว่ามา แต่ไม่มา", missed, m => follow(m).note, "ไม่มี"),
      checked && board.followed && section("มา โดยไม่ได้ตอบว่ามา", surprise, m => follow(m).reply === "no" ? "ตอบว่าไม่มา" : null, "ไม่มี"),
      checked && !board.followed && section("มาเดือนนี้", came, () => null, "ไม่มี"),
      el("p", { class: "hint foot", text: syncedText() })
    ];
  }

  function viewWholeYear() {
    if (board.year !== viewYear) return [el("p", { class: "loading empty", text: "กำลังโหลด…" })];
    const list = board.members.filter(m => m.active || m.months.length).sort((a, b) => b.months.length - a.months.length || compareThai(a.nickname, b.nickname));
    if (!board.filled.length) return [el("p", { class: "empty", text: "ยังไม่มีข้อมูลจากชีตของปีนี้" }), el("p", { class: "hint foot", text: syncedText() })];
    return [
      el("table", { class: "year" },
        el("thead", null, el("tr", null, el("th", { scope: "col", text: "ชื่อ" }), MONTHS.map((name, i) => el("th", { scope: "col", title: name, "aria-label": name, text: String(i + 1) })), el("th", { scope: "col", text: "รวม" }))),
        el("tbody", null, list.map(m => el("tr", null,
          el("th", { scope: "row", text: m.nickname }),
          MONTHS.map((name, i) => { const on = m.months.includes(i + 1); return el("td", null, el("span", { class: "dot" + (on ? " on" : ""), role: "img", "aria-label": `${name} ${on ? "มา" : "ไม่มา"}` })); }),
          el("td", { text: String(m.months.length) })))),
        el("tfoot", null, el("tr", null, el("th", { scope: "row", text: "มา (คน)" }), MONTHS.map((_, i) => el("td", { text: String(list.filter(m => m.months.includes(i + 1)).length || "–") })), el("td")))),
      el("p", { class: "hint foot", text: "เลข 1–12 คือเดือน · " + syncedText() })
    ];
  }

  function personItem(m) {
    return el("li", null, el("div", { class: "line" },
      el("div", { class: "grow" }, el("b", { text: m.nickname }), el("small", { text: [fullName(m), m.grade, !m.in_sheet && "ไม่มีในชีต"].filter(Boolean).join(" · ") })),
      el("button", { type: "button", class: "mini", "data-k": "e" + m.id, "aria-label": "แก้ " + m.nickname, text: "แก้", onclick: () => openEdit(m) })));
  }

  function viewPeople() {
    const left = board.members.filter(m => !m.active);
    return [
      board.unmatched.length > 0 && el("div", { class: "banner" },
        `มี ${board.unmatched.length} ชื่อในชีตที่ยังไม่ได้จับคู่ กดชื่อเพื่อจับคู่`,
        el("div", null, board.unmatched.map(u => el("button", { type: "button", "data-k": "u" + u.key, text: u.nickname || u.full_name, onclick: () => openMatch(u) })))),
      byKhet(active()).map(([khet, list]) => [khetTitle(khet, list), el("ul", { class: "list" }, list.map(personItem))]),
      left.length > 0 && [el("h3", { class: "group", text: `ออกจากกลุ่มแล้ว · ${left.length}` }), el("ul", { class: "list" }, left.map(personItem))]
    ];
  }

  let personId = null, draft = null;
  function paintPerson() {
    const paint = (box, options, key) => box.replaceChildren(...options.map(([value, label]) => el("button", { type: "button", "data-v": value, "aria-pressed": String(draft[key] === value), text: label, onclick: () => {
      if (key === "reply") {
        draft.reply = draft.reply === value ? null : value;
        if (draft.reply && draft.call_status === "none") draft.call_status = "called";
      } else draft.call_status = value;
      paintPerson();
      box.querySelector(`[data-v="${value}"]`).focus();
    } })));
    paint($("personCall"), CALL, "call_status");
    paint($("personReply"), REPLY, "reply");
  }
  function openPerson(m) {
    personId = m.id;
    draft = follow(m);
    $("personName").textContent = m.nickname;
    $("personMeta").textContent = [fullName(m), m.grade, m.khet && "เขต" + m.khet].filter(Boolean).join(" · ");
    const list = phones(m);
    $("personCalls").replaceChildren(...(list.length ? list.map(p => el("a", { class: "btn", href: "tel:" + p.n }, icon(PHONE_ICON), `${pretty(p.n)} (${p.from})`)) : [el("p", { class: "hint", text: "ไม่มีเบอร์โทร" })]));
    paintPerson();
    $("personCar").checked = draft.need_car;
    $("personNote").value = draft.note || "";
    $("personYear").textContent = "ปี " + (board.year + 543);
    $("personHistory").replaceChildren(...MONTHS.map((name, i) => el("span", { class: m.months.includes(i + 1) ? "on" : null, "aria-label": `${name} ${m.months.includes(i + 1) ? "มา" : "ไม่มา"}`, text: name })));
    const f = m.followup;
    $("personBy").textContent = f && f.updated_by ? `บันทึกล่าสุดโดย ${f.updated_by}` : "";
    $("person").showModal();
  }
  $("personForm").addEventListener("submit", e => {
    e.preventDefault();
    const m = board.members.find(x => x.id === personId);
    $("person").close();
    if (!m) return;
    const next = { call_status: draft.call_status, reply: draft.reply, need_car: $("personCar").checked, note: $("personNote").value.trim() || null };
    const before = follow(m);
    const patch = Object.fromEntries(Object.entries(next).filter(([key, value]) => before[key] !== value));
    if (Object.keys(patch).length) saveFollowup(m, patch);
  });

  let editId = null, editKeys = [], editNames = {};
  const keyName = key => editNames[key] || key.replace(/^nick:/, "ชื่อเล่น ");
  function paintKeys() {
    $("editKeys").replaceChildren(...(editKeys.length ? editKeys.map(key => el("li", null,
      el("span", { class: "grow", text: keyName(key) }),
      el("button", { type: "button", class: "mini", text: "เอาออก", "aria-label": "เอาออก " + keyName(key), onclick: () => { editKeys = editKeys.filter(k => k !== key); paintKeys(); } })))
      : [el("li", { class: "hint", text: "ยังไม่ได้จับคู่ · ถ้าชื่อ-นามสกุลตรงกับชีต ระบบจับคู่ให้เอง" })]));
    const free = board.unmatched.filter(u => !editKeys.includes(u.key));
    $("editAddKey").hidden = !free.length;
    $("editAddKey").replaceChildren(new Option("+ เพิ่มชื่อจากชีต", ""), ...free.map(u => new Option(u.full_name || u.nickname, u.key)));
  }
  $("editAddKey").addEventListener("change", () => {
    const key = $("editAddKey").value;
    if (!key) return;
    const u = board.unmatched.find(x => x.key === key);
    editNames[key] = u.full_name || "ชื่อเล่น " + u.nickname;
    editKeys.push(key);
    paintKeys();
  });

  let editStart = {};
  const editValues = () => ({
    nickname: $("editNick").value.trim(),
    name: $("editName").value.trim(),
    grade: $("editGrade").value.trim(),
    khet: $("editKhet").value.trim(),
    phone: $("editPhone").value.trim(),
    contact_id: $("editContact").value,
    sheet_keys: [...editKeys],
    active: $("editActive").checked
  });
  let armed = 0;
  function disarm() { clearTimeout(armed); armed = 0; $("editDelete").textContent = "ลบ"; }
  function openEdit(m) {
    editId = m ? m.id : null;
    $("editTitle").textContent = m ? "แก้ " + m.nickname : "เพิ่มคนในกลุ่ม";
    $("editNick").value = m ? m.nickname : "";
    $("editName").value = m ? fullName(m) : "";
    $("editGrade").value = (m && m.grade) || "";
    $("editKhet").value = (m && m.khet) || "";
    $("editPhone").value = (m && m.phone) || "";
    $("khets").replaceChildren(...[...new Set(board.members.map(x => x.khet).filter(Boolean))].sort(compareThai).map(k => new Option(k, k)));
    $("editContactRow").hidden = !board.contacts;
    $("editContact").replaceChildren(new Option("ไม่ผูก", ""), ...(board.contacts || []).map(c => new Option([c.nickname, c.name].filter(Boolean).join(" · ") || "#" + c.id, c.id)));
    $("editContact").value = (m && m.contact_id) || "";
    editKeys = m ? [...m.sheet_keys] : [];
    editNames = { ...(m && m.sheet_names) };
    paintKeys();
    $("editActive").checked = m ? m.active : true;
    $("editDelete").hidden = !m;
    $("editError").hidden = true;
    disarm();
    editStart = editValues();
    $("edit").showModal();
  }
  function payload() {
    const now = editValues(), out = {};
    for (const key of Object.keys(now)) {
      if (editId && JSON.stringify(now[key]) === JSON.stringify(editStart[key])) continue;
      if (key === "name") {
        const [first, ...rest] = now.name.split(/\s+/);
        out.first_name = first || "";
        out.last_name = rest.join(" ");
      } else if (key !== "contact_id" || board.contacts) out[key] = now[key];
    }
    return out;
  }
  async function submitChange(button, work, done) {
    button.disabled = true;
    try {
      await work();
      $("edit").close();
      $("match").close();
      say(done);
      await reload(true);
    } catch (e) {
      if ($("edit").open) { $("editError").textContent = errorText(e); $("editError").hidden = false; }
      else say(errorText(e), true);
    } finally {
      button.disabled = false;
    }
  }
  $("editForm").addEventListener("submit", e => {
    e.preventDefault();
    if (!$("editNick").value.trim()) { $("editError").textContent = "ต้องใส่ชื่อเล่น"; $("editError").hidden = false; return $("editNick").focus(); }
    const data = payload();
    if (!Object.keys(data).length) return $("edit").close();
    submitChange(e.submitter || $("editForm").querySelector('[type="submit"]'), () => rpc("study_save", { p_id: editId, p_data: data }), "บันทึกแล้ว");
  });
  $("editDelete").addEventListener("click", () => {
    if (!armed) {
      $("editDelete").textContent = "กดอีกครั้งเพื่อลบ";
      armed = setTimeout(disarm, 4000);
      return;
    }
    disarm();
    submitChange($("editDelete"), () => rpc("study_delete", { p_id: editId }), "ลบแล้ว");
  });

  let matchRow = null;
  function paintMatches() {
    const term = squash($("matchSearch").value);
    const near = m => squash(m.nickname) === squash(matchRow.nickname) || (m.first_name && squash(matchRow.full_name).startsWith(squash(m.first_name)));
    const list = term
      ? board.members.filter(m => squash(m.nickname + fullName(m)).includes(term))
      : [...board.members].sort((a, b) => Number(!!near(b)) - Number(!!near(a)));
    $("matchList").replaceChildren(...list.slice(0, 8).map(m => el("li", null,
      el("div", { class: "grow" }, el("b", { text: m.nickname }), el("small", { class: "hint", text: " " + [fullName(m), m.grade].filter(Boolean).join(" · ") })),
      el("button", { type: "button", class: "mini", text: "คนนี้", "aria-label": "จับคู่กับ " + m.nickname, onclick: e => submitChange(e.currentTarget, () => rpc("study_link", { p_key: matchRow.key, p_member: m.id }), "จับคู่แล้ว") }))));
  }
  function openMatch(u) {
    matchRow = u;
    $("matchTitle").textContent = "ในชีต: " + (u.nickname || u.full_name);
    $("matchMeta").textContent = [u.full_name, u.grade, u.phone, "แท็บ" + u.tab].filter(Boolean).join(" · ");
    $("matchSearch").value = "";
    paintMatches();
    $("match").showModal();
  }
  $("matchSearch").addEventListener("input", paintMatches);
  $("matchNew").addEventListener("click", () => submitChange($("matchNew"), () => rpc("study_link", { p_key: matchRow.key, p_member: null }), "เพิ่มเข้ากลุ่มแล้ว"));

  for (const button of document.querySelectorAll("[data-close]")) button.addEventListener("click", () => button.closest("dialog").close());
  for (const button of document.querySelectorAll(".tabs [data-tab]")) button.addEventListener("click", () => {
    tab = button.dataset.tab;
    if (tab === "year") viewYear = Math.min(year, today.year);
    else if (board && board.year !== year) return reload();
    render();
    if (tab === "year" && board && board.year !== viewYear) reloadYear();
  });
  async function reloadYear() {
    const mine = ++seq;
    renderChrome();
    $("pane").replaceChildren(el("p", { class: "loading empty", text: "กำลังโหลด…" }));
    try {
      const next = await rpc("study_board", { p_year: viewYear, p_month: month });
      if (mine !== seq) return;
      board = next;
      render();
    } catch (e) {
      if (mine === seq) say(errorText(e), true);
    }
  }
  function step(delta) {
    if (tab === "year") { viewYear += delta; return reloadYear(); }
    const total = year * 12 + month - 1 + delta;
    year = Math.floor(total / 12);
    month = total % 12 + 1;
    reload();
  }
  $("prev").addEventListener("click", () => step(-1));
  $("next").addEventListener("click", () => step(1));
  $("add").addEventListener("click", () => openEdit(null));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !board || document.querySelector("dialog[open]")) return;
    if (rollChecklistPeriod()) return tab === "year" ? reloadYear() : reload();
    if (Date.now() - loadedAt < 60000) return;
    if (tab !== "year") reload(true);
  });
  reload();
  if (load()) AdminNav.seen(rpc);
})();

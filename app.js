/* 筆電借用管理 前台程式 */
(function(){
  const CFG = window.LAPTOP_CONFIG || {};
  const qs = new URLSearchParams(location.search);
  const API = qs.get("api") || CFG.API_URL || "";
  const DEMO = !API;
  const S = { free:"可借用", borrowed:"借用中", long:"長期借用", repair:"報修中", unknown:"未知" };
  const ORDER = ["free","borrowed","long","repair","unknown"];
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  /* localStorage（預覽環境不能用時改存記憶體） */
  const mem = {};
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch(e){ if (v === undefined) return mem[k] ?? null; if (v === null) delete mem[k]; else mem[k] = v; } };

  /* 日期一律用台灣時間 */
  const pad = n => String(n).padStart(2, "0");
  function today(add = 0){ const t = new Date(Date.now() + 8*3600e3 + add*864e5); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth()+1)}-${pad(t.getUTCDate())}`; }
  function termEnd(){ const t = today(), y = +t.slice(0,4), m = +t.slice(5,7);
    if (m >= 8) return `${y+1}-01-20`; if (m === 1) return `${y}-01-20`; return `${y}-06-30`; }
  const md = d => d ? `${+d.slice(5,7)}/${+d.slice(8,10)}` : "";
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const isLate = x => (x.status === "long" || x.status === "borrowed") && x.due && x.due < today();
  const natural = (a, b) => a.id.localeCompare(b.id, "zh-Hant", { numeric:true });

  let laptops = [], filter = store("ll-filter") || "all", keyword = "";
  let pass = store("ll-pass") || "", who = store("ll-who") || "";

  /* ---------- 資料存取 ---------- */
  function demoData(){
    let d; try { d = JSON.parse(store("ll-demo") || "null"); } catch(e){}
    if (!d){
      const names = ["王小明老師","701 林同學","陳美華老師","805 張同學","李大同老師","資訊組"];
      d = Array.from({length:24}, (_, i) => ({ id:`NB-${pad(i+1)}`, status:"free", borrower:"", since:"", due:"", note:"", updated:"", by:"" }));
      const set = (i, o) => Object.assign(d[i], o);
      set(1,{status:"borrowed",borrower:names[0],since:today(),due:today()});
      set(4,{status:"borrowed",borrower:names[1],since:today(-1),due:today(-1),note:"借去做專題報告"});
      set(6,{status:"long",borrower:names[2],since:today(-20),due:today(40),note:"特教班長期使用，附充電器"});
      set(9,{status:"long",borrower:names[4],since:today(-60),due:today(-3)});
      set(11,{status:"repair",note:"開不了機，12/5 送廠商，單號 A1234"});
      set(15,{status:"borrowed",borrower:names[3],since:today(),due:today(2)});
      set(19,{status:"repair",note:"鍵盤 E 鍵脫落"});
      set(13,{status:"unknown",note:"上週五後沒看到，可能在 3 樓電腦教室"});
      set(21,{status:"long",borrower:names[5],since:today(-5),due:termEnd(),note:"借給輔導室"});
      store("ll-demo", JSON.stringify(d));
    }
    return d;
  }
  function demoLog(){ try { return JSON.parse(store("ll-demolog") || "[]"); } catch(e){ return []; } }

  async function call(action, extra = {}){
    if (DEMO){
      let d = demoData(), log = demoLog();
      const now = new Date(Date.now()+8*3600e3).toISOString().slice(0,16).replace("T"," ");
      const addLog = (id, act, x) => log.push({ time:now, id, action:act, status:S[x.status]||"", borrower:x.borrower||"", since:x.since||"", due:x.due||"", note:x.note||"", by:who||"示範" });
      if (action === "save"){
        const x = extra.laptop, i = d.findIndex(o => o.id === x.id);
        if (i < 0) throw new Error("找不到這台");
        const keep = x.status === "borrowed" || x.status === "long";
        const nx = { id:x.id, status:x.status, borrower: keep ? x.borrower : "", since: keep ? x.since : "", due: keep ? x.due : "", note:x.note, updated:now, by:who };
        addLog(x.id, d[i].status !== x.status ? `${S[d[i].status]} → ${S[x.status]}` : "修改資料", nx);
        d[i] = nx;
      } else if (action === "add"){
        extra.ids.forEach(id => { if (!d.some(o => o.id === id)){ const nx = { id, status:"free", borrower:"", since:"", due:"", note:"", updated:now, by:who }; d.push(nx); addLog(id, "新增筆電", nx); } });
      } else if (action === "remove"){
        const gone = d.find(o => o.id === extra.id);
        d = d.filter(o => o.id !== extra.id); if (gone) addLog(extra.id, "刪除筆電", gone);
      } else if (action === "deleted" || action === "restore"){
        const have = new Set(d.map(o => o.id)), seen = new Set(), out = [];
        for (let i = log.length - 1; i >= 0 && out.length < 30; i--){ const l = log[i]; if (seen.has(l.id)) continue; seen.add(l.id);
          if (l.action === "刪除筆電" && !have.has(l.id)) out.push(l); }
        if (action === "deleted") return { deleted:out };
        const g = out.find(l => l.id === extra.id); if (!g) throw new Error("找不到這台的刪除紀錄（可能已經復原了）");
        const st = Object.keys(S).find(k => S[k] === g.status) || "free", keep = st === "borrowed" || st === "long";
        const nx = { id:g.id, status:st, borrower: keep ? g.borrower : "", since: keep ? (g.since || "") : "", due: keep ? g.due : "", note:g.note, updated:now, by:who };
        d.push(nx); addLog(g.id, "復原筆電", nx);
      } else if (action === "log"){
        return { log: log.filter(l => l.id === extra.id).slice(-40).reverse() };
      }
      if (action === "people"){ store("ll-people", JSON.stringify(extra.people)); }
      store("ll-demo", JSON.stringify(d)); store("ll-demolog", JSON.stringify(log.slice(-500)));
      let pp = null; try { pp = JSON.parse(store("ll-people") || "null"); } catch(e){}
      return { laptops:d, people: pp || ["王小明老師", "輔導室", "70102 王小明"] };
    }
    const r = await fetch(API, { method:"POST", body: JSON.stringify({ action, password:pass, who, ...extra }) });
    const j = await r.json();
    if (!j.ok){ const e = new Error(j.error || "連線失敗"); e.auth = j.auth === false; throw e; }
    return j;
  }

  async function refresh(quiet){
    try {
      const j = await call("list");
      laptops = (j.laptops || []).sort(natural); setPeople(j.people);
      store("ll-cache", JSON.stringify(laptops));
      render();
    } catch(e){
      if (e.auth){ logout("密碼不對或已更改，請重新登入"); return; }
      if (!quiet) toast("讀取失敗：" + e.message);
    }
  }

  /* ---------- 畫面 ---------- */
  function render(){
    const count = { all:laptops.length, overdue:laptops.filter(isLate).length };
    ORDER.forEach(s => count[s] = laptops.filter(x => x.status === s).length);
    const chips = [["all","全部"], ...ORDER.map(s => [s, S[s]])];
    if (count.overdue) chips.push(["overdue","⚠ 已逾期"]);
    if (filter === "overdue" && !count.overdue) filter = "all";
    $("#bar").innerHTML = chips.map(([k, t]) =>
      `<button class="chip ${filter===k?"on":""}" data-f="${k}"><i class="dot"></i><span>${t}</span><b>${count[k]}</b></button>`).join("")
      + `<input class="search" id="q" type="search" placeholder="🔍 找編號或借用人" value="${esc(keyword)}">`;
    $("#q").oninput = e => { keyword = e.target.value.trim(); drawGrid(); };
    drawGrid(); drawSide();
  }

  function drawGrid(){
    const k = keyword.toLowerCase();
    const list = laptops.filter(x =>
      (filter === "all" || (filter === "overdue" ? isLate(x) : x.status === filter)) &&
      (!k || [x.id, x.borrower, x.note].some(v => String(v).toLowerCase().includes(k))));
    if (!laptops.length){
      $("#grid").innerHTML = `<div class="empty-all">還沒有任何筆電。<br><br><button class="btn primary" onclick="document.getElementById('btnManage').click()">＋ 新增筆電</button></div>`;
      return;
    }
    $("#grid").innerHTML = list.length ? list.map(card).join("") : `<div class="empty-all">沒有符合的筆電</div>`;
  }

  function card(x){
    let person = "", meta = "";
    if (x.status === "free"){ person = `<span style="color:var(--free)">在櫃上</span>`; }
    if (x.status === "unknown"){ person = `<span style="color:var(--unknown)">❓ 位置不明</span>`; meta = x.updated ? `登記 ${md(x.updated.slice(0,10))}` : ""; }
    if (x.status === "repair"){ person = `<span style="color:var(--repair)">🔧 維修中</span>`; meta = x.updated ? `登記 ${md(x.updated.slice(0,10))}` : ""; }
    if (x.status === "borrowed" || x.status === "long"){
      person = `👤 ${esc(x.borrower || "（未填借用人）")}`;
      if (isLate(x)) meta = `<div class="meta late">⚠ 逾期 ${daysBetween(x.due, today())} 天（應 ${md(x.due)} 還）</div>`;
      else if (x.due) meta = x.due === today() ? `今天歸還` : `預計 ${md(x.due)} 歸還`;
      else meta = (x.since ? `${md(x.since)} 借出・` : "") + "歸還日未定";
    }
    if (meta && !meta.startsWith("<div")) meta = `<div class="meta">${meta}</div>`;
    const note = x.note ? `<div class="note">📝 ${esc(x.note)}</div>` : `<div class="note empty">＋ 備註</div>`;
    return `<button class="pc ${x.status}" data-id="${esc(x.id)}">
      <div class="top"><span class="num">${esc(x.id)}</span><span class="tag">${S[x.status]}</span></div>
      <div class="person">${person}</div>${meta}${note}</button>`;
  }

  /* ---------- 編輯單台 ---------- */
  let cur = null, curStatus = "free";
  function openEdit(id){
    cur = laptops.find(x => x.id === id); if (!cur) return;
    $("#eId").textContent = cur.id;
    $("#eBorrower").value = cur.borrower; $("#eSince").value = cur.since; $("#eDue").value = cur.due;
    $("#eNote").value = cur.note; $("#eErr").textContent = "";
    setStatus(cur.status);
    const h = $("#eHist"); h.open = false; h.querySelector("ul").innerHTML = "";
    show("#mEdit");
  }
  function setStatus(s){
    curStatus = s;
    document.querySelectorAll("#eSt button").forEach(b => b.classList.toggle("on", b.dataset.s === s));
    const people = s === "borrowed" || s === "long";
    $("#ePeople").hidden = !people;
    $("#eReturn").hidden = !people;
    $("#eDueLbl").textContent = "預計歸還（不確定可不填）";
    if (people && !$("#eSince").value) $("#eSince").value = today();
    $("#eNote").placeholder = s === "repair" ? "請寫故障情形、送修日期或單號…" : s === "unknown" ? "例：最後看到在哪裡、誰可能知道…" : "例：螢幕有刮痕、附充電器、送修單號 A123…";
  }
  async function saveEdit(status){
    status = status || curStatus;
    const x = { id:cur.id, status, borrower:$("#eBorrower").value.trim(), since:$("#eSince").value, due:$("#eDue").value, note:$("#eNote").value.trim() };
    if (status === "borrowed" || status === "long"){
      if (!x.borrower) return err("#eErr", "請填借用人");
      if (x.due && x.since && x.due < x.since) return err("#eErr", "歸還日期比借出日期還早");
    }
    const btn = $("#eSave"); btn.disabled = true; btn.textContent = "儲存中…";
    try {
      const j = await call("save", { laptop:x });
      laptops = (j.laptops || []).sort(natural); render();
      hide("#mEdit"); toast(`${x.id} 已存成「${S[status]}」`);
    } catch(e){ if (e.auth) return logout("密碼不對或已更改，請重新登入"); err("#eErr", e.message); }
    finally { btn.disabled = false; btn.textContent = "儲存"; }
  }
  async function loadHist(){
    const ul = $("#eHist ul"); ul.innerHTML = "<li>讀取中…</li>";
    try {
      const j = await call("log", { id:cur.id });
      ul.innerHTML = (j.log || []).map(l => `<li><b>${esc(l.action)}</b>${l.borrower ? "：" + esc(l.borrower) : ""}${l.due ? `（預計 ${md(l.due)}）` : ""}<br><small>${esc(l.time)}${l.by && l.by !== "未署名" ? "・" + esc(l.by) : ""}${l.note ? "・" + esc(l.note) : ""}</small></li>`).join("") || "<li>還沒有紀錄</li>";
    } catch(e){ ul.innerHTML = `<li>${esc(e.message)}</li>`; }
  }

  /* ---------- 管理筆電 ---------- */
  function openManage(){
    $("#mErr").textContent = ""; drawManageList(); loadDeleted(); show("#mManage");
  }
  async function loadDeleted(){
    const box = $("#mDeleted"); box.innerHTML = `<span class="hint">讀取中…</span>`;
    try {
      const j = await call("deleted");
      const list = j.deleted || [];
      box.innerHTML = list.length ? list.map(l => `<div class="drow"><div><b>${esc(l.id)}</b> <small>${esc(l.status || "")}${l.borrower ? "・" + esc(l.borrower) : ""}${l.note ? "・📝" + esc(l.note) : ""}</small><br><small>${esc(l.time)} 刪除</small></div><button class="btn" data-restore="${esc(l.id)}">↩ 復原</button></div>`).join("")
        : `<span class="hint">最近沒有刪除的筆電</span>`;
    } catch(e){ box.innerHTML = `<span class="hint">${/不認得/.test(e.message) ? "後台還是舊版，請到 Apps Script 更新並重新部署（新版本）後才能復原。" : esc(e.message)}</span>`; }
  }
  async function restoreOne(b){
    b.disabled = true; b.textContent = "復原中…";
    try {
      const j = await call("restore", { id:b.dataset.restore });
      laptops = (j.laptops || []).sort(natural); render(); drawManageList(); loadDeleted();
      toast(`${b.dataset.restore} 已復原`);
    } catch(e){ err("#mErr", e.message); b.disabled = false; b.textContent = "↩ 復原"; }
  }
  function drawManageList(){
    $("#mList").innerHTML = laptops.map(x => `<button data-del="${esc(x.id)}">${esc(x.id)}</button>`).join("") || `<span class="hint">目前沒有筆電</span>`;
  }
  async function addBatch(){
    let ids = $("#mIds").value.split(/[,，、\n]+/).map(s => s.trim()).filter(Boolean);
    if (!ids.length){
      const pre = $("#mPre").value.trim(), a = parseInt($("#mFrom").value, 10), b = parseInt($("#mTo").value, 10);
      if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return err("#mErr", "請填正確的編號範圍");
      if (b - a > 300) return err("#mErr", "一次最多新增 300 台");
      const w = Math.max(2, String(b).length);
      for (let i = a; i <= b; i++) ids.push(pre + String(i).padStart(w, "0"));
    }
    try {
      const before = laptops.length;
      const j = await call("add", { ids });
      laptops = (j.laptops || []).sort(natural); render(); drawManageList();
      $("#mIds").value = "";
      toast(`新增了 ${laptops.length - before} 台`);
    } catch(e){ err("#mErr", e.message); }
  }
  async function delOne(b){
    if (!b.dataset.sure){ document.querySelectorAll("#mList [data-sure]").forEach(o => { delete o.dataset.sure; o.textContent = o.dataset.del; o.style.cssText = ""; });
      b.dataset.sure = 1; b.textContent = `再點一次刪除 ${b.dataset.del}`; b.style.cssText = "background:#dc2626;color:#fff;border-color:#dc2626"; return; }
    try {
      const j = await call("remove", { id:b.dataset.del });
      laptops = (j.laptops || []).sort(natural); render(); drawManageList(); loadDeleted(); toast(`已刪除 ${b.dataset.del}，可以在下方「最近刪除」復原`);
    } catch(e){ err("#mErr", e.message); }
  }

  /* ---------- 常用借用人（右側清單，點一下複製） ---------- */
  let people = null, editPeople = false;
  function setPeople(p){ people = Array.isArray(p) ? p : null; if (people) store("ll-pcache", JSON.stringify(people)); }
  try { people = JSON.parse(store("ll-pcache") || "null"); } catch(e){}
  function drawSide(){
    const box = $("#side");
    if (!people){ box.innerHTML = `<h4>👥 常用借用人</h4><p class="hint">後台還是舊版，請更新 Apps Script 並重新部署（新版本）後才能使用。</p>`; return; }
    box.innerHTML = `<div class="sidehd"><h4>👥 常用借用人</h4><button class="lnk" id="pEdit">${editPeople ? "完成" : "✏️ 編輯"}</button></div>
      <p class="hint">${editPeople ? "點名字複製，按 × 移除，下面輸入名字新增" : "點名字就複製"}</p>
      <div class="plist">${people.map((n, i) => `<button class="pp" data-copy="${esc(n)}">${esc(n)}${editPeople ? `<span class="px" data-pdel="${i}">×</span>` : ""}</button>`).join("") || `<span class="hint">還沒有常用借用人</span>`}</div>
      ${editPeople ? `<div class="padd"><input class="in" id="pNew" placeholder="例：70102 王小明"><button class="btn primary" id="pAdd">＋</button></div>` : ""}`;
    $("#pEdit").onclick = () => { editPeople = !editPeople; drawSide(); };
    if (editPeople){
      const add = () => { const v = $("#pNew").value.trim(); if (!v) return; if (!people.includes(v)) savePeople([...people, v]); else $("#pNew").value = ""; };
      $("#pAdd").onclick = add; $("#pNew").onkeydown = e => { if (e.key === "Enter") add(); }; $("#pNew").focus();
    }
    drawPeopleChips();
  }
  function drawPeopleChips(){
    $("#ePeopleChips").innerHTML = people && people.length ? `<span class="hint">常用：</span>` + people.map(n => `<button data-fill="${esc(n)}">${esc(n)}</button>`).join("") : "";
  }
  async function savePeople(list){
    const old = people; people = list; drawSide();
    try { const j = await call("people", { people:list }); setPeople(j.people); drawSide(); }
    catch(e){ people = old; drawSide(); toast("儲存失敗：" + e.message); }
  }
  async function copyText(t){
    let ok = false;
    try { if (navigator.clipboard && window.isSecureContext){ await navigator.clipboard.writeText(t); ok = true; } } catch(e){}
    if (!ok){
      const a = document.createElement("textarea"); a.value = t; a.setAttribute("readonly", ""); a.style.cssText = "position:fixed;top:0;left:0;opacity:0";
      document.body.appendChild(a); a.select(); a.setSelectionRange(0, t.length);
      try { ok = document.execCommand("copy"); } catch(_){}
      a.remove();
    }
    toast(ok ? `已複製：${t}` : `複製失敗，請手動選取：${t}`);
  }

  /* ---------- 登入 ---------- */
  async function login(){
    pass = $("#lgPass").value;
    if (!pass) return err("#lgErr", "請輸入密碼");
    const b = $("#lgGo"); b.disabled = true; b.textContent = "登入中…";
    try {
      const j = await call("list");
      store("ll-pass", pass);
      laptops = (j.laptops || []).sort(natural); setPeople(j.people);
      enter();
    } catch(e){ err("#lgErr", e.message); }
    finally { b.disabled = false; b.textContent = "登入"; }
  }
  function logout(msg){
    store("ll-pass", null); pass = "";
    $("#app").hidden = true; $("#btnManage").hidden = $("#btnLogout").hidden = true; $("#who").textContent = "";
    $("#loginBox").hidden = false; $("#lgPass").value = "";
    $("#lgErr").textContent = msg || "";
  }
  function enter(){
    $("#loginBox").hidden = true; $("#app").hidden = false;
    $("#btnManage").hidden = false; $("#btnLogout").hidden = DEMO;
    $("#who").textContent = "";
    render();
  }

  /* ---------- 小工具 ---------- */
  function show(s){ $(s).classList.add("show"); }
  function hide(s){ $(s).classList.remove("show"); }
  function err(s, m){ $(s).textContent = m; }
  let tt; function toast(m){ const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), 2200); }

  /* 瀏覽次數：跟 seer-q-gallery 一樣的免費計數服務，失敗就不顯示 */
  async function countViews(){
    if (!/^https?:/.test(location.protocol) || /claude|anthropic/.test(location.hostname)) return;
    const NS = "ericson1617-laptop-loan", KEY = "visits";
    const counters = [
      () => fetch(`https://abacus.jasoncameron.dev/hit/${NS}/${KEY}`).then(r=>r.json()).then(d=>d.value),
      () => fetch(`https://api.counterapi.dev/v1/${NS}/${KEY}/up`).then(r=>r.json()).then(d=>d.count),
    ];
    for (const hit of counters){
      try { const n = await hit(); if (Number.isFinite(n)) return;  /* 只在背景計數，不顯示（使用者 2026-12-08 要求） */ } catch(e){}
    }
  }

  /* ---------- 事件 ---------- */
  document.addEventListener("click", e => {
    const t = e.target;
    const chip = t.closest(".chip"); if (chip){ filter = chip.dataset.f; store("ll-filter", filter); render(); return; }
    const pc = t.closest(".pc"); if (pc){ openEdit(pc.dataset.id); return; }
    if (t.closest("[data-close]") || t.classList.contains("mask")){ t.closest(".mask").classList.remove("show"); return; }
    const sb = t.closest("#eSt button"); if (sb){ setStatus(sb.dataset.s); return; }
    const q = t.closest("#eQuick button");
    if (q){ $("#eDue").value = q.dataset.none !== undefined ? "" : q.dataset.term !== undefined ? termEnd() : today(+q.dataset.d); return; }
    const del = t.closest("[data-del]"); if (del){ delOne(del); return; }
    const rs = t.closest("[data-restore]"); if (rs){ restoreOne(rs); return; }
    const pd = t.closest("[data-pdel]"); if (pd){ savePeople(people.filter((_, i) => i !== +pd.dataset.pdel)); return; }
    const cp = t.closest("[data-copy]"); if (cp){ copyText(cp.dataset.copy); return; }
    const fl = t.closest("[data-fill]"); if (fl){ $("#eBorrower").value = fl.dataset.fill; return; }
  });
  $("#eSave").onclick = () => saveEdit();
  $("#eReturn").onclick = () => {
    $("#cId").textContent = cur.id;
    const b = $("#eBorrower").value.trim();
    $("#cWho").textContent = b ? `借用人：${b}` : "";
    show("#mConfirm");
  };
  $("#cOk").onclick = () => { hide("#mConfirm"); $("#eBorrower").value = ""; $("#eSince").value = ""; $("#eDue").value = ""; saveEdit("free"); };
  $("#eHist").addEventListener("toggle", e => { if (e.target.open) loadHist(); });
  $("#btnManage").onclick = openManage;
  $("#btnLogout").onclick = () => logout();
  $("#mAdd").onclick = addBatch;
  $("#lgGo").onclick = login;
  $("#lgPass").onkeydown = e => { if (e.key === "Enter") login(); };
  document.addEventListener("keydown", e => { if (e.key === "Escape"){ const m = [...document.querySelectorAll(".mask.show")].pop(); if (m) m.classList.remove("show"); } });

  /* ---------- 開始 ---------- */
  if (CFG.TITLE){ $("#title").textContent = CFG.TITLE; document.title = CFG.TITLE; }
  if (DEMO){
    $("#notice").innerHTML = `<div class="notice">🧪 示範模式：資料只存在這台電腦的瀏覽器，換電腦就看不到。接上 Google 試算表後，大家看到的就會是同一份。</div>`;
    who = who || "示範"; laptops = demoData().sort(natural); call("list").then(j => { setPeople(j.people); drawSide(); }); enter();
  } else if (pass){
    try { laptops = JSON.parse(store("ll-cache") || "[]"); } catch(e){}
    enter(); refresh();
  } else {
    logout();
  }
  /* 每 30 秒自動更新（別人改了這裡也會跟上） */
  setInterval(() => { if (!DEMO && pass && !document.hidden && !document.querySelector(".mask.show")) refresh(true); }, 30000);
  document.addEventListener("visibilitychange", () => { if (!DEMO && pass && !document.hidden) refresh(true); });
  countViews();
})();

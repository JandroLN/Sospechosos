/* Sospechosos · app de partidas de misterio en vivo
   Rutas:  #            inicio (unirse u organizar)
           #CODIGO      partida como jugador (y mando del anfitrión si este móvil la creó)
           #mesa/CODIGO vista de mesa para la tablet del anfitrión                         */
(() => {
"use strict";
const CFG = window.COUA_CONFIG || {};
const PHASES = ["Antes de empezar", "La Escena", "Dossier y presentaciones", "La Cinta", "Acto Primero", "Acto Segundo", "Acto Tercero", "Acto Cuarto", "Acusaciones", "Soluciones"];
const ACTN = ["", "Primero", "Segundo", "Tercero", "Cuarto"];
const POLL_MS = 2000;
const ERR = {
  partida_no_existe: "No hay ninguna partida con ese código.",
  personaje_cogido: "Ese personaje ya lo ha cogido otra persona.",
  ya_empezada: "La partida ya ha empezado: los papeles están fijados.",
  no_eres_anfitrion: "Este dispositivo no es el del anfitrión.",
  fuera_de_plazo: "Ahora no se pueden hacer acusaciones.",
  pista_sellada: "Esa pista todavía está sellada.",
  sin_personaje: "Primero elige tu personaje.",
  caso_no_existe: "Ese caso no está instalado en la base de datos.",
  contrasena_mala: "Contraseña incorrecta.",
  sin_contrasena: "Todavía no hay contraseña de organizador: ejecuta 04-contrasena.sql en Supabase.",
  no_eres_organizador: "La contraseña de organizador ha cambiado: vuelve a escribirla."
};

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LS = {
  get(k, d = null) { try { const v = localStorage.getItem("coua." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { v == null ? localStorage.removeItem("coua." + k) : localStorage.setItem("coua." + k, JSON.stringify(v)); } catch (e) {} }
};
let token = LS.get("token");
if (!token) { token = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join(""); LS.set("token", token); }

/* ---------- Supabase (API REST, sin librerías) ---------- */
const configured = CFG.url && /^(https:\/\/|http:\/\/localhost)/.test(CFG.url) && CFG.key && !/PEGA_AQUI/.test(CFG.key);
const API = configured ? CFG.url.replace(/\/+$/, "") : "";
function headers(extra = {}) {
  const h = { apikey: CFG.key, ...extra };
  if (/^eyJ/.test(CFG.key)) h.Authorization = "Bearer " + CFG.key;
  return h;
}
async function rpc(fn, args = {}) {
  let r;
  try { r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: "POST", headers: headers({ "Content-Type": "application/json" }), body: JSON.stringify(args) }); }
  catch (e) { throw new Error("Sin conexión. Comprueba la red del móvil."); }
  const j = await r.json().catch(() => null);
  if (!r.ok) { const m = (j && (j.message || j.msg)) || ("Error " + r.status); throw new Error(ERR[m] || m); }
  return j;
}
async function uploadAudio(file, code, folder) {
  const ext = (file.name.split(".").pop() || "mp3").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "mp3";
  const name = `${folder}/${code}-${Date.now()}.${ext}`;
  const r = await fetch(`${API}/storage/v1/object/cintas/${name}`, { method: "POST", headers: headers({ "Content-Type": file.type || "audio/mpeg" }), body: file });
  if (!r.ok) { const j = await r.json().catch(() => null); throw new Error((j && (j.message || j.error)) || "No se ha podido subir el audio."); }
  return `${API}/storage/v1/object/public/cintas/${name}`;
}

/* ---------- utilidades de pantalla ---------- */
let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3200); }
function blocks(list, opt = {}) {
  return (list || []).map(b => {
    if (b[0] === "hr") return '<div class="orn" aria-hidden="true">◆</div>';
    if (b[0] === "h") return `<h3><span class="n">${esc(b[1])}.</span> ${esc(b[2])}${b[3] ? ` <em>(${esc(b[3])})</em>` : ""}</h3>`;
    if (b[0] === "li") return `<p class="li"><b>${esc(b[1])}.</b>${esc(b[2])}</p>`;
    if (opt.stage) return b[1].split(/(\([^)]*\))|(?<![A-ZÁÉÍÓÚÑ])\s(?=[A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ ]{3,}:)/).filter(x => x && x.trim()).map(x => x.startsWith("(") ? `<p class="stage">${esc(x)}</p>` : `<p>${esc(x.trim())}</p>`).join("");
    return `<p>${esc(b[1])}</p>`;
  }).join("");
}
const sheet = (title, by, body, foot = "") => `<article class="sheet"><h2>${title}</h2>${by ? `<div class="byline">${by}</div>` : ""}<div class="orn" aria-hidden="true">◆</div>${body}${foot ? `<p class="foot">${foot}</p>` : ""}</article>`;
const EMBLEMS = {
  snowglobe: `<svg class="emb" viewBox="0 0 112 128" role="img" aria-label="Emblema del caso"><defs><radialGradient id="gl" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".6" stop-color="#cfe2e6" stop-opacity=".18"/><stop offset="1" stop-color="#9fbcc2" stop-opacity=".35"/></radialGradient><linearGradient id="br" x1="0" x2="1"><stop offset="0" stop-color="#7c5c22"/><stop offset=".45" stop-color="#e2bf6e"/><stop offset="1" stop-color="#6d4f1c"/></linearGradient></defs><ellipse cx="56" cy="122" rx="44" ry="5" fill="#000" opacity=".3"/><circle cx="56" cy="52" r="44" fill="#0f241d"/><path d="M40 78 l16-28 16 28z" fill="#2e6b4f"/><path d="M45 66 l11-20 11 20z" fill="#3d8a65"/><rect x="53" y="78" width="6" height="7" fill="#5a3a1c"/><path d="M30 86 q26 -10 52 0 v6 h-52z" fill="#e9eef0"/><g fill="#fff"><circle cx="30" cy="40" r="1.6"/><circle cx="72" cy="30" r="1.4"/><circle cx="80" cy="58" r="1.8"/><circle cx="38" cy="62" r="1.2"/><circle cx="62" cy="40" r="1.1"/><circle cx="48" cy="28" r="1.5"/></g><circle cx="56" cy="52" r="44" fill="url(#gl)" stroke="#e8dcc0" stroke-opacity=".6" stroke-width="1.5"/><path d="M60 9 l6 14 -9 6 8 10 -6 9" fill="none" stroke="#fff" stroke-width="1.4" opacity=".85"/><path d="M22 94 h68 l8 22 h-84z" fill="url(#br)"/><rect x="14" y="112" width="84" height="8" rx="2" fill="#5e4418"/><path d="M50 104 l6 -5 6 5 -6 5z" fill="#8f1d21"/></svg>`,
  sanatorio: `<svg class="emb" viewBox="0 0 112 128" role="img" aria-label="Emblema del caso"><ellipse cx="56" cy="122" rx="46" ry="5" fill="#000" opacity=".3"/><circle cx="80" cy="26" r="14" fill="#e9e4d4"/><circle cx="86" cy="22" r="12" fill="var(--dark)"/><path d="M10 116 V62 h22 V44 l24 -16 24 16 v18 h22 v54z" fill="#0c1424" stroke="#9fb3d1" stroke-opacity=".5"/><path d="M56 28 v-12 M50 20 h12" stroke="#9fb3d1" stroke-width="2"/><g fill="#26344d"><rect x="16" y="70" width="8" height="10"/><rect x="16" y="88" width="8" height="10"/><rect x="88" y="70" width="8" height="10"/><rect x="88" y="88" width="8" height="10"/><rect x="40" y="54" width="8" height="10"/><rect x="64" y="70" width="8" height="10"/><rect x="40" y="88" width="8" height="10"/></g><rect x="64" y="54" width="8" height="10" fill="#e2bf6e"/><rect x="40" y="70" width="8" height="10" fill="#e2bf6e" opacity=".55"/><path d="M50 116 v-16 a6 6 0 0 1 12 0 v16z" fill="#05080f"/><path d="M52 112 l4 -6 4 6 -4 6z" fill="var(--accent)"/></svg>`,
  app: `<svg class="emb" viewBox="0 0 112 128" role="img" aria-label="Sospechosos"><ellipse cx="56" cy="122" rx="40" ry="5" fill="#000" opacity=".3"/><circle cx="48" cy="50" r="32" fill="none" stroke="#e2bf6e" stroke-width="9"/><circle cx="48" cy="50" r="27" fill="#fff" opacity=".12"/><path d="M71 74 l26 30" stroke="#e2bf6e" stroke-width="13" stroke-linecap="round"/><path d="M48 34 l12 16 -12 16 -12 -16z" fill="#c0392b"/></svg>`
};
function sky(kind) {
  let h = "";
  if (kind === "snow") for (let i = 0; i < 46; i++) h += `<circle cx="${(i * 97) % 100}%" cy="${(i * 53) % 100}%" r="${0.6 + (i % 4) * 0.5}" fill="#fff"/>`;
  else if (kind === "rain") for (let i = 0; i < 60; i++) { const x = (i * 97) % 100, y = (i * 53) % 100; h += `<line x1="${x}%" y1="${y}%" x2="${x - 0.8}%" y2="${y + 7}%" stroke="#bcd0ee" stroke-width="1"/>`; }
  else return "";
  return `<svg class="snow" aria-hidden="true">${h}</svg>`;
}
function applyTheme(c) {
  const t = (c && c.theme) || {};
  document.documentElement.style.setProperty("--dark", t.dark || "#173329");
  document.documentElement.style.setProperty("--accent", t.accent || "#8f1d21");
  document.querySelector('meta[name=theme-color]').setAttribute("content", t.dark || "#173329");
}
function header({ kicker, title, who = "", status = "", emblem = "app", small = false, flakes = "" }) {
  $("#top").className = "top" + (small ? " small" : "");
  $("#top").innerHTML = sky(flakes) + `<div class="in">${EMBLEMS[emblem] || EMBLEMS.app}<div><div class="k">${kicker}</div><h1>${title}</h1>${who ? `<div class="who">${who}</div>` : ""}</div></div>${status ? `<div class="status">${status}</div>` : ""}`;
}
const caseCache = {};
async function loadCase(id) {
  if (!caseCache[id]) {
    const r = await fetch(`cases/${encodeURIComponent(id)}/case.json`, { cache: "no-cache" });
    if (!r.ok) throw new Error("No se encuentra el caso «" + id + "» en la app.");
    caseCache[id] = await r.json();
  }
  return caseCache[id];
}
function shareLink(code) { return location.href.split("#")[0] + "#" + code; }
async function copy(text) { try { await navigator.clipboard.writeText(text); toast("Copiado."); } catch (e) { toast("No se ha podido copiar: mantén pulsado el enlace."); } }

/* ---------- enrutado ---------- */
let stop = () => {};
function route() {
  stop(); stop = () => {};
  document.body.classList.remove("mesa");
  $("#host").innerHTML = ""; $("#tabsNav").hidden = true;
  if (!configured) return vSetup();
  const h = decodeURIComponent(location.hash.slice(1));
  let m;
  if ((m = h.match(/^mesa\/([A-Za-z]{5})(?:\/([a-f0-9]{32}))?$/))) {
    const code = m[1].toUpperCase();
    if (m[2]) { const hosts = LS.get("hosts", {}); hosts[code] = m[2]; LS.set("hosts", hosts); history.replaceState(null, "", "#mesa/" + code); }
    return startMesa(code);
  }
  if ((m = h.match(/^([A-Za-z]{5})$/))) return startGame(m[1].toUpperCase());
  return vHome();
}
window.addEventListener("hashchange", route);

/* ---------- sin configurar ---------- */
function vSetup() {
  applyTheme(null);
  header({ kicker: "Misterios para jugar en casa", title: "Sospechosos" });
  $("#main").innerHTML = sheet("Falta un paso", "", `<p>La app todavía no sabe a qué base de datos conectarse. Abre el archivo <b>config.js</b>, pega la dirección y la clave pública de tu proyecto de Supabase y vuelve a subirlo.</p><p class="sub">Los pasos completos están en la guía de instalación (GUIA.md).</p>`);
}

/* ---------- inicio ---------- */
async function vHome() {
  applyTheme(null);
  header({ kicker: "Misterios para jugar en casa", title: "Sospechosos", who: "Todos los invitados son sospechosos. Nadie sabe quién lo hizo. Ni siquiera el asesino." });
  let cases = [];
  try { cases = await (await fetch("cases/index.json", { cache: "no-cache" })).json(); } catch (e) {}
  const recent = LS.get("recent", []).slice(0, 4);
  const org = LS.get("org");
  const hosts = LS.get("hosts", {});
  $("#main").innerHTML = `<div class="home">
    ${sheet("Unirme a una partida", "", `<form id="joinForm"><label for="codeIn">Código de la partida</label><input id="codeIn" class="codein" maxlength="5" autocomplete="off" autocapitalize="characters" inputmode="latin" placeholder="ABCDE" required><div class="row"><button class="btn main" type="submit">Entrar</button></div></form>
      <p class="sub">Te lo da quien organiza. Si te han mandado un enlace, ábrelo y entrarás directamente.</p>`)}
    ${sheet("Organizar una partida", "", !cases.length ? `<p class="warn">No hay casos instalados en la app.</p>`
      : !org ? `<form id="orgForm"><label for="orgPass">Contraseña de organizador</label><input id="orgPass" type="password" autocomplete="current-password" required>
          <div class="row"><button class="btn main" type="submit">Entrar como organizador</button></div></form><p class="sub">Sólo hace falta para crear partidas. Este móvil la recordará.</p>`
      : `<label for="caseSel">Caso</label><select id="caseSel">${cases.map(c => `<option value="${esc(c.id)}">${esc(c.title)} · ${esc(c.players)} jugadores</option>`).join("")}</select>
      <div class="row"><button class="btn main" id="create">Crear partida</button><button class="btn small" id="orgOut" type="button">Olvidar la contraseña aquí</button></div><p class="sub">Este móvil será el del anfitrión: tendrá el mando para pasar de acto. Tú también juegas: el mando no enseña nada de los manuales ni de las soluciones.</p>`)}
    ${recent.length ? sheet("Tus partidas", "", recent.map(r => `<div class="row"><a class="btn" href="#${esc(r.code)}">${esc(r.code)} · ${esc(r.title || "")}${hosts[r.code] ? " · anfitrión" : ""}</a>${hosts[r.code] ? `<a class="btn small" href="#mesa/${esc(r.code)}">Vista de mesa</a>` : ""}</div>`).join("")) : ""}
  </div>`;
  $("#joinForm").addEventListener("submit", e => { e.preventDefault(); const c = $("#codeIn").value.trim().toUpperCase(); if (/^[A-Z]{5}$/.test(c)) location.hash = c; else toast("El código tiene cinco letras."); });
  const of = $("#orgForm");
  if (of) of.addEventListener("submit", async e => {
    e.preventDefault();
    const b = of.querySelector("button"); b.disabled = true;
    try { LS.set("org", await rpc("organizer_login", { p_pass: $("#orgPass").value })); vHome(); }
    catch (err) { toast(err.message); b.disabled = false; }
  });
  const oo = $("#orgOut");
  if (oo) oo.addEventListener("click", () => { LS.set("org", null); vHome(); });
  const cb = $("#create");
  if (cb) cb.addEventListener("click", async () => {
    cb.disabled = true;
    try {
      const id = $("#caseSel").value;
      let g;
      try { g = await rpc("create_game", { p_case: id, p_org: org.org_key }); }
      catch (err) { if (/contraseña de organizador/.test(err.message)) { LS.set("org", null); vHome(); } throw err; }
      const h = LS.get("hosts", {}); h[g.code] = g.host_key; LS.set("hosts", h);
      const audio = LS.get("audio", {})[id];
      if (audio) { try { await rpc("host_set_audio", { p_code: g.code, p_key: g.host_key, p_url: audio }); } catch (e) {} }
      location.hash = g.code;
    } catch (e) { toast(e.message); cb.disabled = false; }
  });
}
function remember(code, title) {
  const r = LS.get("recent", []).filter(x => x.code !== code);
  r.unshift({ code, title }); LS.set("recent", r.slice(0, 8));
}

/* ---------- partida (jugador) ---------- */
function startGame(code) {
  const S = { code, st: null, cs: null, manual: null, manualKey: "", view: null, seenPhase: -1, clueImg: {}, sols: null, solKey: "", editing: false, busy: false,
              opened: new Set(LS.get("opened." + code, [])), hostKey: LS.get("hosts", {})[code] || null, tapeLocal: "" };
  let alive = true, timer = null;
  stop = () => { alive = false; clearTimeout(timer); try { speechSynthesis.cancel(); } catch (e) {} };
  header({ kicker: "Misterios para jugar en casa", title: "Entrando en la partida…" });
  $("#main").innerHTML = '<p class="loading">Conectando…</p>';

  async function poll() {
    if (!alive) return;
    try {
      const st = await rpc("game_state", { p_code: code, p_token: token, p_key: S.hostKey });
      if (!alive) return;
      if (!S.cs) { S.cs = await loadCase(st.case_id); applyTheme(S.cs); remember(code, S.cs.title); }
      const changed = JSON.stringify(st) !== JSON.stringify(S.st);
      S.st = st;
      const mk = st.me ? st.me.ch + ":" + st.phase : "";
      if (mk !== S.manualKey) { S.manualKey = mk; S.manual = st.me ? await rpc("get_manual", { p_code: code, p_token: token }) : null; }
      const sk = st.phase >= 9 ? String(st.sol) : "";
      if (sk !== S.solKey) { S.solKey = sk; S.sols = sk ? await rpc("get_solutions", { p_code: code }) : null; }
      if (changed && !S.busy) render();
    } catch (e) {
      if (!alive) return;
      if (/No hay ninguna partida/.test(e.message)) { $("#main").innerHTML = sheet("Partida no encontrada", "", `<p>No hay ninguna partida con el código <b>${esc(code)}</b>. Revisa las letras o pide el enlace a quien organiza.</p><div class="row"><a class="btn" href="#">Volver al inicio</a></div>`); return; }
      toast(e.message);
    }
    timer = setTimeout(poll, document.hidden ? POLL_MS * 3 : POLL_MS);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && alive) { clearTimeout(timer); poll(); } });

  const isHost = () => !!S.hostKey;
  function sections() {
    const p = S.st.phase, me = S.st.me, s = [];
    s.push(["papel", me ? "Tu papel" : "Elige papel"], ["reglas", "Reglas"]);
    if (p >= 1) s.push(["escena", "La Escena"], ["informe", "Informe y plano"]);
    if (p >= 2 && me) s.push(["dossier", "Tu dossier"]);
    if (p >= 3) s.push(["cinta", "La Cinta"]);
    for (let a = 1; a <= 4; a++) if (p >= a + 3 && me) s.push(["acto" + a, "Acto " + ACTN[a]]);
    if (p >= 4) s.push(["pistas", "Pistas a la vista"]);
    if (p >= 7 && me) s.push(["acusacion", "Acusación"]);
    if (p >= 9) s.push(["soluciones", "Soluciones"]);
    return s;
  }
  function defaultView() {
    const p = S.st.phase;
    if (!S.st.me) return "papel";
    return ["reglas", "escena", "dossier", "cinta", "acto1", "acto2", "acto3", "acto4", "acusacion", "soluciones"][p];
  }

  function vPapel() {
    const taken = {}; for (const pl of S.st.players) taken[pl.ch] = pl;
    const me = S.st.me, locked = me && S.st.phase >= 2;
    const cards = S.cs.order.map(c => {
      const d = S.cs.cast[c], by = taken[c], mine = me && me.ch === c;
      return `<button class="cc" data-pick="${esc(c)}" aria-pressed="${!!mine}" ${(by && !mine) || locked ? "disabled" : ""}><b>${esc(d.fullname)}</b><span>${esc(d.sub)}</span>${mine ? "<i>Tu papel</i>" : by ? `<i>Lo juega ${esc(by.name || "otra persona")}</i>` : ""}</button>`;
    }).join("");
    const name = (me && me.name) || LS.get("name", "");
    return sheet("Tu papel", `${S.cs.order.length} sospechosos · todos con algo que esconder`,
      (me ? `<p>Juegas como <b>${esc(S.cs.cast[me.ch].fullname)}</b>. Tu manual se irá abriendo cuando el anfitrión dé paso a cada parte. No enseñes la pantalla a nadie.</p>`
          : `<p>Escribe tu nombre y escoge tu personaje. Los papeles ya cogidos aparecen bloqueados.</p>`)
      + `<label for="nameIn">Tu nombre</label><input id="nameIn" maxlength="40" value="${esc(name)}" placeholder="Para que el resto sepa quién eres" ${locked ? "disabled" : ""}>`
      + `<div class="cards">${cards}</div>`
      + (locked ? `<p class="sub">La partida ya ha empezado: tu papel queda fijado.</p>` : me ? `<div class="row"><button class="btn small" id="release">Dejar este papel</button></div>` : ""));
  }
  function vReglas() { return sheet("Reglas del Juego", "Manual de Pistas del Jugador", blocks(S.cs.reglas)); }
  function vEscena() { return sheet("La Escena", esc(S.cs.byline_escena || ""), blocks(S.cs.escena)); }
  function vInforme() { return sheet("Informe de la inspectora", "A la vista de todos desde el principio", S.cs.informe.map((src, i) => `<img class="docimg" data-zoom src="${esc(src)}" alt="${i ? "Diagrama de la escena del crimen" : "Informe del caso"}">`).join("") + `<p class="foot">Toca una imagen para ampliarla.</p>`); }
  function vDossier() { const m = S.manual; return sheet("Dossier Personal", `${esc(m.fullname)} · ${esc(m.sub)}`, blocks(m.dossier), "Léelo en privado. «Tu sórdida realidad» se oculta el mayor tiempo posible."); }
  function vCinta() {
    return sheet("La Cinta", esc(S.cs.cinta_by || ""), (isHost() ? tapeControls(S.st.audio_url, S.tapeLocal, S.cs.audio) : "") + blocks(S.cs.cinta, { stage: true }),
      isHost() ? "Ponla desde aquí o desde la vista de mesa, o léela en voz alta." : "Escúchala con atención: contiene mucha información.");
  }
  function clueCard(k) {
    const c = S.st.me.ch, isOpen = S.opened.has(k.id), sh = S.st.shared.some(x => x.id === k.id);
    if (!isOpen) return `<div class="seal"><div class="t">PISTA SECRETA</div><div class="n">${esc(c)}</div><div>Acto ${ACTN[k.act]}</div>
      <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26" fill="var(--accent)"/><circle cx="32" cy="32" r="19" fill="none" stroke="#f3d7cf" stroke-width="1.5" stroke-dasharray="3 3"/><path d="M32 20 l7 12 -7 12 -7 -12z" fill="#f3d7cf"/></svg>
      <button class="btn main" data-open="${esc(k.id)}">Romper el sello</button><p class="foot" style="margin-top:10px">Ábrela sólo cuando tu manual te lo indique.</p></div>`;
    const img = S.clueImg[k.id];
    return `<div class="opened"><div class="cap"><span>Pista secreta de ${esc(c)} · Acto ${ACTN[k.act]}</span>${sh ? `<span class="badge">Enseñada a todos</span>` : `<button class="btn small main" data-share="${esc(k.id)}">Enseñarla a todos</button>`}</div>
      ${img ? `<img class="docimg" data-zoom src="${img}" alt="Pista secreta de ${esc(c)}">` : `<p class="loading">Abriendo la pista…</p>`}</div>`;
  }
  function vActo(a) {
    const m = S.manual;
    if (!m || !m.acts[a]) return vCurtain();
    const clues = m.clues.filter(k => k.act === a).map(clueCard).join("");
    return sheet("Acto " + ACTN[a], esc(m.fullname.split(" ")[0]), blocks(m.acts[a]) + clues,
      a === 4 ? "Fin del Acto Cuarto. Cuando el anfitrión lo indique, haced vuestra acusación." : "No pases al acto siguiente hasta que el anfitrión lo indique.");
  }
  function vPistas() {
    const list = S.st.shared;
    const body = list.length ? list.map(k => `<h3>${esc(k.ch)} · Acto ${ACTN[k.act]}</h3>${S.clueImg[k.id] ? `<img class="docimg" data-zoom src="${S.clueImg[k.id]}" alt="Pista de ${esc(k.ch)}">` : `<p class="loading">Cargando…</p>`}`).join("")
      : `<p>Todavía nadie ha enseñado ninguna pista secreta. Cuando alguien pulse «Enseñarla a todos», aparecerá aquí.</p>`;
    return sheet("Pistas a la vista", "Las pistas secretas que ya se han enseñado", body);
  }
  function vAcusacion() {
    const mine = S.st.my_vote, locked = S.st.phase >= 9;
    if (locked || (mine && !S.editing)) {
      return sheet("Acusación", "", (mine ? `<p>Has acusado a <b>${esc(S.cs.cast[mine.sus]?.fullname || mine.sus)}</b>.</p><p><b>Por qué:</b> ${esc(mine.why)}</p>${mine.how ? `<p><b>Cómo:</b> ${esc(mine.how)}</p>` : ""}` : `<p>No llegaste a hacer tu acusación.</p>`)
        + (!locked ? `<div class="row"><button class="btn small" id="editVote">Cambiarla</button></div><p class="foot">Las acusaciones se verán cuando el anfitrión abra las soluciones.</p>` : ""));
    }
    const opts = S.cs.order.map(c => `<option value="${esc(c)}" ${mine && mine.sus === c ? "selected" : ""}>${esc(S.cs.cast[c].fullname)}</option>`).join("");
    return sheet("Acusación", "Escríbela antes de que el anfitrión abra las soluciones",
      `<form id="voteForm"><label for="vSus">¿Quién lo hizo?</label><select id="vSus" required><option value="">Elige un sospechoso…</option>${opts}</select>
       <label for="vWhy">¿Por qué lo hizo?</label><textarea id="vWhy" required>${esc(mine?.why || "")}</textarea>
       <label for="vHow">¿Cómo y con qué?</label><input id="vHow" value="${esc(mine?.how || "")}">
       <div class="row"><button class="btn main" type="submit">Enviar mi acusación</button></div></form>`
      + (S.st.phase === 7 ? `<p class="sub">Puedes escribirla ya, durante el Acto Cuarto, y cambiarla hasta que se abran las soluciones.</p>` : ""));
  }
  function vSoluciones() { return solutionsHtml(S.cs, S.st, S.sols, S.st.me && S.cs.cast[S.st.me.ch].fullname); }
  function vCurtain() { return `<div class="curtain"><h2>${esc(PHASES[S.st.phase])}</h2><p>No sigas hasta que tu anfitrión lo indique.</p></div>`; }

  async function needImages() {
    const want = [];
    if (S.view && S.view.startsWith("acto") && S.manual) for (const k of S.manual.clues) if (S.opened.has(k.id) && !S.clueImg[k.id]) want.push(k.id);
    if (S.view === "pistas") for (const k of S.st.shared) if (!S.clueImg[k.id]) want.push(k.id);
    if (!want.length) return;
    for (const id of want) { try { S.clueImg[id] = (await rpc("get_clue", { p_code: code, p_token: token, p_id: id })).img; } catch (e) { toast(e.message); } }
    if (alive) render();
  }

  function render() {
    const st = S.st, cs = S.cs, p = st.phase;
    header({ kicker: esc(cs.kicker), title: esc(cs.title), emblem: cs.emblem, small: p > 0, flakes: cs.sky,
      who: st.me ? `Juegas como <b>${esc(cs.cast[st.me.ch].fullname)}</b>.` : "Elige tu papel para abrir tu manual.",
      status: `<span class="pill">${esc(PHASES[p])}${p === 9 ? ` · ${st.sol} de ${st.sol_total}` : ""}</span><span>Partida <span class="code">${esc(code)}</span></span>` });
    if (p !== S.seenPhase) { S.view = defaultView(); S.seenPhase = p; S.editing = false; }
    const secs = sections();
    if (!secs.some(x => x[0] === S.view)) S.view = defaultView();
    const fresh = defaultView();
    $("#tabsNav").hidden = false;
    $("#tabs").innerHTML = secs.map(([k, t]) => `<button class="tab${k === fresh && k !== S.view ? " new" : ""}" data-v="${k}" aria-current="${k === S.view}">${esc(t)}</button>`).join("");
    const cur = $("#tabs [aria-current=true]"); if (cur) cur.scrollIntoView({ inline: "center", block: "nearest" });
    const V = { papel: vPapel, reglas: vReglas, escena: vEscena, informe: vInforme, dossier: vDossier, cinta: vCinta, pistas: vPistas, acusacion: vAcusacion, soluciones: vSoluciones };
    let html;
    try { html = S.view.startsWith("acto") ? vActo(+S.view.slice(4)) : (V[S.view] || vCurtain)(); }
    catch (e) { console.error(e); html = vCurtain(); }
    const keep = document.activeElement && document.activeElement.closest && document.activeElement.closest("#main form, #nameIn");
    if (!keep && !(audioPlaying() && S.lastRenderedPhase === p && S.lastView === S.view)) $("#main").innerHTML = html;
    S.lastRenderedPhase = p; S.lastView = S.view;
    renderHostPanel();
    needImages();
  }

  /* mando del anfitrión */
  function renderHostPanel() {
    if (!isHost()) { $("#host").innerHTML = ""; return; }
    const st = S.st, p = st.phase;
    const nextLabel = p < 9 ? "Pasar a: " + PHASES[p + 1] : st.sol < st.sol_total ? `Abrir la solución Nº ${st.sol + 1}` : "Fin de la partida";
    const byCh = {}; for (const pl of st.players) byCh[pl.ch] = pl;
    const open = $("#host details") && $("#host details").open;
    const mesa = location.href.split("#")[0] + "#mesa/" + code + "/" + S.hostKey;
    $("#host").innerHTML = `<div class="host"><div class="box"><h2>Mando del anfitrión <span class="sub">Ahora: ${esc(PHASES[p])}</span></h2>
      <div class="row"><button class="btn" id="hPrev" ${p === 0 ? "disabled" : ""}>← Atrás</button><button class="btn main" id="hNext" ${p === 9 && st.sol >= st.sol_total ? "disabled" : ""}>${esc(nextLabel)}</button></div>
      <details ${open ? "open" : ""}><summary class="sub">Invitar, tablet y jugadores (${st.players.length} de ${S.cs.order.length})</summary>
        <p class="sub" style="margin:6px 0 0">Enlace para los jugadores:</p><div class="linkbox">${esc(shareLink(code))}</div>
        <div class="row"><button class="btn small" data-copy="${esc(shareLink(code))}">Copiar enlace</button><a class="btn small" href="https://wa.me/?text=${encodeURIComponent("Entra en la partida con este enlace: " + shareLink(code))}" target="_blank" rel="noopener">Enviar por WhatsApp</a></div>
        <p class="sub" style="margin:12px 0 0">Enlace para tu tablet (lleva tu mando: no lo compartas):</p><div class="linkbox">${esc(mesa)}</div>
        <div class="row"><button class="btn small" data-copy="${esc(mesa)}">Copiar enlace de la tablet</button></div>
        <div class="roster">${S.cs.order.map(c => { const pl = byCh[c]; return `<div><b>${esc(c)}</b> · ${pl ? esc(pl.name || "sin nombre") + (p >= 7 ? (pl.voted ? ' <span class="ok">✓ acusó</span>' : " · sin acusar") : "") + (p < 2 ? ` <button class="btn small" data-kick="${esc(c)}" aria-label="Quitar a ${esc(pl.name || c)}">✕</button>` : "") : '<span class="sub">libre</span>'}</div>`; }).join("")}</div>
      </details></div></div>`;
  }
  async function hostMove(dir) {
    const st = S.st; let phase = st.phase, sol = st.sol;
    if (dir > 0) { if (phase < 9) { phase++; sol = 0; } else if (sol < st.sol_total) sol++; }
    else { if (phase === 9 && sol > 0) sol--; else if (phase > 0) { phase--; sol = 0; } }
    try { await rpc("host_set", { p_code: code, p_key: S.hostKey, p_phase: phase, p_sol: sol }); clearTimeout(timer); poll(); } catch (e) { toast(e.message); }
  }

  /* eventos */
  const onClick = async e => {
    if (!alive) return;
    const t = e.target.closest("button,img[data-zoom]"); if (!t) return;
    if (t.matches(".tab")) { S.view = t.dataset.v; S.editing = false; render(); window.scrollTo({ top: $("#tabsNav").offsetTop, behavior: "smooth" }); return; }
    if (t.dataset.pick) {
      const name = ($("#nameIn") && $("#nameIn").value.trim()) || "";
      if (!name) { toast("Escribe tu nombre primero."); $("#nameIn") && $("#nameIn").focus(); return; }
      LS.set("name", name); S.busy = true;
      try { await rpc("join_game", { p_code: code, p_token: token, p_ch: t.dataset.pick, p_name: name }); } catch (err) { toast(err.message); }
      S.busy = false; clearTimeout(timer); return poll();
    }
    if (t.id === "release") { try { await rpc("leave_game", { p_code: code, p_token: token }); } catch (err) { toast(err.message); } clearTimeout(timer); return poll(); }
    if (t.dataset.open) { S.opened.add(t.dataset.open); LS.set("opened." + code, [...S.opened]); return render(); }
    if (t.dataset.share) { try { await rpc("share_clue", { p_code: code, p_token: token, p_id: t.dataset.share }); toast("Pista enseñada a todos."); } catch (err) { toast(err.message); } clearTimeout(timer); return poll(); }
    if (t.id === "editVote") { S.editing = true; return render(); }
    if (t.id === "hNext") return hostMove(1);
    if (t.id === "hPrev") return hostMove(-1);
    if (t.dataset.copy) return copy(t.dataset.copy);
    if (t.dataset.kick) { try { await rpc("host_kick", { p_code: code, p_key: S.hostKey, p_ch: t.dataset.kick }); } catch (err) { toast(err.message); } clearTimeout(timer); return poll(); }
    if (t.dataset.speak !== undefined) return speakTape(S.cs);
    if (t.dataset.hush !== undefined) { try { speechSynthesis.cancel(); } catch (err) {} return; }
  };
  const onSubmit = async e => {
    if (!alive || e.target.id !== "voteForm") return;
    e.preventDefault();
    const sus = $("#vSus").value, why = $("#vWhy").value.trim(), how = $("#vHow").value.trim();
    if (!sus || !why) return toast("Elige a quién acusas y explica por qué.");
    try { await rpc("cast_vote", { p_code: code, p_token: token, p_sus: sus, p_why: why, p_how: how }); S.editing = false; document.activeElement.blur(); toast("Acusación guardada."); } catch (err) { toast(err.message); }
    clearTimeout(timer); poll();
  };
  const onChange = async e => {
    if (!alive || e.target.id !== "tapeFile") return;
    await handleTapeFile(e.target, code, S.hostKey, S.cs, url => { S.tapeLocal = url; render(); });
    clearTimeout(timer); poll();
  };
  document.addEventListener("click", onClick); document.addEventListener("submit", onSubmit); document.addEventListener("change", onChange);
  const prevStop = stop;
  stop = () => { prevStop(); document.removeEventListener("click", onClick); document.removeEventListener("submit", onSubmit); document.removeEventListener("change", onChange); };
  poll();
}

/* ---------- piezas compartidas por jugador y mesa ---------- */
function audioPlaying() { return [...document.querySelectorAll("#main audio")].some(a => !a.paused && !a.ended); }
function tapeControls(url, localUrl, caseAudio) {
  const src = localUrl || url || caseAudio || "", canUpload = !!LS.get("org");
  return `<div class="tape"><label for="tapeFile">Tu grabación de la cinta</label><input type="file" id="tapeFile" accept="audio/*">
    ${src ? `<audio controls preload="none" src="${esc(src)}"></audio><p class="sub">${src === localUrl ? "Sólo en este dispositivo." : src === url ? "Guardada en la partida: suena también desde la tablet." : "La cinta viene incluida con el caso. Si quieres otra grabación, elige un archivo."}</p>` : `<p class="sub">${canUpload ? "Elige el archivo de audio (MP3, M4A, nota de voz…). Se guarda en la partida para que puedas ponerlo también desde la tablet." : "Elige el archivo de audio: sonará en este dispositivo. Para guardarlo en la partida, súbelo desde el móvil donde entraste como organizador."}</p>`}
    <div class="row"><button class="btn small" type="button" data-speak>${src ? "O usar la voz del dispositivo" : "Sin grabación: voz del dispositivo"}</button><button class="btn small" type="button" data-hush>Detener la voz</button></div></div>`;
}
async function handleTapeFile(input, code, key, cs, onLocal) {
  const f = input.files && input.files[0]; if (!f) return;
  const org = LS.get("org");
  if (!org) { onLocal(URL.createObjectURL(f)); return; }
  toast("Subiendo la grabación…");
  try {
    const url = await uploadAudio(f, code, org.folder);
    await rpc("host_set_audio", { p_code: code, p_key: key, p_url: url });
    const a = LS.get("audio", {}); a[cs.id] = url; LS.set("audio", a);
    toast("Grabación guardada en la partida.");
  } catch (e) {
    onLocal(URL.createObjectURL(f));
    toast("No se ha podido subir (" + e.message + "). Suena sólo en este dispositivo.");
  }
}
function speakTape(cs) {
  if (!("speechSynthesis" in window)) return toast("Este dispositivo no tiene voz sintética.");
  const text = cs.cinta.filter(b => b[0] === "p").map(b => b[1]).join(" ").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const voices = speechSynthesis.getVoices();
  const v = voices.find(x => /^es[-_]ES/i.test(x.lang)) || voices.find(x => /^es/i.test(x.lang));
  speechSynthesis.cancel();
  for (const part of text.match(/[^.!?…]+[.!?…»]*\s*/g) || [text]) {
    const u = new SpeechSynthesisUtterance(part); u.lang = "es-ES"; if (v) u.voice = v; u.rate = 0.95; speechSynthesis.speak(u);
  }
  if (!v || !/^es[-_]ES/i.test(v.lang)) toast("No hay voz de España instalada en este dispositivo: se usa la que haya en español.");
}
function solutionsHtml(cs, st, sols, myName) {
  let body = blocks(sols && sols.intro);
  const shown = (sols && sols.sols) || [];
  body += shown.map(s => `<section class="${myName && s.name === myName && s.n === st.sol ? "turn" : ""}"><h3><span class="n">Nº ${s.n}</span> · ${esc(s.name)}</h3>${blocks(s.body)}</section>`).join('<div class="orn" aria-hidden="true">◆</div>');
  if (st.sol < st.sol_total && st.sol_next) body += `<div class="curtain" style="margin-top:20px"><h2>Nº ${st.sol + 1}</h2><p>${myName && st.sol_next === myName ? "Te toca leer a ti. Cuando el anfitrión la abra, léela en voz alta." : `La lee ${esc(st.sol_next)}. Espera a que el anfitrión la abra.`}</p></div>`;
  if (st.votes && st.votes.length) body += `<div class="orn" aria-hidden="true">◆</div><h3>Lo que acusó cada uno</h3><table class="stack"><thead><tr><th>Jugador</th><th>Acusa a</th><th>Por qué</th></tr></thead><tbody>${st.votes.map(v => `<tr><td>${esc(cs.cast[v.ch]?.fullname || v.ch)}</td><td>${esc(cs.cast[v.sus]?.fullname || v.sus)}</td><td>${esc(v.why)}${v.how ? ` <span class="sub">(${esc(v.how)})</span>` : ""}</td></tr>`).join("")}</tbody></table>`;
  return sheet("Soluciones", "Cada uno lee la suya en voz alta, en orden", body);
}

/* ---------- vista de mesa (tablet) ---------- */
function startMesa(code) {
  document.body.classList.add("mesa");
  const key = LS.get("hosts", {})[code] || null;
  const S = { st: null, cs: null, sols: null, solKey: "", clueImg: {}, tapeLocal: "" };
  let alive = true, timer = null;
  header({ kicker: "Vista de mesa", title: "Conectando…" });
  $("#main").innerHTML = '<p class="loading">Conectando…</p>';
  async function poll() {
    if (!alive) return;
    try {
      const st = await rpc("game_state", { p_code: code, p_token: "mesa-" + token, p_key: key });
      if (!S.cs) { S.cs = await loadCase(st.case_id); applyTheme(S.cs); remember(code, S.cs.title); }
      const changed = JSON.stringify(st) !== JSON.stringify(S.st); S.st = st;
      const sk = st.phase >= 9 ? String(st.sol) : "";
      if (sk !== S.solKey) { S.solKey = sk; S.sols = sk ? await rpc("get_solutions", { p_code: code }) : null; }
      for (const k of st.shared) if (!S.clueImg[k.id]) { try { S.clueImg[k.id] = (await rpc("get_clue", { p_code: code, p_token: "mesa-" + token, p_id: k.id })).img; } catch (e) {} }
      if (changed) render();
    } catch (e) { toast(e.message); }
    timer = setTimeout(poll, POLL_MS);
  }
  function stage() {
    const st = S.st, cs = S.cs, p = st.phase;
    if (p === 0) return sheet("Entrad en la partida", "", `<p style="text-align:center">Abrid la app y escribid este código, o usad el enlace que os ha mandado el anfitrión.</p><div class="bigcode">${esc(code)}</div><p class="sub" style="text-align:center">${esc(shareLink(code))}</p>`);
    if (p === 1) return sheet("La Escena", esc(cs.byline_escena || ""), blocks(cs.escena)) + sheet("Informe y plano", "", cs.informe.map(s => `<img class="docimg" data-zoom src="${esc(s)}" alt="Documento del caso">`).join(""));
    if (p === 2) return sheet("Presentaciones", "Cada uno se presenta: nombre, cargo, jersey y dónde dice que estuvo", st.players.map(pl => `<h3>${esc(cs.cast[pl.ch].fullname)} <em>(${esc(pl.name)})</em></h3><p>${esc(cs.cast[pl.ch].sub)}</p>`).join("") || "<p>Nadie ha elegido papel todavía.</p>");
    if (p === 3) return sheet("La Cinta", esc(cs.cinta_by || ""), (key ? tapeControls(st.audio_url, S.tapeLocal, cs.audio) : "") + blocks(cs.cinta, { stage: true }));
    if (p >= 4 && p <= 7) {
      const g = st.shared.length ? `<div class="gallery">${st.shared.slice().reverse().map(k => `<figure>${S.clueImg[k.id] ? `<img class="docimg" data-zoom src="${S.clueImg[k.id]}" alt="Pista de ${esc(k.ch)}">` : ""}<figcaption>${esc(k.ch)} · Acto ${ACTN[k.act]}</figcaption></figure>`).join("")}</div>` : "<p>Todavía no se ha enseñado ninguna pista secreta.</p>";
      return `<div class="curtain"><h2>${esc(PHASES[p])}</h2><p>Leed vuestro acto en el móvil y contad lo que sabéis sobre los demás.</p></div>` + sheet("Pistas a la vista", "Las más recientes primero", g)
        + sheet("Informe y plano", "", cs.informe.map(s => `<img class="docimg" data-zoom src="${esc(s)}" alt="Documento del caso">`).join(""));
    }
    if (p === 8) { const n = st.players.filter(x => x.voted).length; return sheet("Acusaciones", "Cada uno escribe la suya en el móvil", `<div class="count">${n} / ${st.players.length}</div><p style="text-align:center">acusaciones recibidas</p>`); }
    return solutionsHtml(cs, st, S.sols, null);
  }
  function render() {
    const st = S.st, cs = S.cs, p = st.phase;
    header({ kicker: esc(cs.kicker) + " · Vista de mesa", title: esc(cs.title), emblem: cs.emblem, small: true, flakes: cs.sky,
      status: `<span class="pill">${esc(PHASES[p])}${p === 9 ? ` · ${st.sol} de ${st.sol_total}` : ""}</span><span>Partida <span class="code">${esc(code)}</span></span>` });
    const byCh = {}; for (const pl of st.players) byCh[pl.ch] = pl;
    const nextLabel = p < 9 ? "Pasar a: " + PHASES[p + 1] : st.sol < st.sol_total ? `Abrir la solución Nº ${st.sol + 1}` : "Fin de la partida";
    const side = `<div class="sheet"><h2 style="font-size:24px;text-align:left">${key ? "Mando" : "Partida"}</h2>
      ${key ? `<div class="row"><button class="btn" id="mPrev" ${p === 0 ? "disabled" : ""}>← Atrás</button><button class="btn main" id="mNext" ${p === 9 && st.sol >= st.sol_total ? "disabled" : ""}>${esc(nextLabel)}</button></div>` : `<p class="sub">Esta tablet no tiene el mando. Ábrela con el enlace de la tablet que aparece en el móvil del anfitrión.</p>`}
      <h3>Sospechosos</h3><div class="roster" style="grid-template-columns:1fr">${cs.order.map(c => { const pl = byCh[c]; return `<div><b>${esc(c)}</b> · ${pl ? esc(pl.name || "—") + (p >= 7 ? (pl.voted ? ' <span class="ok">✓</span>' : "") : "") : '<span class="sub">libre</span>'}</div>`; }).join("")}</div></div>`;
    if (audioPlaying() && S.lastPhase === p) return;
    S.lastPhase = p;
    $("#main").innerHTML = `<div class="mesa-grid"><aside class="mesa-side">${side}</aside><section class="mesa-stage">${stage()}</section></div>`;
  }
  async function move(dir) {
    const st = S.st; let phase = st.phase, sol = st.sol;
    if (dir > 0) { if (phase < 9) { phase++; sol = 0; } else if (sol < st.sol_total) sol++; }
    else { if (phase === 9 && sol > 0) sol--; else if (phase > 0) { phase--; sol = 0; } }
    try { await rpc("host_set", { p_code: code, p_key: key, p_phase: phase, p_sol: sol }); clearTimeout(timer); poll(); } catch (e) { toast(e.message); }
  }
  const onClick = e => {
    const t = e.target.closest("button"); if (!t || !alive) return;
    if (t.id === "mNext") return move(1);
    if (t.id === "mPrev") return move(-1);
    if (t.dataset.speak !== undefined) return speakTape(S.cs);
    if (t.dataset.hush !== undefined) { try { speechSynthesis.cancel(); } catch (err) {} }
  };
  const onChange = async e => { if (e.target.id === "tapeFile" && alive) { await handleTapeFile(e.target, code, key, S.cs, url => { S.tapeLocal = url; render(); }); clearTimeout(timer); poll(); } };
  document.addEventListener("click", onClick); document.addEventListener("change", onChange);
  stop = () => { alive = false; clearTimeout(timer); document.removeEventListener("click", onClick); document.removeEventListener("change", onChange); try { speechSynthesis.cancel(); } catch (e) {} };
  poll();
}

/* ---------- zoom de imágenes ---------- */
document.addEventListener("click", e => {
  const img = e.target.closest("img[data-zoom]");
  if (img) { $("#zoomImg").src = img.src; $("#zoomImg").alt = img.alt; $("#zoom").hidden = false; $("#zoom").scrollTo(0, 0); return; }
  if (e.target.id === "zoomClose") $("#zoom").hidden = true;
});
document.addEventListener("keydown", e => { if (e.key === "Escape") $("#zoom").hidden = true; });

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
route();
})();

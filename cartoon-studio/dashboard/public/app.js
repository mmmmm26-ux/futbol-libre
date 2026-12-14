/* Cartoon Studio · panel. SPA sin dependencias: rutas por hash, API con token Bearer.
   Todo lo que muestra sale del motor real (dashboard/server). Lo que no existe se marca «NO DISPONIBLE TODAVÍA»;
   las cifras ausentes se muestran como «sin datos», nunca como cero inventado. */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const media = (p) => '/media/' + String(p).split('/').map(encodeURIComponent).join('/');
const fmt = (n, d = 0) => (n === null || n === undefined || Number.isNaN(Number(n)) ? 'sin datos' : Number(n).toLocaleString('es', { maximumFractionDigits: d }));
const when = (iso) => (iso ? new Date(iso).toLocaleString('es', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const view = $('#view');

const STATUS = { active: 'en curso', waiting: 'espera', failed: 'falló', ready: 'lista', published: 'kit de publicación listo', archived: 'rechazada' };
const STAGE_ST = { pending: 'pendiente', running: 'en curso', done: 'hecha', skipped: 'omitida', waiting_input: 'falta material', waiting_approval: 'espera aprobación', waiting_data: 'espera datos', failed: 'falló' };
const JOB_ST = { queued: 'en cola', running: 'en curso', done: 'terminado', failed: 'falló', stopped: 'detenido', cancelled: 'cancelado' };
const PLATFORM = { tiktok: 'TikTok', facebook: 'Facebook Reels', instagram: 'Instagram Reels', youtube: 'YouTube Shorts' };
const MODELS = ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'];
const MODEL_LABEL = { 'claude-sonnet-5-5': 'Sonnet 5.5 (predeterminado)', 'claude-opus-5-5': 'Opus 5.5 (más capaz, el doble de caro)', 'claude-haiku-5-5': 'Haiku 5.5 (el más barato)' };

const VERDICT = { aprobado: 'aprobado', corregir: 'corregir', bloqueado: 'bloqueado' };
const VERDICT_CLS = { aprobado: 'done', corregir: 'waiting', bloqueado: 'failed' };
const OUTCOME = { aprobado: 'aprobado por el crítico', intervencion_humana: 'requiere intervención humana', sin_critico: 'sin crítico (desactivado o sin presupuesto)', bloqueado_determinista: 'bloqueado por comprobaciones automáticas' };
const SEV = { blocking: 'bloqueante', major: 'grave', minor: 'menor' };
const SEV_CLS = { blocking: 'failed', major: 'waiting', minor: '' };
const FACT = { canon: 'canon', draft: 'borrador', hypothesis: 'hipótesis', discarded: 'descartado' };
const FACT_CLS = { canon: 'done', draft: 'running', hypothesis: 'waiting', discarded: 'archived' };
const MEM_LABEL = { timeline: 'Cronología', characters: 'Estado de personajes', relationships: 'Relaciones', knowledge: 'Qué sabe cada quien', viewerUnknowns: 'Lo que el espectador aún no sabe', objects: 'Objetos y ubicación', rules: 'Reglas del universo', clues: 'Pistas', mysteries: 'Misterios', conflicts: 'Conflictos', issues: 'Problemas registrados' };
const scriptHref = (file) => { const m = String(file).match(/^series\/([a-z0-9-]+)\/scripts\/([a-z0-9-]+)\.script\.json$/); return m ? `#/guion/${m[1]}/${m[2]}` : '#/series'; };
const chip = (s, map = STATUS) => `<span class="chip ${esc(s)}">${esc(map[s] ?? s)}</span>`;
const strip = (stages, big) => `<div class="strip${big ? ' big' : ''}">${stages.map((s) => `<i class="${esc(s)}" title="${esc(STAGE_ST[s] ?? s)}"></i>`).join('')}</div>`;
const kpi = (num, lbl, nodata) => `<div class="kpi${nodata ? ' nodata' : ''}"><div class="num">${esc(num)}</div><div class="lbl">${esc(lbl)}</div></div>`;
const empty = (t) => `<div class="empty">${esc(t)}</div>`;
const na = (t) => `<div class="unavailable">${esc(t)}</div>`;

// ---------------------------------------------------------------------------
// Sesión y API
// ---------------------------------------------------------------------------
let TOKEN = localStorage.getItem('cs_token') || '';

class ApiError extends Error {}
async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: { Authorization: 'Bearer ' + TOKEN, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* respuesta vacía */
  }
  if (res.status === 401 && path !== '/api/login') {
    logout(false);
    throw new ApiError('Sesión caducada: vuelve a entrar.');
  }
  if (!res.ok) throw new ApiError((data && data.error) || `Error ${res.status}`);
  return data;
}
const post = (p, body = {}) => api(p, { method: 'POST', body });
const put = (p, body = {}) => api(p, { method: 'PUT', body });

async function login(token) {
  TOKEN = token;
  await api('/api/login', { method: 'POST', body: { token } });
  localStorage.setItem('cs_token', token);
}
function logout(redirect = true) {
  TOKEN = '';
  localStorage.removeItem('cs_token');
  if (redirect) location.hash = '#/';
  renderLogin();
}

function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast' + (err ? ' err' : '');
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), err ? 6000 : 3200);
}

/**
 * Confirmación dentro de la página (sustituye a window.confirm, que en Safari
 * de iPhone puede no mostrarse en la app añadida a la pantalla de inicio).
 * Devuelve una promesa con true/false.
 */
function ask(msg, okText = 'Continuar') {
  return new Promise((resolve) => {
    const prev = document.querySelector('.ask');
    if (prev) prev.remove();
    const w = document.createElement('div');
    w.className = 'ask';
    w.setAttribute('role', 'dialog');
    w.setAttribute('aria-modal', 'true');
    w.innerHTML = `<div class="ask-box"><p>${esc(msg)}</p><div class="row"><button type="button" class="btn small ghost" data-a="0">Cancelar</button><button type="button" class="btn small" data-a="1">${esc(okText)}</button></div></div>`;
    const done = (v) => { w.remove(); resolve(v); };
    w.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]');
      if (b) done(b.dataset.a === '1');
      else if (e.target === w) done(false);
    });
    document.body.appendChild(w);
    w.querySelector('[data-a="1"]').focus();
  });
}

const JOB_TXT = { queued: 'En cola', running: 'Ejecutándose', done: 'Terminado', failed: 'Falló', stopped: 'Detenido' };
/**
 * Recuadro de estado de un trabajo de la cola (director, crítico, revisión…):
 * muestra «enviando», «en cola» (y si la fábrica está en pausa o hay otro
 * trabajo delante), «ejecutándose» con la última línea del log, y el
 * resultado o el error con la cola del log. Sondea /api/control cada 3 s.
 */
function watchJob(el, production, { doneMsg = 'Terminado.', onDone } = {}) {
  if (!el) return;
  let timer = null;
  const stop = () => clearInterval(timer);
  const tick = async () => {
    if (!document.body.contains(el)) return stop();
    let c;
    try { c = await api('/api/control'); } catch (e) { el.innerHTML = `<div class="status err">No se pudo consultar el estado: ${esc(e.message)}</div>`; return; }
    const mine = c.jobs.filter((j) => j.production === production);
    const j = mine[0];
    if (!j) { el.innerHTML = ''; return stop(); }
    const last = j.tail.filter((l) => l.trim()).slice(-1)[0] || '';
    if (j.status === 'queued') {
      const ahead = c.jobs.filter((x) => x.status === 'running' || (x.status === 'queued' && x.queuedAt < j.queuedAt)).length;
      el.innerHTML = `<div class="status wait"><span class="spin"></span> <b>En cola.</b> ${c.paused ? 'La fábrica está <b>en pausa</b>: no se ejecutará hasta que la reanudes (Inicio → Reanudar).' : ahead ? `Hay ${ahead} trabajo(s) delante.` : 'Empieza en un momento.'}</div>`;
    } else if (j.status === 'running') {
      el.innerHTML = `<div class="status wait"><span class="spin"></span> <b>Ejecutándose…</b><div class="small muted">${esc(last)}</div></div>`;
    } else {
      stop();
      const ok = j.status === 'done';
      el.innerHTML = `<div class="status ${ok ? 'ok' : 'err'}"><b>${esc(ok ? doneMsg : JOB_TXT[j.status] || j.status)}</b>${ok ? '' : `<div class="log">${j.tail.slice(-12).map((l) => `<div>${esc(l)}</div>`).join('')}</div>`}</div>`;
      if (onDone) onDone(j);
    }
  };
  el.innerHTML = '<div class="status wait"><span class="spin"></span> Enviando…</div>';
  tick();
  timer = setInterval(() => document.visibilityState === 'visible' && tick(), 3000);
  return stop;
}

/** Botón que envió un formulario (SubmitEvent.submitter no existe en Safari anterior a iOS 15.4). */
const submitter = (e) => e.submitter || e.currentTarget.querySelector('button:not([type="button"])');

/** Ejecuta una acción de un botón con estado «ocupado» y aviso del resultado. */
async function act(btn, fn, okMsg) {
  if (btn && btn.disabled) return undefined; // segundo toque mientras la primera petición sigue en curso
  if (btn) btn.disabled = true;
  try {
    const r = await fn();
    if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg);
    return r;
  } catch (e) {
    toast(e.message, true);
    return undefined;
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// Rutas
// ---------------------------------------------------------------------------
let poll = null;
const setPoll = (fn, ms = 4000) => {
  clearInterval(poll);
  poll = setInterval(() => document.visibilityState === 'visible' && fn().catch(() => {}), ms);
};

const ROUTES = [
  [/^\/?$/, 'inicio', viewHome],
  [/^\/revisar$/, 'revisar', viewReview],
  [/^\/produccion\/([a-z0-9-]+)$/, 'revisar', viewProduction],
  [/^\/producir$/, 'producir', viewProduce],
  [/^\/series$/, 'series', viewSeries],
  [/^\/series\/([a-z0-9-]+)$/, 'series', viewSeriesDetail],
  [/^\/series\/([a-z0-9-]+)\/memoria$/, 'series', viewMemory],
  [/^\/series\/([a-z0-9-]+)\/temporada$/, 'series', viewSeason],
  [/^\/guion\/([a-z0-9-]+)\/([a-z0-9-]+)$/, 'series', viewScript],
  [/^\/agentes$/, 'mas', viewAgents],
  [/^\/mas$/, 'mas', viewMore],
  [/^\/biblioteca$/, 'mas', viewLibrary],
  [/^\/distribucion$/, 'mas', viewDistribution],
  [/^\/analitica$/, 'mas', viewAnalytics],
  [/^\/finanzas$/, 'mas', viewFinance],
  [/^\/configuracion$/, 'mas', viewSettings],
];

async function router() {
  clearInterval(poll);
  if (!TOKEN) return renderLogin();
  $('#nav').hidden = false;
  const h = location.hash.replace(/^#/, '') || '/';
  const r = ROUTES.find(([re]) => re.test(h)) || ROUTES[0];
  $$('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.nav === r[1]));
  view.innerHTML = '<p class="muted">Cargando…</p>';
  try {
    await r[2](...(h.match(r[0]) || []).slice(1));
  } catch (e) {
    if (TOKEN) view.innerHTML = `<div class="note red">${esc(e.message)}</div>`;
  }
  window.scrollTo(0, 0);
  refreshBadge();
}

async function refreshBadge() {
  try {
    const list = await api('/api/productions');
    const n = list.filter(needsAction).length;
    const b = $('#badge-revisar');
    b.hidden = !n;
    b.textContent = n;
  } catch {
    /* sin conexión: no hace falta avisar dos veces */
  }
}
const stageOf = (p) => (p.currentStage ? p.stages[STAGE_IDS.indexOf(p.currentStage)] : null);
const needsAction = (p) => p.status !== 'archived' && (p.status === 'failed' || ['waiting_approval', 'waiting_input'].includes(stageOf(p)));
let STAGE_IDS = ['research', 'selection', 'rights', 'script', 'storyboard', 'cast', 'sets', 'estimate', 'approval_budget', 'audio', 'animation', 'render', 'qc', 'cover', 'packages', 'approval_publish', 'distribution', 'metrics', 'analysis', 'learnings'];
let STAGE_LABELS = {};

// ---------------------------------------------------------------------------
// Acceso
// ---------------------------------------------------------------------------
function renderLogin() {
  $('#nav').hidden = true;
  view.innerHTML = `
  <form class="login card" id="f-login" autocomplete="on">
    <h1>Cartoon<span>Studio</span></h1>
    <p class="sub">Panel de la fábrica. Escribe el token del panel (en Windows: menú Inicio › Cartoon Studio › Claves y token). Tras 10 intentos fallidos se bloquea 15 minutos.</p>
    <label for="tok">Token</label>
    <input id="tok" name="password" type="password" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false" required minlength="16" />
    <div class="row" style="margin-top:14px"><button class="btn" type="submit">Entrar</button></div>
  </form>`;
  $('#f-login').onsubmit = async (e) => {
    e.preventDefault();
    const b = submitter(e);
    await act(b, async () => {
      await login($('#tok').value.trim());
      router();
    });
  };
}

// ---------------------------------------------------------------------------
// Inicio
// ---------------------------------------------------------------------------
async function viewHome() {
  const o = await api('/api/overview');
  const views = o.metrics.hasData ? o.metrics.rows.reduce((a, r) => a + (r.views || 0), 0) : null;
  const follows = o.metrics.hasData ? o.metrics.rows.reduce((a, r) => a + (r.follows || 0), 0) : null;
  const pubs = o.publications.filter((p) => p.status === 'published').reduce((a, p) => a + p.n, 0);
  const f = o.finance;
  view.innerHTML = `
  <h1>Inicio</h1>
  <p class="sub">Estado real de la fábrica. Lo que no se ha medido aparece como «sin datos».</p>
  ${controlBar(o.control)}
  <div class="grid kpis" style="margin-top:10px">
    ${kpi(o.productions.rendered, 'producciones renderizadas')}
    ${kpi(o.productions.pending, 'producciones sin render')}
    ${kpi(o.productions.byStatus.waiting + o.productions.byStatus.failed + o.productions.byStatus.ready, 'esperan una decisión tuya')}
    ${kpi(pubs, 'publicaciones con URL registrada')}
    ${kpi(fmt(views), 'reproducciones (última ventana medida)', views === null)}
    ${kpi(fmt(follows), 'seguidores ganados', follows === null)}
    ${kpi(fmt(o.monthCredits), 'créditos ElevenLabs este mes')}
    ${kpi(f.costUsd === null ? 'sin tarifa' : '$' + fmt(f.costUsd, 2), 'gasto de audio acumulado', f.costUsd === null)}
    ${kpi('$' + fmt(o.writer.spentToday, 2) + ' / ' + fmt(o.writer.maxUsdPerDay, 2), 'guionista hoy / límite diario (USD)')}
    ${kpi('$' + fmt(o.writer.spentMonth, 2) + ' / ' + fmt(o.writer.maxUsdPerMonth, 2), 'guionista este mes / límite (USD)')}
    ${kpi(f.verifiedRevenueUsd ? '$' + fmt(f.verifiedRevenueUsd, 2) : 'sin datos', 'ingresos verificados', !f.verifiedRevenueUsd)}
    ${kpi(f.profitUsd === null || !f.verifiedRevenueUsd ? 'sin datos' : '$' + fmt(f.profitUsd, 2), 'rentabilidad', f.profitUsd === null || !f.verifiedRevenueUsd)}
    ${kpi(o.ideasPending, 'ideas en cola')}
  </div>
  <h2>Alertas</h2>
  ${o.alerts.length ? o.alerts.map((a) => `<a class="alert ${esc(a.level)}" href="${esc(a.link || '#/')}"><b>${{ error: 'ERROR', warn: 'AVISO', info: 'INFO' }[a.level]}</b><span>${esc(a.text)}</span></a>`).join('') : empty('Sin alertas.')}
  <h2>Lotes automáticos</h2>
  <div class="card">
    <div class="row between"><span>${o.schedule.enabled ? `Activado: ${o.schedule.perDay} videos al día a las ${esc(o.schedule.runAt)}` : 'Desactivado'}</span><a class="btn small ghost" href="#/producir">Configurar</a></div>
    ${o.schedule.enabled && !o.schedule.scheduler ? '<p class="note small">El calendario está activado pero el programador no corre en este servidor (falta <code>FACTORY_SCHEDULER=1</code> o un cron).</p>' : ''}
  </div>
  <h2>Producciones recientes</h2>
  ${o.recent.length ? o.recent.map(prodRow).join('') : empty('Todavía no hay producciones.')}`;
  bindControl();
}

function prodRow(p) {
  const cur = stageOf(p);
  return `<a class="card prod" href="#/produccion/${esc(p.id)}">
    <div class="thumb" ${p.cover ? `style="background-image:url('${media(p.cover)}')"` : ''}></div>
    <div><div class="row between"><h3>${esc(p.id)}</h3>${chip(p.status)}</div>
      <div class="muted small">${esc(p.channel)} · ${p.currentStage ? esc(STAGE_LABELS[p.currentStage] || p.currentStage) + ' — ' + esc(STAGE_ST[cur] ?? cur) : 'completa'} · ${when(p.updatedAt)}</div>
      ${strip(p.stages)}</div></a>`;
}

// ---------------------------------------------------------------------------
// Revisar
// ---------------------------------------------------------------------------
async function viewReview() {
  const list = await api('/api/productions');
  const todo = list.filter(needsAction);
  const rest = list.filter((p) => !needsAction(p));
  view.innerHTML = `
  <h1>Revisar</h1>
  <p class="sub">Producciones que esperan una persona: aprobar presupuesto, aprobar publicación, corregir o rechazar.</p>
  ${todo.length ? todo.map(prodRow).join('') : empty('Nada pendiente de revisión.')}
  <h2>Todas las producciones (${list.length})</h2>
  ${rest.map(prodRow).join('') || empty('—')}`;
}

// ---------------------------------------------------------------------------
// Detalle de producción
// ---------------------------------------------------------------------------
async function viewProduction(id) {
  const d = await api('/api/productions/' + id);
  STAGE_LABELS = d.labels;
  STAGE_IDS = d.stages;
  const st = d.state;
  const cur = st.currentStage ? st.stages[st.currentStage] : null;
  const busy = d.jobs.some((j) => j.status === 'queued' || j.status === 'running');
  const files = st.files;
  const pubDir = `productions/${id}/publish`;
  const hasKit = d.packages.length > 0;

  const sbOut = st.stages.storyboard?.outputs;
  const sbPreview = sbOut?.sheet ? `<details class="card" open><summary>Storyboard (${esc(sbOut.frames ?? '')} cuadros, ~${esc(sbOut.estimatedDuration ?? '')} s, sin voces reales)</summary><a href="${media(sbOut.sheet)}" target="_blank"><img src="${media(sbOut.sheet)}" alt="Hoja del storyboard" loading="lazy" style="width:100%;border-radius:10px" /></a>${sbOut.html ? `<p class="small"><a href="${media(sbOut.html)}" target="_blank">Abrir storyboard por planos</a></p>` : ''}</details>` : '';
  let action = '';
  if (st.rejected) action = `<div class="note red"><b>Rechazada</b> por ${esc(st.rejected.by)} (${when(st.rejected.at)}): ${esc(st.rejected.reason)}. Para recuperarla, pide una corrección: el guionista reescribe con tus notas.</div>`;
  else if (busy) action = `<div class="note">Hay un trabajo en marcha para esta producción. Esta página se actualiza sola.</div>`;
  else if (st.currentStage === 'script' && cur.status === 'waiting_input' && cur.outputs?.structure?.file) {
    action = `<div class="card"><h3>Estructura narrativa pendiente</h3><p class="small">${esc(cur.note)}</p>
      <div id="st-box"><p class="small muted"><span class="spin"></span> Cargando la estructura…</p></div>
      <p class="small muted">Aprobarla no gasta nada: al continuar, el guionista escribe el guion audiovisual con esta lógica (sin volver a pagar la estructura). Si no te convence, rechaza la producción o cambia la idea.</p>
      <div class="two"><div><label>Tu nombre</label><input id="st-by" autocomplete="name" /></div><div><label>&nbsp;</label><button type="button" class="btn" id="b-structure">Aprobar estructura y continuar</button></div></div>
      <div id="st-status" aria-live="polite"></div></div>`;
  }
  else if (st.currentStage === 'review' && ['waiting_approval', 'waiting_input'].includes(cur.status)) {
    const override = cur.status === 'waiting_input';
    action = `<div class="card"><h3>Aprobación editorial del guion</h3><p class="small">${esc(cur.note)}</p>
      ${files.script ? `<p class="small"><a href="${scriptHref(files.script)}">Leer el guion completo, la evaluación y las contradicciones →</a></p>` : ''}
      ${sbPreview}
      ${override ? '<p class="note small">El crítico no lo aprobó. Puedes pedir una corrección con tus notas, rechazarlo, o anular la revisión explicando por qué (queda registrado).</p>' : '<p class="small muted">No hay crítico activo: tú decides si el guion es coherente antes de gastar en audio.</p>'}
      <label>Nota editorial${override ? ' (obligatoria)' : ' (opcional)'}</label><textarea id="e-note" placeholder="${override ? 'Por qué se acepta pese a la evaluación…' : 'Ej.: revisado; la voz del cuarto queda como misterio abierto.'}"></textarea>
      <div class="two"><div><label>Tu nombre</label><input id="e-by" autocomplete="name" /></div><div><label>Escribe <code>${esc(id)}</code></label><input id="e-conf" autocapitalize="off" autocomplete="off" /></div></div>
      <div class="row" style="margin-top:10px"><button class="btn" id="b-editorial">${override ? 'Anular revisión y aprobar' : 'Aprobar guion'}</button></div></div>`;
  } else if (st.currentStage === 'approval_budget' && cur.status === 'waiting_approval') {
    const need = Number((cur.note || '').match(/--credits (\d+)/)?.[1] || 0);
    const av = sbOut?.av;
    action = `<div class="card"><h3>Aprobar presupuesto de audio</h3><p class="small">${esc(cur.note)}</p>
      ${sbPreview}
      ${av ? `<p class="small ${av.blocking || av.major ? 'note' : 'muted'}">Director audiovisual: ${av.blocking} bloqueante(s), ${av.major} grave(s), ${av.minor} menor(es)${av.missing?.length ? ' · faltan: ' + esc(av.missing.join(', ')) : ''}. ${files.script ? `<a href="${scriptHref(files.script)}">Ver detalle</a>` : ''}</p>` : ''}
      <div class="two"><div><label>Créditos máximos</label><input id="a-cred" type="number" min="1" value="${need || ''}" /></div>
      <div><label>Escribe <code>${esc(id)}</code> para confirmar</label><input id="a-conf" autocapitalize="off" autocomplete="off" /></div></div>
      <p class="small muted">Esto autoriza a gastar créditos de ElevenLabs en esta producción y la continúa.</p>
      <button class="btn" id="b-budget">Aprobar y continuar</button></div>`;
  } else if (st.currentStage === 'approval_publish' && cur.status === 'waiting_approval') {
    action = `<div class="card"><h3>Aprobar publicación</h3>
      <p class="small">Mira el video completo con sonido, revisa el control de calidad y los textos. Aprobar <b>no publica</b>: prepara la hoja de publicación manual.</p>
      <label>Escribe <code>${esc(id)}</code> para confirmar</label><input id="p-conf" autocapitalize="off" autocomplete="off" />
      <div class="row" style="margin-top:10px"><button class="btn" id="b-pub">Aprobar publicación</button></div></div>`;
  } else if (st.status === 'failed' || cur?.status === 'failed') {
    action = `<div class="card"><h3>Falló «${esc(d.labels[st.currentStage])}»</h3><p class="small">${esc(cur?.note || cur?.error || '')}</p>
      <button class="btn" id="b-retry">Reintentar desde esta etapa</button></div>`;
  } else if (cur?.status === 'waiting_input' && st.currentStage === 'script' && /Idea repetida/.test(cur.note || '')) {
    action = `<div class="card"><h3>Idea repetida</h3><p class="small">${esc(cur.note)}</p>
      <p class="small muted">Puedes rechazar la producción (abajo) o, si es una variación deliberada, autorizarla: se escribirá el guion igualmente y el crítico seguirá midiendo la repetición.</p>
      <div class="row"><input id="r-by" placeholder="Tu nombre" autocomplete="name" style="flex:1" /><button class="btn" id="b-repeat">Autorizar variación</button></div></div>`;
  } else if (cur?.status === 'waiting_input') {
    action = `<div class="note">${esc(cur.note || 'Falta material para continuar.')}</div>`;
  } else if (st.currentStage && ['pending', 'running'].includes(cur?.status)) {
    action = `<div class="card row between"><span>Lista para continuar en «${esc(d.labels[st.currentStage])}».</span><button class="btn" id="b-retry">Continuar</button></div>`;
  }

  const qc = d.qc;
  view.innerHTML = `
  <p class="small"><a href="#/revisar">← Revisar</a></p>
  <div class="row between"><h1>${esc(id)}</h1>${chip(st.status)}</div>
  <p class="sub">${esc(st.brief.channel)} · serie ${esc(st.brief.series)}${st.brief.idea ? ' · «' + esc(st.brief.idea.slice(0, 140)) + '»' : ''}</p>
  ${files.script ? `<p class="small"><a href="${scriptHref(files.script)}">Guion, evaluación narrativa y memoria →</a></p>` : ''}
  ${action}
  <div class="media" style="margin-top:14px">
    <div>${files.master ? `<video controls playsinline preload="metadata" ${files.cover ? `poster="${media(files.cover)}"` : ''} src="${media(files.master)}"></video><p class="small"><a href="${media(files.master)}" download>Descargar MP4</a></p>` : files.cover ? `<img src="${media(files.cover)}" alt="Portada" />` : empty('Todavía no hay video renderizado.')}</div>
    <div>
      <h2 style="margin-top:0">Etapas</h2>
      ${strip(d.stages.map((s) => st.stages[s].status), true)}
      <div class="stages">${d.stages.map((s) => `<div><b>${esc(d.labels[s])}</b> ${esc(STAGE_ST[st.stages[s].status])}</div>`).join('')}</div>
      ${cur?.note && !action.includes(esc(cur.note)) ? `<p class="small muted" style="margin-top:10px">${esc(cur.note)}</p>` : ''}
      <h2>Control de calidad</h2>
      ${qc ? `<div class="note ${qc.ok ? 'ok' : 'red'}">${qc.ok ? 'Sin fallos bloqueantes' : qc.blockingFailures + ' fallo(s) bloqueante(s)'} · ${qc.warnings} aviso(s) · ${qc.manual} revisión(es) manual(es)</div>
        <details><summary>Ver ${qc.items.length} comprobaciones</summary><ul class="qc small">${qc.items.map((i) => `<li>${{ pass: '✓', fail: '✗', warn: '!', manual: '👁' }[i.status] || '·'} ${esc(i.label)}${i.value !== undefined ? ` — <span class="muted">${esc(i.value)}</span>` : ''}</li>`).join('')}</ul></details>` : empty('Sin informe de calidad todavía.')}
    </div>
  </div>

  <h2>Publicación (manual)</h2>
  ${hasKit ? `<p class="small">${d.copyDraft ? '<span class="chip waiting">borrador automático</span> Revisa los textos antes de usarlos. ' : ''}
      <a href="${media(pubDir + '/LISTO-PARA-PUBLICAR.md')}" target="_blank">Hoja LISTO-PARA-PUBLICAR</a> ·
      <a href="${media(pubDir + '/subtitulos.srt')}" download>Subtítulos .srt</a> ·
      ${files.cover ? `<a href="${media(files.cover)}" download>Portada</a>` : ''}</p>
    ${d.packages.map((p) => `<details class="card"><summary>${esc(PLATFORM[p.platform])}</summary>
      ${p.package.title ? `<label>Título</label><div class="copy">${esc(p.package.title)}<button class="btn small ghost" data-copy="${esc(p.package.title)}">Copiar</button></div>` : ''}
      <label>Texto</label><div class="copy">${esc(p.caption)}<button class="btn small ghost" data-copy="${esc(p.caption)}">Copiar</button></div>
      ${p.package.firstComment || p.package.pinnedComment ? `<label>Comentario sugerido</label><div class="copy">${esc(p.package.firstComment || p.package.pinnedComment)}<button class="btn small ghost" data-copy="${esc(p.package.firstComment || p.package.pinnedComment)}">Copiar</button></div>` : ''}
      ${p.package.schedule?.suggested ? `<p class="small muted">Horario sugerido: ${esc(p.package.schedule.suggested || '')}</p>` : ''}
      ${st.approvals.publicacion ? `<form class="f-published row" data-platform="${esc(p.platform)}" style="margin-top:8px"><input name="url" type="url" placeholder="URL de la publicación" required style="flex:1" /><button class="btn small">Registrar publicada</button></form>` : ''}
    </details>`).join('')}` : empty('Los paquetes se generan en la etapa «' + (d.labels.packages || 'paquetes') + '».')}

  ${st.rejected ? '' : `<h2>Corregir o rechazar</h2>
  <div class="card"><h3>Pedir corrección</h3>
    <p class="small muted">El guionista automático reescribe el guion con tus notas y la producción vuelve a empezar desde el guion (el audio que no cambie se reutiliza). Gasta USD del guionista.</p>
    <textarea id="r-notes" placeholder="Ej.: el gancho tarda en llegar; que la voz de la puerta aparezca antes de los 3 s."></textarea>
    <div class="row" style="margin-top:8px"><button class="btn ghost" id="b-revise">Enviar al guionista</button></div></div>
  <div class="card"><h3>Rechazar</h3>
    <p class="small muted">La producción se archiva y no se vuelve a ejecutar.</p>
    <label>Motivo</label><input id="x-reason" />
    <label>Escribe <code>${esc(id)}</code> para confirmar</label><input id="x-conf" autocapitalize="off" autocomplete="off" />
    <div class="row" style="margin-top:8px"><button class="btn danger" id="b-reject">Rechazar episodio</button></div></div>`}

  ${(st.revisions || []).length ? `<h2>Correcciones</h2>${st.revisions.map((r) => `<div class="card small"><b>${when(r.at)}</b> · ${esc(r.by)}<br>${esc(r.notes)}</div>`).join('')}` : ''}

  <details class="card" style="margin-top:14px"><summary>Rehacer desde una etapa</summary>
    <p class="small muted">Vuelve a ejecutar desde la etapa elegida. El audio en caché se reutiliza; solo se gasta si el guion cambió.</p>
    <div class="row"><select id="rf-stage" style="flex:1">${d.stages.filter((s) => !s.startsWith('approval')).map((s) => `<option value="${esc(s)}">${esc(d.labels[s])}</option>`).join('')}</select><button class="btn small ghost" id="b-from">Rehacer</button></div></details>

  <h2>Actividad</h2>
  <div id="p-jobs"></div>
  <details class="card"><summary>Registro (${d.log.length} líneas)</summary><div class="log">${d.log.slice(-120).map((l) => `<div class="${esc(l.level)}">${esc((l.at || '').slice(11, 19))} ${esc(l.stage || '')} ${esc(l.msg)}</div>`).join('')}</div></details>`;

  renderJobs($('#p-jobs'), d.jobs, true);
  bindCopy(view);

  const on = (sel, fn) => $(sel) && ($(sel).onclick = (e) => fn(e.currentTarget));
  if ($('#st-box')) {
    const sf = cur.outputs.structure.file;
    api('/api/structure?path=' + encodeURIComponent(sf)).then((x) => ($('#st-box').innerHTML = structureCard(x, x.checks, x.critique ? [x.critique] : [], x.rubric))).catch((e) => ($('#st-box').innerHTML = `<div class="status err">${esc(e.message)}</div>`));
    on('#b-structure', async (b) => {
      const by = $('#st-by').value.trim();
      if (by.length < 2) return ($('#st-status').innerHTML = '<div class="status err">Escribe tu nombre.</div>');
      b.disabled = true;
      if (!(await ask('¿Aprobar esta estructura y continuar? Se escribe el guion audiovisual con ella (gasto del guionista dentro de sus límites).', 'Aprobar'))) return (b.disabled = false);
      try {
        await post('/api/structure/approve', { path: sf, by });
        await post(`/api/productions/${id}/run`, {});
        toast('Estructura aprobada; la producción continúa.');
        router();
      } catch (err) {
        $('#st-status').innerHTML = `<div class="status err">${esc(err.message)}</div>`;
        b.disabled = false;
      }
    });
  }
  on('#b-budget', (b) => act(b, () => post(`/api/productions/${id}/approve`, { what: 'presupuesto', credits: Number($('#a-cred').value), confirm: $('#a-conf').value.trim() }).then(() => post(`/api/productions/${id}/run`, {})), 'Presupuesto aprobado; producción en cola.').then((r) => r && router()));
  on('#b-pub', (b) => act(b, () => post(`/api/productions/${id}/approve`, { what: 'publicacion', confirm: $('#p-conf').value.trim() }).then(() => post(`/api/productions/${id}/run`, {})), 'Publicación aprobada: se prepara la exportación manual.').then((r) => r && router()));
  on('#b-editorial', (b) => act(b, () => post(`/api/productions/${id}/approve`, { what: 'editorial', note: $('#e-note').value.trim() || undefined, by: $('#e-by').value.trim(), confirm: $('#e-conf').value.trim() }).then(() => post(`/api/productions/${id}/run`, {})), 'Guion aprobado; la producción continúa.').then((r) => r && router()));
  on('#b-retry', (b) => act(b, () => post(`/api/productions/${id}/run`, {}), 'En cola.').then((r) => r && router()));
  on('#b-repeat', (b) => act(b, () => post(`/api/productions/${id}/allow-repeat`, { by: $('#r-by').value.trim() }).then(() => post(`/api/productions/${id}/run`, {})), 'Variación autorizada; la producción continúa.').then((r) => r && router()));
  on('#b-from', async (b) => (await ask(`¿Rehacer ${id} desde «${d.labels[$('#rf-stage').value]}»?`, 'Rehacer')) && act(b, () => post(`/api/productions/${id}/run`, { from: $('#rf-stage').value, force: true }), 'En cola.').then((r) => r && router()));
  on('#b-revise', (b) => act(b, () => post(`/api/productions/${id}/revise`, { notes: $('#r-notes').value }), 'Corrección enviada al guionista.').then((r) => r && router()));
  on('#b-reject', (b) => act(b, () => post(`/api/productions/${id}/reject`, { reason: $('#x-reason').value, confirm: $('#x-conf').value.trim() }), 'Episodio rechazado.').then((r) => r && router()));
  $$('.f-published').forEach((f) => (f.onsubmit = (e) => {
    e.preventDefault();
    act(submitter(e), () => post(`/api/productions/${id}/published`, { platform: f.dataset.platform, url: f.url.value }), 'Publicación registrada.');
  }));

  if (busy || cur?.status === 'running')
    setPoll(async () => {
      const n = await api('/api/productions/' + id);
      const still = n.jobs.some((j) => j.status === 'queued' || j.status === 'running');
      renderJobs($('#p-jobs'), n.jobs, true);
      if (!still) router();
    });
}

function renderJobs(el, jobs, open) {
  if (!el) return;
  el.innerHTML = jobs.length
    ? jobs.map((j) => `<details class="card" ${open && j.status === 'running' ? 'open' : ''}><summary>${esc(j.production)} · ${esc(j.args[0])} ${chip(j.status, JOB_ST)} <span class="muted small">${when(j.startedAt || j.queuedAt)}</span></summary>
        ${j.status === 'running' ? `<div class="row" style="margin:6px 0"><button class="btn small danger" data-stop="${esc(j.id)}">Detener</button></div>` : j.status === 'queued' ? `<div class="row" style="margin:6px 0"><button class="btn small ghost" data-stop="${esc(j.id)}">Quitar de la cola</button></div>` : ''}
        <div class="log">${j.tail.slice(-60).map((l) => `<div class="${/✖|error|Error/.test(l) ? 'error' : /⚠|aviso/i.test(l) ? 'warn' : ''}">${esc(l)}</div>`).join('') || '<div>(sin salida todavía)</div>'}</div></details>`).join('')
    : empty('Sin trabajos en esta sesión del servidor.');
  $$('[data-stop]', el).forEach((b) => (b.onclick = async (e) => {
    e.preventDefault();
    const running = b.classList.contains('danger');
    if (running && !(await ask('¿Detener este trabajo ahora? La etapa interrumpida se repetirá al continuar; el audio ya generado queda en caché.', 'Detener'))) return;
    act(b, () => post(`/api/jobs/${b.dataset.stop}/stop`, { confirm: running ? 'DETENER' : undefined }), running ? 'Trabajo detenido.' : 'Quitado de la cola.').then((r) => r && router());
  }));
}

/** Barra de control de la fábrica: estado, iniciar, pausar/reanudar. */
function controlBar(c) {
  return `<div class="card control ${c.paused ? 'paused' : ''}" id="control">
    <div class="row between"><div><b class="tab-label">${c.paused ? '⏸ Fábrica en pausa' : c.running ? '▶ Produciendo' : '● Fábrica lista'}</b>
      <div class="small muted">${c.running} trabajo(s) en curso · ${c.queued} en cola${c.paused && c.at ? ` · pausada ${when(c.at)}` : ''}</div></div>
    <div class="row">${c.paused ? '<button class="btn small" id="c-resume">Reanudar</button>' : '<button class="btn small ghost" id="c-pause">Pausar</button><button class="btn small" id="c-start">Iniciar</button>'}</div></div>
    <p class="small muted" style="margin:8px 0 0">${c.paused ? 'Nada nuevo arranca. Lo que estaba en curso termina su etapa y queda detenido.' : '«Iniciar» continúa las producciones detenidas que no esperan aprobación. «Pausar» deja terminar la etapa en curso y no empieza nada más.'}</p></div>`;
}
function bindControl() {
  const on = (sel, fn, msg) => $(sel) && ($(sel).onclick = (e) => act(e.currentTarget, fn, msg).then((r) => r && router()));
  on('#c-pause', () => post('/api/control/pause'), 'Fábrica en pausa.');
  on('#c-resume', () => post('/api/control/resume'), 'Fábrica reanudada.');
  on('#c-start', () => post('/api/control/start'), (r) => (r.started.length ? `En cola: ${r.started.join(', ')}` : 'No hay producciones detenidas que continuar.'));
}

/** Copia texto. En http:// (panel en la wifi de casa) el portapapeles moderno no existe: se usa el método clásico. */
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* sigue con el método clásico */
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

function bindCopy(root) {
  $$('[data-copy]', root).forEach((b) => (b.onclick = async (e) => {
    e.preventDefault();
    if (await copyText(b.dataset.copy)) toast('Copiado.');
    else toast('No se pudo copiar: mantén pulsado el texto para copiarlo.', true);
  }));
}

// ---------------------------------------------------------------------------
// Producir: ideas, guionista, lotes, calendario, límites
// ---------------------------------------------------------------------------
async function viewProduce() {
  const [sc, ideas, jobs, ctlRaw] = await Promise.all([api('/api/schedule'), api('/api/ideas'), api('/api/jobs'), api('/api/control')]);
  const ctl = { ...ctlRaw, running: jobs.filter((j) => j.status === 'running').length, queued: jobs.filter((j) => j.status === 'queued').length };
  const s = sc.schedule;
  const w = sc.writer;
  const writerBlocked = w.maxUsdPerDay <= 0 || w.maxUsdPerMonth <= 0;
  const seriesOpts = sc.series.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
  const pending = ideas.filter((i) => i.status === 'pending');
  let count = s.perDay;

  view.innerHTML = `
  <h1>Producir</h1>
  <p class="sub">De una idea a un episodio. Nada gasta dinero sin un límite autorizado por una persona.</p>
  ${controlBar(ctl)}

  <div class="card"><h3>Nueva idea</h3>
    <label for="i-series">Serie</label><select id="i-series">${seriesOpts}</select>
    <label for="i-idea">Idea o tema</label><textarea id="i-idea" placeholder="Ej.: una mujer recibe audios de WhatsApp grabados mañana."></textarea>
    <div class="two"><div><label for="i-dur">Duración (s)</label><input id="i-dur" type="number" min="15" max="180" value="${s.durationTarget}" /></div>
      <div><label for="i-notes">Notas (opcional)</label><input id="i-notes" /></div></div>
    <div class="row" style="margin-top:10px"><button class="btn" id="b-idea">Añadir a la cola</button><button class="btn ghost" id="b-check">¿Se repite?</button><button class="btn ghost" id="b-write" ${writerBlocked ? 'disabled' : ''}>Escribir guion ahora</button></div>
    <div id="i-check"></div>
    ${writerBlocked ? '<p class="note small">El guionista automático tiene un límite de 0 USD (diario o mensual): no escribe hasta que autorices un gasto en «Guionista automático».</p>' : ''}
  </div>

  <h2>Cola de ideas (${pending.length} pendientes)</h2>
  ${ideas.length ? `<div class="card scroll"><table><tr><th>Serie</th><th>Idea</th><th>Estado</th><th></th></tr>${ideas.slice(0, 40).map((i) => `<tr><td>${esc(i.series)}</td><td>${esc(i.idea)}</td><td>${esc({ pending: 'pendiente', in_production: 'en producción', done: 'hecha', discarded: 'descartada' }[i.status] || i.status)}${i.production ? `<br><a class="small" href="#/produccion/${esc(i.production)}">${esc(i.production)}</a>` : ''}</td><td>${i.status === 'pending' ? `<button class="btn small ghost" data-discard="${esc(i.id)}">Descartar</button>` : ''}</td></tr>`).join('')}</table></div>` : empty('No hay ideas en cola.')}

  <h2>Lote</h2>
  <div class="card">
    <p class="small muted">Cada video toma la siguiente idea de la cola según la rotación de series. Sin presupuesto autorizado, el lote escribe el guion (si el guionista tiene límite) y se detiene antes de gastar en audio.</p>
    <div class="row"><div class="seg" id="seg-count">${[3, 5, 10].map((n) => `<button data-n="${n}" class="${n === count ? 'on' : ''}">${n}</button>`).join('')}</div>
      <button class="btn ghost" id="b-plan">Ver plan</button><button class="btn" id="b-batch">Lanzar lote</button></div>
    <div id="plan" style="margin-top:10px"></div>
  </div>

  <h2>Calendario diario</h2>
  <form class="card" id="f-sched">
    ${sc.problems.length ? `<div class="note red small">${sc.problems.map(esc).join('<br>')}</div>` : ''}
    ${!sc.schedulerRunning ? '<div class="note small">El programador no corre en este servidor. Arranca el panel con <code>FACTORY_SCHEDULER=1</code> o usa el cron de <code>deploy/</code>; mientras tanto, lanza los lotes a mano.</div>' : '<div class="note ok small">Programador activo en este servidor.</div>'}
    <label class="check"><input type="checkbox" name="enabled" ${s.enabled ? 'checked' : ''} /> Producir un lote cada día</label>
    <div class="two"><div><label>Videos por día</label><select name="perDay">${[3, 5, 10].map((n) => `<option ${n === s.perDay ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label>Hora (${esc(s.timezone || 'local')})</label><input name="runAt" type="time" value="${esc(s.runAt)}" /></div></div>
    <div class="two"><div><label>Duración objetivo (s)</label><input name="durationTarget" type="number" min="15" max="180" value="${s.durationTarget}" /></div>
      <div><label>Detenerse después de</label><select name="stopAfter"><option value="packages" ${s.stopAfter === 'packages' ? 'selected' : ''}>paquetes (video listo para revisar)</option><option value="storyboard" ${s.stopAfter === 'storyboard' ? 'selected' : ''}>storyboard (sin gastar audio)</option></select></div></div>
    <label>Rotación de series (peso 0 = fuera)</label>
    ${s.rotation.map((r, k) => `<div class="row"><span style="flex:1">${esc(r.series)} <span class="muted small">(${esc(r.channel)})</span></span><input style="width:80px" type="number" min="0" max="10" name="w${k}" value="${r.weight}" /></div>`).join('')}
    <label>Plataformas</label>
    <div class="row">${Object.keys(PLATFORM).map((p) => `<label class="check"><input type="checkbox" name="pf" value="${p}" ${s.platforms.includes(p) ? 'checked' : ''} />${esc(PLATFORM[p])}</label>`).join('')}</div>
    <h3 style="margin-top:16px">Presupuesto automático de ElevenLabs</h3>
    <p class="small muted">Hoy: ${fmt(sc.creditsToday)} créditos · este mes: ${fmt(sc.creditsMonth)}. ${s.budget.setBy ? 'Autorizado por ' + esc(s.budget.setBy) + '.' : 'Sin autorización: 0 = siempre pide aprobación por episodio.'}</p>
    <div class="two"><div><label>Créditos por episodio</label><input name="perEp" type="number" min="0" value="${s.budget.maxCreditsPerEpisode}" /></div>
      <div><label>Créditos por día</label><input name="perDayCr" type="number" min="0" value="${s.budget.maxCreditsPerDay}" /></div></div>
    <label>Créditos por mes</label><input name="perMonthCr" type="number" min="0" value="${s.budget.maxCreditsPerMonth ?? 0}" />
    <p class="small muted">Los tres deben ser mayores que 0 para que el audio se apruebe solo; con cualquiera en 0, cada episodio te pide aprobación.</p>
    <div class="two"><div><label>Tu nombre (si cambias el presupuesto)</label><input name="by" autocomplete="name" /></div>
      <div><label>Escribe AUTORIZO GASTO</label><input name="confirm" autocapitalize="characters" autocomplete="off" /></div></div>
    <div class="row" style="margin-top:12px"><button class="btn">Guardar calendario</button></div>
  </form>

  <h2>Guionista automático</h2>
  <form class="card" id="f-writer">
    <p class="small">Hoy: <b>$${fmt(w.spentToday, 2)}</b> de $${fmt(w.maxUsdPerDay, 2)} · este mes: <b>$${fmt(w.spentMonth, 2)}</b> de $${fmt(w.maxUsdPerMonth, 2)} · clave en el servidor: ${w.apiKeyInEnv ? 'sí' : 'no (sirve también un perfil de <code>ant auth login</code>)'}</p>
    ${w.prices ? `<p class="small muted">Tarifas de ${esc(w.model)}: entrada $${w.prices.input}/MTok, salida $${w.prices.output}/MTok.</p>` : ''}
    <label>Modelo del guion audiovisual</label><select name="model">${MODELS.filter((m) => !w.models || w.models.includes(m)).map((m) => `<option value="${esc(m)}" ${m === w.model ? 'selected' : ''}>${esc(MODEL_LABEL[m] || m)}</option>`).join('')}</select>
    <label>Modelo de la estructura narrativa (la lógica, antes del guion)</label><select name="structureModel"><option value="" ${!w.structureModel ? 'selected' : ''}>El mismo del guion</option>${MODELS.filter((m) => !w.models || w.models.includes(m)).map((m) => `<option value="${esc(m)}" ${m === w.structureModel ? 'selected' : ''}>${esc(MODEL_LABEL[m] || m)}</option>`).join('')}</select>
    <p class="small muted">La estructura es una llamada corta: usar Opus solo aquí mejora la lógica con poco gasto extra. Sonnet sigue siendo la opción económica.</p>
    <div class="two"><div><label>Límite por día (USD, 0 = apagado)</label><input name="maxUsdPerDay" type="number" step="0.5" min="0" max="100" value="${w.maxUsdPerDay}" /></div>
      <div><label>Límite por mes (USD, 0 = apagado)</label><input name="maxUsdPerMonth" type="number" step="1" min="0" max="1000" value="${w.maxUsdPerMonth}" /></div></div>
    <label>Límite por guion (USD)</label><input name="maxUsdPerScript" type="number" step="0.05" min="0.05" max="5" value="${w.maxUsdPerScript}" />
    <div class="two"><div><label>Tu nombre</label><input name="by" autocomplete="name" /></div><div><label>Escribe AUTORIZO GASTO</label><input name="confirm" autocapitalize="characters" autocomplete="off" /></div></div>
    <div class="row" style="margin-top:12px"><button class="btn">Guardar límites</button></div>
  </form>

  <h2>Cola de trabajos</h2>
  <div id="jobs"></div>`;

  renderJobs($('#jobs'), jobs);
  bindControl();
  const readIdea = () => ({ series: $('#i-series').value, idea: $('#i-idea').value.trim(), notes: $('#i-notes').value.trim() || undefined, durationTarget: Number($('#i-dur').value) || undefined });
  $('#b-idea').onclick = (e) => act(e.currentTarget, () => post('/api/ideas', readIdea()), 'Idea añadida a la cola.').then((r) => r && router());
  $('#b-write').onclick = (e) => act(e.currentTarget, () => post('/api/write', readIdea()), 'Guionista en marcha: mira la cola de trabajos.').then((r) => r && router());
  $$('[data-discard]').forEach((b) => (b.onclick = () => act(b, () => post(`/api/ideas/${b.dataset.discard}/discard`), 'Idea descartada.').then((r) => r && router())));
  $$('#seg-count button').forEach((b) => (b.onclick = (e) => {
    e.preventDefault();
    count = Number(b.dataset.n);
    $$('#seg-count button').forEach((x) => x.classList.toggle('on', x === b));
  }));
  $('#b-plan').onclick = (e) => act(e.currentTarget, async () => {
    const r = await post('/api/batch', { count, dryRun: true });
    $('#plan').innerHTML = r.plan.length ? `<ol class="small">${r.plan.map((p) => `<li><b>${esc(p.series)}</b>: ${esc(p.idea)}</li>`).join('')}</ol>${r.plan.length < count ? `<p class="small muted">Solo hay ${r.plan.length} idea(s) disponibles para ${count} videos.</p>` : ''}` : empty('La cola de ideas está vacía.');
  });
  $('#b-check').onclick = (e) => act(e.currentTarget, () => post('/api/ideas/check', { series: $('#i-series').value, idea: $('#i-idea').value })).then((r) => {
    if (!r) return;
    const lvl = { repetida: ['failed', 'Repetida: se parece demasiado a algo existente. La producción se detendría antes de escribir.'], parecida: ['waiting', 'Parecida: conviene darle un giro distinto.'], nueva: ['done', 'Nueva: no se parece a guiones, ideas en cola ni episodios planificados.'] }[r.level];
    $('#i-check').innerHTML = `<div class="note small"><span class="chip ${lvl[0]}">${esc(r.level)}</span> ${esc(lvl[1])}${r.matches.length ? `<ul>${r.matches.slice(0, 4).map((m) => `<li>${fmt(m.score * 100)} % · ${esc(m.kind)} ${esc(m.against)}: «${esc(m.text.slice(0, 120))}»</li>`).join('')}</ul>` : ''}</div>`;
  });
  $('#b-batch').onclick = async (e) => { const b = e.currentTarget; if (b.disabled) return; b.disabled = true; const ok = await ask(`¿Lanzar un lote de ${count} videos? Respeta los límites de gasto configurados.`, 'Lanzar lote'); b.disabled = false; return ok && act(b, () => post('/api/batch', { count }), 'Lote en cola.').then((r) => r && router()); };

  $('#f-sched').onsubmit = (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const schedule = {
      enabled: f.enabled.checked,
      perDay: Number(f.perDay.value),
      runAt: f.runAt.value,
      durationTarget: Number(f.durationTarget.value),
      stopAfter: f.stopAfter.value,
      rotation: s.rotation.map((r, k) => ({ ...r, weight: Number(f['w' + k].value) })),
      platforms: $$('input[name=pf]:checked', f).map((x) => x.value),
      budget: { maxCreditsPerEpisode: Number(f.perEp.value), maxCreditsPerDay: Number(f.perDayCr.value), maxCreditsPerMonth: Number(f.perMonthCr.value) },
    };
    act(submitter(e), () => put('/api/schedule', { schedule, by: f.by.value, confirm: f.confirm.value.trim() }), 'Calendario guardado.').then((r) => r && router());
  };
  $('#f-writer').onsubmit = (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    act(submitter(e), () => put('/api/writer', { model: f.model.value, structureModel: f.structureModel.value, maxUsdPerDay: Number(f.maxUsdPerDay.value), maxUsdPerMonth: Number(f.maxUsdPerMonth.value), maxUsdPerScript: Number(f.maxUsdPerScript.value), by: f.by.value, confirm: f.confirm.value.trim() }), 'Límites del guionista guardados.').then((r) => r && router());
  };
  setPoll(async () => renderJobs($('#jobs'), await api('/api/jobs')));
}

// ---------------------------------------------------------------------------
// Series y continuidad
// ---------------------------------------------------------------------------
async function viewSeries() {
  const [list, arch] = await Promise.all([api('/api/series'), api('/api/series-archive')]);
  view.innerHTML = `<h1>Series</h1><p class="sub">Identidad, reparto, episodios y continuidad de cada serie activa.</p>
  ${list.length ? '' : `<div class="card" id="no-series"><p><b>No hay series activas.</b></p><p class="small muted">Crea una serie nueva abajo o restaura una de las archivadas.</p></div>`}
  ${list.map((s) => `<a class="card prod" style="grid-template-columns:1fr" href="#/series/${esc(s.id)}"><div class="row between"><h3>${esc(s.title)}</h3><span class="chip">${esc(s.style?.look ?? s.style)}</span></div>
    <div class="row" style="gap:6px;margin:4px 0"><span class="chip">${esc(s.narrative.label)}</span>${s.narrative.status ? `<span class="chip ${ISTATE_CLS[s.narrative.status.state] || ''}">${esc(s.narrative.status.label)}</span>` : ''}</div>
    <div class="muted small">${s.cast.length} voces · ${s.episodes.length} episodio(s) · ${s.scripts.length} guion(es)${s.bible ? ' · biblia' : ''}</div></a>`).join('')}
  <h2>Crear serie</h2>
  <details class="card" id="new-series"><summary>Nueva serie</summary><div id="ns-form" class="small muted">Cargando opciones…</div></details>
  ${list.length ? `<details class="card" id="archive-all"><summary>Archivar todas las series activas (${list.length})</summary><form id="f-archive-all">
    <p class="small muted">Las series archivadas desaparecen de producción, revisión, lotes y selección de series, y no pueden gastar créditos. No se borra nada: episodios, guiones, producciones, audio, ideas y gastos se conservan y se recuperan al restaurar.</p>
    <input name="reason" placeholder="Motivo (opcional)" />
    <label>Para confirmar, escribe ARCHIVAR TODAS</label><input name="confirm" autocapitalize="characters" autocomplete="off" />
    <div class="row" style="margin-top:6px"><input name="by" placeholder="Tu nombre" autocomplete="name" style="flex:1" /><button class="btn small danger">Archivar todas</button></div></form></details>` : ''}

  <h2>Series archivadas</h2>
  <div id="archived">${arch.series.length ? arch.series.map((a) => `<div class="card archived" data-series="${esc(a.series)}"><div class="row between"><h3>${esc(a.title)}</h3><span class="chip">archivada</span></div>
    <p class="small muted">${esc(a.series)} · archivada por ${esc(a.by)} el ${esc(when(a.at))}${a.reason ? ' — ' + esc(a.reason) : ''}</p>
    <p class="small">Conserva ${a.episodes} episodio(s), ${a.scripts} guion(es), ${a.productions} producción(es) y ${a.ideasPending} idea(s) pendiente(s).${a.exists ? '' : ' <b>Su carpeta ya no existe: no se puede restaurar.</b>'}</p>
    ${a.exists ? `<form class="f-restore row" data-series="${esc(a.series)}" data-title="${esc(a.title)}"><input name="by" placeholder="Tu nombre" autocomplete="name" style="flex:1" /><button class="btn small">Restaurar</button></form>` : ''}</div>`).join('') : empty('No hay series archivadas.')}</div>`;
  const fa = $('#f-archive-all');
  if (fa) fa.onsubmit = async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const btn = submitter(e);
    if (f.confirm.value.trim() !== 'ARCHIVAR TODAS') return toast('Para confirmar, escribe exactamente: ARCHIVAR TODAS', true);
    if (!(await ask(`¿Archivar las ${list.length} series activas? Dejarán de aparecer y no podrán gastar hasta que las restaures. No se borra nada.`, 'Archivar todas'))) return;
    act(btn, () => post('/api/series-archive/all', { by: f.by.value, reason: f.reason.value.trim() || undefined, confirm: f.confirm.value.trim() }), (r) => `${r.archived.length} serie(s) archivada(s).`).then((r) => r && router());
  };
  view.querySelectorAll('.f-restore').forEach((f) => (f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = submitter(e);
    if (!(await ask(`¿Restaurar «${f.dataset.title}»? Vuelve con sus episodios, guiones, producciones e ideas tal como estaban.`, 'Restaurar'))) return;
    act(btn, () => post(`/api/series-archive/${f.dataset.series}/restore`, { by: f.by.value }), 'Serie restaurada.').then((r) => r && router());
  }));
  $('#new-series').addEventListener('toggle', async () => {
    const box = $('#ns-form');
    if (box.dataset.loaded) return;
    const o = await api('/api/genres');
    box.dataset.loaded = '1';
    box.className = '';
    box.innerHTML = `<form id="f-ns">
      <p class="small muted">Crea series/&lt;id&gt;/ con series.json, un esqueleto de biblia y el narrador. No escribe episodios ni gasta créditos. Los personajes y escenarios nuevos se programan aparte (skills character-designer y environment-designer).</p>
      <div class="two"><div><label>Identificador</label><input name="id" placeholder="mi-serie" pattern="[a-z0-9\\-]{3,40}" autocapitalize="off" required /></div><div><label>Título</label><input name="title" required /></div></div>
      <label>Subtítulo (opcional)</label><input name="subtitle" />
      <div class="two"><div><label>Género narrativo</label><select name="genre">${Object.entries(o.genres).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')}</select></div>
        <div><label>Estilo visual</label><select name="look">${o.looks.map((l) => `<option>${esc(l)}</option>`).join('')}</select></div></div>
      <div class="two"><div><label>Canal</label><select name="channel">${o.channels.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}${c.status !== 'active' ? ' (' + esc(c.status) + ')' : ''}</option>`).join('')}</select></div>
        <div><label>Voz del narrador</label><select name="narratorVoice">${o.voices.map((v) => `<option value="${esc(v.id)}">${esc(v.label)}</option>`).join('')}</select></div></div>
      <label>Modalidad narrativa</label><select name="narrativeMode">${Object.entries(MODES).map(([k, v]) => `<option value="${k}"${k === 'lineal' ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>
      <div class="row" style="margin-top:10px"><input name="by" placeholder="Tu nombre" autocomplete="name" style="flex:1" /><button class="btn">Crear serie</button></div></form>`;
    $('#f-ns').onsubmit = (e) => {
      e.preventDefault();
      const f = e.currentTarget;
      act(submitter(e), () => post('/api/series', { id: f.id.value.trim(), title: f.title.value.trim(), subtitle: f.subtitle.value.trim() || undefined, genre: f.genre.value, look: f.look.value, channel: f.channel.value, narratorVoice: f.narratorVoice.value, narrativeMode: f.narrativeMode.value, by: f.by.value }), 'Serie creada.').then((r) => r && (location.hash = '#/series/' + r.series));
    };
  });
}

async function viewSeriesDetail(id) {
  const [list, cont, scripts] = await Promise.all([api('/api/series'), api('/api/continuity/' + id), api(`/api/series/${id}/scripts`)]);
  const s = list.find((x) => x.id === id);
  if (!s) throw new Error('Serie inexistente o archivada (restáurala en Series → Series archivadas).');
  const mem = cont.memory;
  const nar = s.narrative;
  const interactive = nar.mode === 'interactiva';
  const polls = interactive ? await api(`/api/series/${id}/polls`) : null;
  view.innerHTML = `
  <p class="small"><a href="#/series">← Series</a></p>
  <h1>${esc(s.title)}</h1><p class="sub">${esc(s.subtitle || '')} · estilo ${esc(s.style?.look ?? s.style)}</p>

  <h2>Modalidad narrativa</h2>
  <div class="card" id="mode-card"><div class="row between"><h3>${esc(nar.label)}</h3><span class="muted small">${nar.origin === 'serie' ? `fijada por ${esc(nar.setBy || '?')}` : nar.origin === 'canal' ? 'por su canal' : 'por defecto'}</span></div>
    <p class="small">${esc(nar.description)}</p>
    ${nar.status ? `<p><span class="chip ${ISTATE_CLS[nar.status.state] || ''}" id="istate">${esc(nar.status.label)}</span></p><p class="small">${esc(nar.status.detail)}</p>` : ''}
    <details><summary>Cambiar modalidad</summary><form id="f-mode">
      <select name="mode">${Object.entries(MODES).map(([k, v]) => `<option value="${k}"${k === nar.mode ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>
      <p class="small muted">Interactiva: un capítulo a la vez, solo con el resultado real de la encuesta. Lineal: continuidad tradicional. Antología: historias independientes con la misma identidad. Independiente: videos autónomos. No borra episodios ni memoria.</p>
      <div class="row" style="margin-top:6px"><input name="by" placeholder="Tu nombre" autocomplete="name" style="flex:1" /><button class="btn small">Guardar modalidad</button></div></form></details></div>
  ${interactive ? pollsSection(polls) : ''}

  <h2>Guiones</h2>
  ${scripts.length ? scripts.map((g) => `<div class="card"><div class="row between"><a href="${scriptHref(g.file)}"><h3>${g.number ?? '—'}. ${esc(g.title)}</h3></a>
      ${g.critique ? `<span class="chip ${VERDICT_CLS[g.critique.verdict]}">${esc(g.critique.total)}/100 · ${esc(VERDICT[g.critique.verdict])}</span>` : '<span class="chip">sin evaluar</span>'}</div>
    <p class="small">${esc(g.logline)}</p>
    <p class="small muted">${g.production ? `Producción <a href="#/produccion/${esc(g.production.id)}">${esc(g.production.id)}</a> · ${esc(STATUS[g.production.status] || g.production.status)}` : 'Sin producción'}${g.review ? ` · revisión: ${esc(OUTCOME[g.review.outcome] || g.review.outcome)}` : ''}${g.versions ? ` · ${g.versions} versión(es) archivada(s)` : ''}</p>
    <div class="row"><a class="btn small ghost" href="${scriptHref(g.file)}">Ver guion y evaluación</a>${g.production ? '' : `<button class="btn small" data-produce="${esc(g.file)}">Producir video</button>`}</div></div>`).join('') : empty('Sin guiones estructurados.')}

  <h2>Memoria narrativa y temporada</h2>
  <div class="card row between"><span class="small">Cronología, personajes, pistas, misterios, reglas y decisiones (canon, borrador, hipótesis).</span><a class="btn small ghost" href="#/series/${esc(id)}/memoria">Abrir memoria</a></div>
  <div class="card row between"><span class="small">Director creativo: arco de temporada, misterios planificados, qué aporta cada episodio y lo que dice la audiencia.</span><a class="btn small ghost" href="#/series/${esc(id)}/temporada">Planificar temporada</a></div>

  <h2>Continuidad</h2>
  <div class="card">${interactive ? `<p>${esc(nar.status?.label || '')}</p>` : mem.next.mustContinue ? `<p><b>El episodio ${mem.next.number} debe continuar:</b> ${esc(mem.next.mustContinue)}</p>` : `<p>Próximo episodio: ${mem.next.number}. Sin decisión pendiente.</p>`}
    <p class="small muted">El guionista recibe esta memoria (episodios, decisiones, votos, personajes y escenarios) en cada guion nuevo.</p></div>
  ${mem.episodes.map((e) => `<div class="card"><div class="row between"><h3>${e.number}. ${esc(e.title)}</h3><span class="muted small">${esc(e.id)}</span></div>
    ${e.logline ? `<p class="small">${esc(e.logline)}</p>` : ''}
    ${e.decision ? `<p class="small"><b>Decisión:</b> ${esc(e.decision.question)} ${e.decision.options.map((o) => `<span class="chip ${e.vote?.winner === o.key ? 'done' : ''}">${esc(o.key)}. ${esc(o.label)}</span>`).join(' ')}</p>
      ${e.vote ? `<p class="small">${e.vote.source === 'editorial' ? 'Decisión <b>editorial</b>' : 'Ganó'} <b>${esc(e.vote.winner)}</b>${e.vote.tally ? ' (' + esc(e.vote.tally) + ')' : ''}${e.vote.note ? ' — ' + esc(e.vote.note) : ''}.</p>` : interactive ? '<p class="note small">Sin resultado real. En una serie interactiva se registra con la encuesta (arriba), por plataforma; una decisión editorial no sustituye al público.</p>' : `<p class="note small">Sin votos registrados. No se inventa un resultado: registra el recuento real o, si no hubo votos, una decisión editorial con su motivo.</p>
      <form class="f-vote" data-ep="${esc(e.id)}"><div class="row"><select name="source" style="width:150px"><option value="publico">Votos del público</option><option value="editorial">Decisión editorial</option></select><select name="winner" style="width:80px">${e.decision.options.map((o) => `<option>${esc(o.key)}</option>`).join('')}</select></div>
        <input name="tally" placeholder="Recuento real (ej.: A 120 · B 80, comentarios del 14/12)" />
        <input name="note" placeholder="Motivo (obligatorio si es editorial)" />
        <div class="row" style="margin-top:6px"><input name="by" placeholder="Tu nombre" style="flex:1" autocomplete="name" /><button class="btn small">Registrar</button></div></form>`}` : ''}
    <p class="small muted">Personajes: ${esc(e.characters.join(', ') || '—')} · escenarios: ${esc(e.sets.join(', ') || '—')}</p></div>`).join('') || empty('Sin episodios.')}

  <h2>Reparto y voces</h2>
  <div class="card scroll"><table><tr><th>Papel</th><th>Personaje</th><th>Voz</th><th>Efecto</th></tr>${s.cast.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.character || '— (solo voz)')}</td><td class="mono">${esc(c.voiceId)}<br><span class="muted">${esc(c.model || '')}</span></td><td>${esc(c.fx || '—')}</td></tr>`).join('')}</table></div>
  ${cont.characters.length ? `<h3 style="margin-top:12px">Personajes creados por datos</h3><div class="card small">${cont.characters.map((c) => `<b>${esc(c.name)}</b> (${esc(c.id)}): ${esc(c.description)}`).join('<br>')}</div>` : ''}

  <h2>Episodios</h2>
  <div class="card scroll"><table><tr><th>#</th><th>Título</th><th>Duración</th></tr>${s.episodes.sort((a, b) => a.number - b.number).map((e) => `<tr><td>${e.number}</td><td>${esc(e.title)}<br><span class="muted small mono">${esc(e.file)}</span></td><td>${e.duration ? fmt(e.duration, 1) + ' s' : '—'}</td></tr>`).join('')}</table></div>

  <h2>Identidad</h2>
  <details class="card"><summary>Editar título, subtítulo, género y estilo</summary><form id="f-ident">
    <div class="two"><div><label>Título</label><input name="title" value="${esc(s.title)}" /></div><div><label>Subtítulo</label><input name="subtitle" value="${esc(s.subtitle || '')}" /></div></div>
    <div class="two"><div><label>Género</label><select name="genre" id="ident-genre"><option value="">(sin cambio)</option></select></div><div><label>Estilo visual</label><select name="look" id="ident-look"><option value="">(sin cambio)</option></select></div></div>
    <p class="small muted">Cambiar el estilo afecta a los episodios que se rendericen de nuevo. El reparto y las voces se editan en series.json (skill voice-director).</p>
    <div class="row" style="margin-top:8px"><input name="by" placeholder="Tu nombre" autocomplete="name" style="flex:1" /><button class="btn small">Guardar identidad</button></div></form></details>

  ${s.bible ? `<h2>Biblia visual</h2><details class="card" id="bible"><summary>Abrir biblia</summary><div class="copy small" id="bible-text">Cargando…</div></details>` : ''}

  <h2>Archivar</h2>
  <details class="card" id="archive-one"><summary>Archivar esta serie</summary><form id="f-archive">
    <p class="small muted">Deja de aparecer en producción, revisión, lotes y selección de series, y no puede gastar créditos. No se borra nada; se restaura desde Series → Series archivadas.</p>
    <input name="reason" placeholder="Motivo (opcional)" />
    <div class="row" style="margin-top:6px"><input name="by" placeholder="Tu nombre" autocomplete="name" style="flex:1" /><button class="btn small danger">Archivar serie</button></div></form></details>`;
  $('#f-archive').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const btn = submitter(e);
    if (!(await ask(`¿Archivar «${s.title}»? Sus producciones e ideas pendientes quedan ocultas y sin gasto hasta que la restaures. No se borra nada.`, 'Archivar'))) return;
    act(btn, () => post(`/api/series-archive/${id}`, { by: f.by.value, reason: f.reason.value.trim() || undefined }), 'Serie archivada.').then((r) => r && (location.hash = '#/series'));
  };

  $('#f-mode').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const btn = submitter(e);
    if (f.mode.value === nar.mode) return toast('Esa ya es la modalidad de la serie.');
    if (!(await ask(`¿Cambiar «${s.title}» a ${MODES[f.mode.value]}? Cambia qué continuidad recibe el guionista y qué controles se aplican. No borra episodios ni memoria.`, 'Cambiar modalidad'))) return;
    act(btn, () => put(`/api/series/${id}/mode`, { mode: f.mode.value, by: f.by.value }), 'Modalidad guardada.').then((r) => r && router());
  };
  bindPolls(id, polls);
  $$('.f-vote').forEach((f) => (f.onsubmit = (e) => {
    e.preventDefault();
    act(submitter(e), () => post(`/api/continuity/${id}/vote`, { episode: f.dataset.ep, winner: f.winner.value, source: f.source.value, tally: f.tally.value || undefined, note: f.note.value || undefined, by: f.by.value }), 'Registrado: el próximo guion continuará esa opción.').then((r) => r && router());
  }));
  bindProduce();
  api('/api/genres').then((o) => {
    const gs = $('#ident-genre'), ls = $('#ident-look');
    if (!gs) return;
    gs.innerHTML += Object.entries(o.genres).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('');
    ls.innerHTML += o.looks.map((l) => `<option>${esc(l)}</option>`).join('');
  }).catch(() => {});
  $('#f-ident').onsubmit = (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    act(submitter(e), () => put('/api/series/' + id, { title: f.title.value.trim() || undefined, subtitle: f.subtitle.value.trim(), genre: f.genre.value || undefined, look: f.look.value || undefined, by: f.by.value }), 'Identidad guardada.').then((r) => r && router());
  };
  if ($('#bible')) $('#bible').addEventListener('toggle', async () => {
    if ($('#bible-text').dataset.loaded) return;
    const f = await api('/api/file?path=' + encodeURIComponent(s.bible));
    $('#bible-text').textContent = f.content;
    $('#bible-text').dataset.loaded = '1';
  });
}

// ---------------------------------------------------------------------------
// Modalidad narrativa y encuestas reales (series interactivas)
const MODES = { interactiva: 'Serie interactiva', lineal: 'Serie lineal', antologia: 'Antología', independiente: 'Video independiente' };
const ISTATE_CLS = { listo: 'done', en_produccion: 'active', esperando_publicacion: 'waiting', esperando_votos: 'waiting', empate: 'failed', borrador_invalidado: 'failed' };
const PLATFORM_NAME = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube' };
const EP_ST = { draft: 'borrador', approved: 'aprobado (sin publicar)', published: 'publicado', rejected: 'rechazado' };

function pollsSection(p) {
  if (!p.episodes.length) return `<h3 style="margin-top:12px">Encuestas</h3>${empty('Ningún episodio plantea todavía una decisión A/B.')}`;
  return `<h3 style="margin-top:12px">Encuestas del público</h3>
  <p class="small muted">Registra los votos REALES de cada plataforma (con la URL o dónde se contaron) y cierra la encuesta cuando termine. Empate o cero votos: la serie sigue detenida. Nada se inventa ni se decide solo.</p>
  ${p.episodes.map((e) => {
    const poll = p.polls.find((x) => x.episode === e.id);
    const t = poll?.totals;
    const published = e.status === 'published';
    return `<div class="card poll" data-ep="${esc(e.id)}"><div class="row between"><h3>${e.number}. ${esc(e.title)}</h3><span class="chip ${published ? 'published' : 'waiting'}">${esc(EP_ST[e.status] || e.status)}</span></div>
      <p class="small"><b>${esc(e.decision.question)}</b> ${e.decision.options.map((o) => `<span class="chip ${e.vote?.winner === o.key ? 'done' : ''}">${esc(o.key)}. ${esc(o.label)}</span>`).join(' ')}</p>
      ${poll?.counts.length ? `<div class="scroll"><table><tr><th>Plataforma</th><th>A</th><th>B</th><th>Fuente</th></tr>${poll.counts.map((c) => `<tr><td>${esc(PLATFORM_NAME[c.platform] || c.platform)}</td><td class="mono">${esc(c.A)}</td><td class="mono">${esc(c.B)}</td><td class="small">${esc(c.source)}<br><span class="muted">${esc(c.by)} · ${when(c.at)}</span></td></tr>`).join('')}<tr><td><b>Total</b></td><td class="mono"><b>${esc(t.A)}</b></td><td class="mono"><b>${esc(t.B)}</b></td><td></td></tr></table></div>` : '<p class="small muted">Sin recuentos registrados.</p>'}
      ${poll?.closed ? `<p class="small"><span class="chip ${poll.closed.result === 'ganador' ? 'done' : 'failed'}">${poll.closed.result === 'ganador' ? 'Ganó ' + esc(poll.closed.winner) : poll.closed.result === 'empate' ? 'Empate' : 'Sin votos'}</span> Encuesta cerrada por ${esc(poll.closed.by)} · ${when(poll.closed.at)}${poll.closed.result !== 'ganador' ? ' — la serie sigue detenida.' : ''}</p>
        <details><summary>Reabrir para corregir un recuento</summary><form class="f-reopen"><input name="reason" placeholder="Motivo (obligatorio)" /><div class="row" style="margin-top:6px"><input name="by" placeholder="Tu nombre" autocomplete="name" style="flex:1" /><button class="btn small ghost">Reabrir encuesta</button></div></form></details>`
      : published ? `<form class="f-poll"><div class="two"><div><label>Plataforma</label><select name="platform">${p.platforms.map((x) => `<option value="${x}">${esc(PLATFORM_NAME[x] || x)}</option>`).join('')}</select></div><div class="two"><div><label>Votos A</label><input name="A" type="number" min="0" step="1" inputmode="numeric" required /></div><div><label>Votos B</label><input name="B" type="number" min="0" step="1" inputmode="numeric" required /></div></div></div>
          <label>Fuente</label><input name="source" placeholder="URL de la encuesta o dónde se contó" required />
          <div class="row" style="margin-top:6px"><input name="by" placeholder="Tu nombre" autocomplete="name" style="flex:1" /><button class="btn small">Guardar recuento</button></div></form>
          ${poll?.counts.length ? `<form class="f-close"><div class="row" style="margin-top:8px"><input name="by" placeholder="Tu nombre" autocomplete="name" style="flex:1" /><button class="btn small ghost">Cerrar encuesta</button></div></form>` : ''}`
      : '<p class="note small">Primero publica el capítulo y registra su URL (Producción → Distribución). Solo se cuentan votos de un capítulo publicado.</p>'}</div>`;
  }).join('')}`;
}

function bindPolls(id, p) {
  if (!p) return;
  $$('.poll').forEach((card) => {
    const ep = card.dataset.ep;
    const fp = $('.f-poll', card), fc = $('.f-close', card), fr = $('.f-reopen', card);
    if (fp) fp.onsubmit = (e) => {
      e.preventDefault();
      act(submitter(e), () => post(`/api/series/${id}/polls`, { episode: ep, platform: fp.platform.value, A: fp.A.value, B: fp.B.value, source: fp.source.value, by: fp.by.value }), 'Recuento guardado (la encuesta sigue abierta).').then((r) => r && router());
    };
    if (fc) fc.onsubmit = async (e) => {
      e.preventDefault();
      const btn = submitter(e);
      if (!(await ask('¿Cerrar la encuesta con estos recuentos? Si hay un ganador claro se registra como voto del público y el guionista continuará esa opción. Si hay empate o no hay votos, la serie queda detenida.', 'Cerrar encuesta'))) return;
      act(btn, () => post(`/api/series/${id}/polls/close`, { episode: ep, by: fc.by.value }), 'Encuesta cerrada.').then((r) => r && router());
    };
    if (fr) fr.onsubmit = async (e) => {
      e.preventDefault();
      const btn = submitter(e);
      if (!(await ask('¿Reabrir la encuesta? Se anula el voto registrado y los borradores escritos desde él quedan invalidados.', 'Reabrir'))) return;
      act(btn, () => post(`/api/series/${id}/polls/reopen`, { episode: ep, by: fr.by.value, reason: fr.reason.value }), 'Encuesta reabierta.').then((r) => r && router());
    };
  });
}

// ---------------------------------------------------------------------------
// Estudio narrativo: guion completo, crítico, correcciones, memoria y agentes
// ---------------------------------------------------------------------------
function bindProduce(root = view) {
  $$('[data-produce]', root).forEach((b) => (b.onclick = async () => {
    if (b.disabled) return;
    b.disabled = true;
    const ok = await ask('¿Producir video con este guion? Se reutiliza tal cual (no se vuelve a escribir ni a cobrar). La producción se detendrá antes de gastar en audio hasta que lo apruebes.', 'Producir video');
    b.disabled = false;
    if (!ok) return;
    act(b, () => post('/api/script/produce', { path: b.dataset.produce }), 'Producción creada con el guion existente.').then((r) => r && (location.hash = '#/produccion/' + r.id));
  }));
}

const KIND = { contradiccion: 'contradicción', debilidad: 'debilidad', misterio_intencional: 'misterio intencional', pista_deliberada: 'pista deliberada', preferencia: 'preferencia' };
const findingRow = (f) => `<li><span class="chip ${SEV_CLS[f.severity] || ''}">${esc(SEV[f.severity] || f.severity)}</span>${f.kind ? ` <span class="chip">${esc(KIND[f.kind] || f.kind)}</span>` : ''} <b>${esc(f.type || f.code)}</b>${f.scenes?.length ? ` <span class="muted">(${esc(f.scenes.join(', '))})</span>` : ''}<br>${esc(f.evidence || f.text)}${f.conflictsWith ? `<br><span class="muted">Choca con: ${esc(f.conflictsWith)}</span>` : ''}${f.fix ? `<br><i>Corrección propuesta:</i> ${esc(f.fix)}` : ''}</li>`;

function critiqueCard(c, rubric) {
  return `<div class="card">
    <div class="row between"><h3>${esc(c.total)}/100 · mínimo ${esc(c.minScore)}</h3><span class="chip ${VERDICT_CLS[c.verdict]}">${esc(VERDICT[c.verdict])}</span></div>
    <p class="small muted">${when(c.at)} · ${esc(c.model)} · ${c.usd ? '$' + fmt(c.usd, 4) : 'sin costo'}${c.cached ? ' · de caché' : ''}</p>
    ${c.reasons?.length ? `<div class="note ${c.verdict === 'aprobado' ? 'ok' : 'red'} small">${c.reasons.map(esc).join('<br>')}</div>` : ''}
    ${c.summary ? `<p>${esc(c.summary)}</p>` : ''}
    <div class="scroll"><table><tr><th>Criterio</th><th>Puntos</th><th>Evidencia</th></tr>${rubric.map((r) => { const x = c.scores[r.key] || { score: 0, evidence: [] }; return `<tr><td>${esc(r.label)}</td><td class="mono">${fmt(x.score, 1)}/${r.max}</td><td class="small">${(x.evidence || []).map(esc).join('<br>') || '—'}</td></tr>`; }).join('')}</table></div>
    ${c.findings.length ? `<h3 style="margin-top:12px">Contradicciones y problemas (${c.findings.length})</h3><ul class="small findings">${c.findings.map(findingRow).join('')}</ul>` : '<p class="small muted">El crítico no señaló contradicciones.</p>'}
    ${c.discardedFixes?.length ? `<p class="small muted">${c.discardedFixes.length} propuesta(s) del crítico descartada(s) por introducir reglas nuevas del universo.</p>` : ''}
    ${c.corrections?.length ? `<details><summary>Propuestas de corrección (${c.corrections.length})</summary><ul class="small">${c.corrections.map((k) => `<li><b>${esc(k.scene)}</b>: ${esc(k.problem)} → ${esc(k.proposal)}</li>`).join('')}</ul></details>` : ''}
    ${c.strengths?.length ? `<details><summary>Lo que funciona</summary><ul class="small">${c.strengths.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
  </div>`;
}

function scriptReadable(sc) {
  return sc.scenes.map((x) => `<div class="card scene"><div class="row between"><h3>${esc(x.id)} · ${esc(x.function || '')}</h3><span class="muted small">${esc(x.set)}${x.durationTarget ? ' · ~' + esc(x.durationTarget) + ' s' : ''}</span></div>
    ${x.emotion ? `<p class="small muted">Emoción: ${esc(x.emotion)}${x.lighting ? ' · luz: ' + esc(x.lighting) : ''}</p>` : ''}
    ${(x.lines || []).map((l) => `<p><b>${esc(l.speaker)}</b>${l.fx ? ` <span class="muted small">[${esc(l.fx)}]</span>` : ''}: ${esc(l.text)}</p>`).join('')}
    ${(x.beats || []).length ? `<details><summary class="small">Acción (${x.beats.length})</summary><ul class="small">${x.beats.map((b) => `<li>${esc(b.at ?? '')} ${esc([b.actor, b.action, b.expression, typeof b.look === 'string' ? 'mira ' + b.look : '', typeof b.moveTo === 'string' ? '→ ' + b.moveTo : '', b.hold ? 'sostiene ' + b.hold : ''].filter(Boolean).join(' · '))}${b.state ? ' · estado ' + esc(JSON.stringify(b.state)) : ''}</li>`).join('')}</ul></details>` : ''}
    ${(x.shots || []).length ? `<p class="small muted">Planos: ${x.shots.map((h) => esc([h.framing, h.subject, h.move, h.grade].filter(Boolean).join(' '))).join(' → ')}</p>` : ''}
    ${(x.sfx || []).length ? `<p class="small muted">Sonido: ${x.sfx.map((f) => esc(f.sound)).join(', ')}${x.endPad ? ` · silencio final ${esc(x.endPad)} s` : ''}</p>` : x.endPad ? `<p class="small muted">Silencio final ${esc(x.endPad)} s</p>` : ''}
  </div>`).join('');
}

async function viewScript(series, base) {
  const file = `series/${series}/scripts/${base}.script.json`;
  const d = await api('/api/script-detail?path=' + encodeURIComponent(file));
  const sc = d.script;
  // La evaluación principal es la de la versión ACTUAL del guion (p. ej. tras recuperar una versión).
  const last = d.current;
  const others = d.critiques.filter((c) => !last || c.hash !== last.hash || c.at !== last.at);
  const p = d.production;
  const runs = d.review.runs || [];
  const frozenNow = p && (p.stages.audio === 'done' || p.approvals.publicacion);
  view.innerHTML = `
  <p class="small"><a href="#/series/${esc(series)}">← ${esc(series)}</a></p>
  <div class="row between"><h1>${esc(sc.number ?? '')}. ${esc(sc.workingTitle)}</h1>${last ? `<span class="chip ${VERDICT_CLS[last.verdict]}">${esc(last.total)}/100</span>` : '<span class="chip">versión sin evaluar</span>'}</div>
  <p class="sub">${esc(sc.logline)}</p>
  ${d.narrative?.audience ? `<div class="note red small"><b>Serie interactiva:</b> ${esc(d.narrative.audience)}</div>` : ''}
  ${stagesStrip(d)}

  <div class="card">
    ${p ? `<p>Producción <a href="#/produccion/${esc(p.id)}">${esc(p.id)}</a> · ${esc(STATUS[p.status] || p.status)} · revisión narrativa: ${esc(STAGE_ST[p.stages.review] || p.stages.review || '—')}${p.approvals.editorial ? ' · aprobación editorial de ' + esc(p.approvals.editorial.by) : ''}</p>` : '<p>Este guion todavía no tiene producción.</p>'}
    <div class="row">
      ${p ? '' : `<button class="btn" data-produce="${esc(file)}">Producir video</button>`}
      <button type="button" class="btn ghost" id="b-crit" ${d.agents.critic ? '' : 'title="Crítico desactivado: solo verás las comprobaciones gratuitas"'}>Evaluar con el crítico</button>
      <button type="button" class="btn ghost" id="b-rev">Revisar y corregir</button>
    </div>
    <div id="s-status" aria-live="polite"></div>
    <p class="small muted">«Producir video» reutiliza este guion sin volver a escribirlo. El crítico y las correcciones gastan USD solo si están activados en <a href="#/agentes">Agentes</a> (${d.agents.critic ? 'crítico activado' : 'crítico desactivado'}, ${d.agents.corrector ? 'correcciones activadas' : 'correcciones desactivadas'}). Una evaluación ya pagada se reutiliza de la caché.</p>
  </div>
  <div id="s-jobs"></div>

  <h2>Comprobaciones automáticas (gratis)</h2>
  ${d.deterministic.length ? `<div class="card"><ul class="small findings">${d.deterministic.map(findingRow).join('')}</ul></div>` : '<div class="note ok small">Sin contradicciones automáticas con la memoria de la serie.</div>'}
  ${d.repetition.length ? `<div class="card small"><b>Repetición frente a episodios anteriores</b><ul>${d.repetition.map((r) => `<li><span class="chip ${r.level === 'alta' ? 'failed' : r.level === 'media' ? 'waiting' : 'done'}">${esc(r.level)}</span> vs ${esc(r.against)} · ${fmt(r.score * 100)} %${r.sharedVisual.length ? ' · motivos: ' + esc(r.sharedVisual.join(', ')) : ''}${r.sharedVoices.length ? ' · voces: ' + esc(r.sharedVoices.join(', ')) : ''}${r.sameDecisionShape ? ' · misma forma de decisión' : ''}${r.sharedWords.length ? '<br><span class="muted">Palabras: ' + esc(r.sharedWords.slice(0, 14).join(', ')) + '</span>' : ''}</li>`).join('')}</ul></div>` : ''}

  ${avSection(d.av)}
  ${d.factual ? claimsSection(sc, file) : ''}

  ${d.outline ? `<h2>Estructura narrativa</h2>${structureCard({ text: d.outline.text }, d.outline.checks, d.outline.critiques, d.outline.rubric)}` : ''}

  <h2>Evaluación del crítico (versión actual)</h2>
  ${last ? critiqueCard(last, d.rubric) : na(d.critiques.length ? 'Esta versión del guion todavía no tiene evaluación (las de otras versiones están en el historial). «Evaluar con el crítico» la evalúa; si ya se evaluó este mismo contenido, sale de la caché.' : 'Sin evaluación del crítico todavía. Actívalo en Agentes (presupuesto compartido mayor que 0) o aprueba el guion editorialmente en su producción.')}
  ${others.length ? `<details class="card"><summary>Evaluaciones de otras versiones (${others.length})</summary>${others.map((c) => critiqueCard(c, d.rubric)).join('')}</details>` : ''}
  <p class="small muted">Contexto del crítico: ${d.previousIncluded.length ? 'guiones completos de ' + esc(d.previousIncluded.join(', ')) : 'sin episodios anteriores'}, biblia y memoria narrativa.</p>

  <h2>Historial de correcciones</h2>
  ${runs.length ? runs.slice().reverse().map((r) => `<div class="card small"><div class="row between"><b>${when(r.at)}</b><span class="chip ${r.outcome === 'aprobado' ? 'done' : 'waiting'}">${esc(OUTCOME[r.outcome] || r.outcome)}</span></div>
      <p>${esc(r.note)}</p><ol>${r.cycles.map(cycleRow).join('')}</ol></div>`).join('') : empty('Sin revisiones todavía.')}
  ${issuesSection(d.review.issues || [])}
  ${versionsSection(d.versions, frozenNow)}

  <h2>Guion completo</h2>
  <div class="card small"><b>Estructura</b><ul>${Object.entries(sc.structure || {}).map(([k, v]) => `<li><b>${esc(k)}</b>: ${esc(v)}</li>`).join('')}</ul></div>
  ${scriptReadable(sc)}
  ${sc.decision ? `<div class="card"><b>Decisión:</b> ${esc(sc.decision.question)} ${sc.decision.options.map((o) => `<span class="chip">${esc(o.key)}. ${esc(o.label)}</span>`).join(' ')}</div>` : ''}
  <details class="card"><summary>JSON del guion</summary><pre class="log">${esc(JSON.stringify(sc, null, 2))}</pre></details>`;

  bindProduce();
  $$('.f-claim').forEach((f) => (f.onsubmit = (e) => {
    e.preventDefault();
    act(submitter(e), () => post('/api/script/claim-verify', { path: file, id: f.dataset.id, by: f.by.value, note: f.note.value || undefined }), 'Afirmación marcada como verificada.').then((r) => r && router());
  }));
  const jobsBox = $('#s-jobs');
  const statusBox = $('#s-status');
  const btns = [$('#b-crit'), $('#b-rev'), ...$$('[data-restore]')];
  const lock = (on) => btns.forEach((b) => b && (b.disabled = on));
  const follow = (prod, msg) => {
    lock(true);
    watchJob(statusBox, prod, { doneMsg: msg, onDone: (j) => { lock(false); if (j.status === 'done') setTimeout(router, 1200); } });
  };
  // Trabajo ya en marcha con este guion (p. ej. tras recargar): se muestra su estado y no se duplica.
  api('/api/control').then((c) => {
    const j = c.jobs.find((x) => (x.status === 'queued' || x.status === 'running') && [`critica-${base}`, `revision-${base}`, p?.id].includes(x.production));
    if (j) follow(j.production, 'Terminado.');
  }).catch(() => {});
  const start = async (b, url, prod, question, okText, msg) => {
    if (b.disabled) return;
    lock(true);
    if (question && !(await ask(question, okText))) return lock(false);
    statusBox.innerHTML = '<div class="status wait"><span class="spin"></span> Enviando…</div>';
    try {
      const r = await post(url, { path: file });
      follow(r.production || prod, msg);
    } catch (err) {
      if (/ya está en la cola/.test(err.message)) follow(prod, msg);
      else { statusBox.innerHTML = `<div class="status err"><b>No se pudo encolar:</b> ${esc(err.message)}</div>`; lock(false); }
    }
  };
  $('#b-crit').onclick = (e) => start(e.currentTarget, '/api/script/critique', `critica-${base}`,
    d.agents.critic ? 'El crítico usa la API de Anthropic y gasta del presupuesto compartido de agentes (si este guion ya se evaluó tal cual, sale de la caché sin pagar). ¿Continuar?' : null,
    'Evaluar', 'Evaluación terminada.');
  const frozen = frozenNow;
  $('#b-rev').onclick = (e) => start(e.currentTarget, '/api/script/review', p && !frozen ? p.id : `revision-${base}`,
    frozen ? 'Este episodio ya tiene audio o está aprobado: solo se evalúa, el guion no se modifica. ¿Continuar?' : p ? 'Se ejecuta la etapa de revisión de la producción. Primero corren las comprobaciones gratuitas; el crítico y el corrector solo gastan si están activados. Si el corrector cambia el guion, las etapas posteriores se rehacen (el audio vuelve a pedir aprobación). ¿Continuar?' : 'Primero corren las comprobaciones gratuitas; después el crítico y el corrector (solo si están activados, hasta el máximo de ciclos configurado). ¿Continuar?',
    'Revisar', 'Revisión terminada.');
  $$('[data-restore]').forEach((b) => (b.onclick = async () => {
    const by = $('#v-by')?.value.trim() || '';
    if (by.length < 2) { statusBox.innerHTML = '<div class="status err">Escribe tu nombre en «Versiones» antes de recuperar una versión.</div>'; $('#v-by')?.focus(); return; }
    lock(true);
    if (!(await ask(`¿Recuperar la versión v${b.dataset.n}? La versión actual se archiva (no se pierde)${p ? ' y la producción vuelve a la revisión: se anulan las aprobaciones de presupuesto y editorial' : ''}. No cuesta nada.`, 'Recuperar'))) return lock(false);
    try {
      await post('/api/script/restore', { path: file, version: b.dataset.restore, by });
      toast(`Versión v${b.dataset.n} recuperada.`);
      router();
    } catch (err) {
      statusBox.innerHTML = `<div class="status err"><b>No se pudo recuperar:</b> ${esc(err.message)}</div>`;
      lock(false);
    }
  }));
  const watch = async () => {
    const all = await api('/api/jobs');
    const mine = all.filter((j) => j.production === `critica-${base}` || j.production === `revision-${base}` || (p && j.production === p.id));
    if (!mine.length) { jobsBox.innerHTML = ''; return; }
    renderJobs(jobsBox, mine, false);
  };
  watch();
}

/** Progreso por etapas de un guion: estructura → guion audiovisual → evaluación final → producción. */
function stagesStrip(d) {
  const sc = d.script;
  const o = d.outline;
  const sk = o?.critiques?.[0];
  const oBlock = o ? o.checks.filter((x) => x.severity === 'blocking').length : 0;
  const step = (label, cls, detail) => `<div class="step ${cls}"><b>${esc(label)}</b><span>${detail}</span></div>`;
  const p = d.production;
  return `<div class="steps">
    ${o ? step('1 · Estructura', oBlock ? 'failed' : sk ? (sk.verdict === 'aprobado' ? 'done' : 'waiting') : 'done', oBlock ? `${oBlock} contradicción(es)` : sk ? `${esc(sk.total)}/100${sk.cached ? ' · caché' : ''}` : 'sin crítico · comprobaciones OK') : step('1 · Estructura', '', 'guion anterior a la V1.0')}
    ${step('2 · Guion audiovisual', 'done', `${sc.scenes.length} escenas`)}
    ${step('3 · Evaluación final', d.current ? (d.current.verdict === 'aprobado' ? 'done' : d.current.verdict === 'bloqueado' ? 'failed' : 'waiting') : '', d.current ? `${esc(d.current.total)}/100 · mínimo ${esc(d.current.minScore)}` : 'sin evaluar')}
    ${step('4 · Producción', p ? (p.stages.audio === 'done' ? 'done' : 'waiting') : '', p ? esc(STAGE_ST[p.stages[p.currentStage]] ? `${p.currentStage}: ${STAGE_ST[p.stages[p.currentStage]]}` : p.status) : 'sin producción')}
  </div>`;
}

/** Estructura narrativa: texto, comprobaciones gratuitas y evaluaciones del crítico. */
function structureCard(x, checks, critiques, rubric) {
  const k = critiques?.[0];
  return `<div class="card">
    <pre class="outline">${esc(x.text || '')}</pre>
    <h3 style="margin-top:10px">Comprobaciones de lógica (gratis)</h3>
    ${checks.length ? `<ul class="small findings">${checks.map(findingRow).join('')}</ul>` : '<p class="note ok small">Sin contradicciones causales: cada acontecimiento tiene causa anterior, las revelaciones tienen pistas antes y nadie usa lo que aún no sabe.</p>'}
    ${k ? `<h3 style="margin-top:10px">Crítico: ${esc(k.total)}/100 · mínimo ${esc(k.minScore)} <span class="chip ${VERDICT_CLS[k.verdict]}">${esc(VERDICT[k.verdict])}</span></h3>
      <p class="small muted">${when(k.at)} · ${esc(k.model)} · ${k.usd ? '$' + fmt(k.usd, 4) : 'sin costo'}${k.cached ? ' · de caché' : ''}</p>
      ${k.summary ? `<p class="small">${esc(k.summary)}</p>` : ''}
      <div class="scroll"><table><tr><th>Criterio</th><th>Puntos</th></tr>${(rubric || []).map((r) => `<tr><td>${esc(r.label)}</td><td class="mono">${fmt(k.scores[r.key]?.score ?? 0, 1)}/${r.max}</td></tr>`).join('')}</table></div>
      ${k.findings.length ? `<ul class="small findings">${k.findings.map(findingRow).join('')}</ul>` : ''}
      ${k.discardedFixes?.length ? `<p class="small muted">${k.discardedFixes.length} propuesta(s) descartada(s) por introducir reglas nuevas.</p>` : ''}` : '<p class="small muted">Sin evaluación del crítico de la estructura (desactivado o sin presupuesto): pasó solo con las comprobaciones gratuitas.</p>'}
  </div>`;
}

function cycleRow(c) {
  const v = `<span class="mono">${esc(c.version.split('/').pop())}</span>`;
  const free = c.free ? ` <span class="muted">(gratis: ${c.free.blocking} bloqueante(s), ${c.free.major} importante(s))</span>` : '';
  const crit = c.critique ? `${esc(c.critique.total)}/100 (${esc(VERDICT[c.critique.verdict])}${c.critique.cached ? ', caché' : ''})` : esc(c.skipped || 'sin evaluar');
  const restored = c.restored ? `<br><span class="chip waiting">volvió a ${esc(c.restored.version.split('/').pop())} (${esc(c.restored.total)}/100)</span> ${esc(c.restored.reason)}` : '';
  const k = c.correction;
  const corr = k ? `<br>→ corrección ${k.ok ? 'aplicada' : 'fallida'} en ${k.attempts} intento(s) ($${fmt(k.usd, 4)})${k.from ? ` desde ${esc(k.from.split('/').pop())}` : ''}${!k.ok && k.errors?.length ? `<br><span class="muted">${esc(k.errors.slice(0, 3).join(' · '))}</span>` : ''}${k.attemptErrors?.length ? `<details><summary>Intentos rechazados (${k.attemptErrors.length})</summary><ol>${k.attemptErrors.map((e) => `<li>${esc(e.slice(0, 4).join(' · '))}${e.length > 4 ? ` (+${e.length - 4})` : ''}</li>`).join('')}</ol></details>` : ''}` : '';
  const causes = k?.rootCauses?.length ? `<details><summary>Causas de fondo (${k.rootCauses.length})${k.model === 'complejo' ? ' · modelo de correcciones complejas' : ''}</summary><ul>${k.rootCauses.map((x) => `<li>${x.level ? `<span class="chip">${esc(x.level)}</span> ` : ''}${esc(x.cause)}${x.issues?.length ? ` <span class="muted">(${esc(x.issues.join(', '))})</span>` : ''}${x.fix ? ` → ${esc(x.fix)}` : ''}</li>`).join('')}</ul></details>` : '';
  return `<li>Versión ${v}: ${crit}${free}${restored}${corr}${causes}</li>`;
}

const ISSUE_ST = { pendiente: 'pendiente', resuelto: 'resuelto' };
function issuesSection(issues) {
  if (!issues.length) return '';
  const open = issues.filter((i) => i.status === 'pendiente').length;
  return `<h2>Seguimiento de hallazgos</h2><div class="card small">
    <p>${open} pendiente(s) · ${issues.length - open} resuelto(s). «Resuelto» exige evidencia: del crítico o de la comprobación automática que ya no lo detecta. Lo que el corrector dice haber cambiado no cuenta hasta la evaluación siguiente.</p>
    <div class="scroll"><table><tr><th>Id</th><th>Estado</th><th>Problema</th><th>Corrección aplicada</th><th>Evidencia</th></tr>
    ${issues.map((i) => `<tr><td class="mono">${esc(i.id)}<br><span class="chip ${SEV_CLS[i.severity] || ''}">${esc(SEV[i.severity] || i.severity)}</span><br><span class="muted">${i.source === 'critico' ? 'crítico' : 'automático'}</span></td>
      <td><span class="chip ${i.status === 'resuelto' ? 'done' : 'waiting'}">${esc(ISSUE_ST[i.status] || i.status)}</span>${i.reopened ? `<br><span class="muted">reapareció ${i.reopened}×</span>` : ''}</td>
      <td><b>${esc(i.type)}</b>${i.scenes?.length ? ` <span class="muted">(${esc(i.scenes.join(', '))})</span>` : ''}<br>${esc(i.problem)}${i.proposedFix ? `<br><i>Propuesta:</i> ${esc(i.proposedFix)}` : ''}</td>
      <td>${i.appliedFix ? esc(i.appliedFix) + (i.appliedIn ? `<br><span class="muted mono">${esc(i.appliedIn.split('/').pop())}</span>` : '') : '—'}</td>
      <td>${i.evidence ? esc(i.evidence) : '—'}</td></tr>`).join('')}</table></div></div>`;
}

function versionsSection(versions, frozen) {
  if (!versions.length) return '';
  const best = versions.filter((v) => v.critique && !v.critique.blocking).sort((a, b) => b.critique.total - a.critique.total)[0];
  return `<details class="card" ${best ? 'open' : ''}><summary>Versiones archivadas (${versions.length})</summary>
    <p class="small muted">Cada corrección archiva la versión anterior. Recuperar una versión es gratis: su evaluación sale de la caché del crítico.${frozen ? ' Este episodio ya tiene audio o está aprobado: no se puede cambiar su guion.' : ''}</p>
    ${frozen ? '' : '<div class="row"><input id="v-by" placeholder="Tu nombre" autocomplete="name" style="flex:1" /></div>'}
    <ul class="small">${versions.map((v) => `<li><span class="mono">v${v.n}</span> · ${esc(v.tag || '')} · ${when(v.at)}${v.critique ? ` · <b>${esc(v.critique.total)}/100</b>${v.critique.blocking ? ` <span class="chip failed">${v.critique.blocking} bloqueante(s)</span>` : ''}` : ''}${best && best.n === v.n ? ' <span class="chip done">mejor evaluada</span>' : ''}${v.restoredBy ? ` <span class="muted">(recuperada por ${esc(v.restoredBy)})</span>` : ''}${frozen ? '' : ` <button type="button" class="btn small ghost" data-restore="${esc(v.file)}" data-n="${v.n}">Recuperar</button>`}</li>`).join('')}</ul></details>`;
}

function avSection(av) {
  if (!av) return '';
  const st = av.stats;
  return `<h2>Director audiovisual (gratis)</h2><div class="card">
    <p class="small">${st.shots} planos · ~${fmt(st.estDuration, 1)} s estimados · plano medio ${fmt(st.avgShot, 2)} s (máx. ${fmt(st.longestShot, 1)} s) · ${st.silences} silencio(s) dramático(s)</p>
    <p class="small muted">Encuadres: ${esc(Object.entries(st.framings).map(([k, v]) => `${k} ${v}`).join(' · '))} · movimientos: ${esc(Object.entries(st.moves).map(([k, v]) => `${k} ${v}`).join(' · ') || '—')}</p>
    ${av.missing.length ? `<p class="note red small">Recursos que faltan (hay que programarlos antes de renderizar): ${esc(av.missing.join(', '))}</p>` : ''}
    ${av.findings.length ? `<ul class="small findings">${av.findings.map(findingRow).join('')}</ul>` : '<p class="note ok small">Sin problemas de imagen, ritmo, sonido ni subtítulos.</p>'}
    <p class="small muted">Estimación con el texto (sin audio real): las duraciones finales dependen de la voz.</p></div>`;
}

const CLAIM_KIND = { hecho: 'hecho', hipotesis: 'hipótesis', leyenda: 'leyenda', ficcion: 'ficción', opinion: 'opinión' };
function claimsSection(sc, file) {
  const claims = sc.claims || [];
  const sources = sc.sources || [];
  return `<h2>Revisión factual</h2><div class="card">
    <p class="small muted">Este guion es ${esc(sc.contentType || 'no ficción')}: cada afirmación de hecho necesita una fuente y la verificación de una persona antes del audio. La fábrica no consulta internet: si falta una fuente, añádela al guion.</p>
    ${sources.length ? `<p class="small"><b>Fuentes:</b></p><ol class="small">${sources.map((x) => `<li>${esc(x.title || x.name || '')}${x.url ? ` — <a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.url)}</a>` : ' <span class="chip waiting">sin URL</span>'}</li>`).join('')}</ol>` : '<p class="note red small">Sin fuentes registradas.</p>'}
    ${claims.length ? claims.map((c) => `<div class="card small"><span class="chip">${esc(CLAIM_KIND[c.kind] || c.kind)}</span> ${esc(c.text)}<br><span class="muted">Fuentes: ${c.sources?.length ? c.sources.map((n) => '#' + n).join(', ') : 'ninguna'}</span>
      ${c.verifiedBy ? `<br><span class="chip done">verificada por ${esc(c.verifiedBy)}</span>${c.note ? ' ' + esc(c.note) : ''}` : c.kind === 'hecho' || c.kind === 'hipotesis' ? `<form class="f-claim row" data-id="${esc(c.id)}" style="margin-top:6px"><input name="note" placeholder="Qué comprobaste (opcional)" style="flex:2" /><input name="by" placeholder="Tu nombre" style="flex:1" autocomplete="name" /><button class="btn small">Verificada</button></form>` : ''}</div>`).join('') : '<p class="note red small">Sin afirmaciones registradas: el guion no puede pasar al audio.</p>'}
  </div>`;
}

const PLAN_EP_ST = { planned: 'planificado', written: 'escrito', produced: 'producido', published: 'publicado', dropped: 'descartado' };
async function viewSeason(series) {
  const d = await api(`/api/series/${series}/plans`);
  const cur = d.plans.find((x) => x.plan.status === 'approved') || d.plans[0];
  const a = d.audience;
  const planCard = (x) => {
    const p = x.plan;
    const blocking = x.findings.some((f) => f.severity === 'blocking');
    return `<div class="card">
      <div class="row between"><h3>T${p.season}. ${esc(p.title)}</h3><span class="chip ${p.status === 'approved' ? 'done' : p.status === 'draft' ? 'waiting' : 'archived'}">${esc({ draft: 'borrador', approved: 'aprobado', discarded: 'descartado' }[p.status])}</span></div>
      <p class="small muted">${esc(p.origin === 'director' ? 'Propuesto por el director creativo' : 'Escrito a mano')}${p.createdBy ? ' · ' + esc(p.createdBy) : ''}${p.approvedBy ? ' · aprobado por ' + esc(p.approvedBy) + ' ' + when(p.approvedAt) : ''}${p.usd ? ' · $' + fmt(p.usd, 4) : ''}</p>
      <p>${esc(p.logline)}</p>
      <p class="small"><b>Conflicto central:</b> ${esc(p.centralConflict || '—')}</p>
      ${p.secondaryConflicts.length ? `<p class="small"><b>Secundarios:</b> ${esc(p.secondaryConflicts.join(' · '))}</p>` : ''}
      ${p.characterArcs.length ? `<p class="small"><b>Arcos:</b></p><ul class="small">${p.characterArcs.map((c) => `<li><b>${esc(c.character)}</b>: ${esc(c.from)} → ${esc(c.to)}</li>`).join('')}</ul>` : ''}
      ${p.rules.length ? `<p class="small"><b>Reglas del universo:</b></p><ul class="small">${p.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
      ${p.mysteries.length ? `<p class="small"><b>Misterios:</b></p><ul class="small">${p.mysteries.map((m) => `<li>${esc(m.question)} <span class="muted">· ${esc(m.id)} · pistas en ep. ${esc((m.clueEpisodes || []).join(', ') || '—')} · se revela en ${m.revealIn ? 'ep. ' + esc(m.revealIn) : 'abierto'}</span></li>`).join('')}</ul>` : ''}
      <div class="scroll"><table><tr><th>#</th><th>Episodio</th><th>Aporta</th><th>Estado</th></tr>${p.episodes.map((e) => `<tr><td>${e.number}</td><td><b>${esc(e.title)}</b><br><span class="small muted">${esc(e.purpose || '')}</span></td><td class="small">${esc((e.newInformation || []).join(' · '))}${e.reveals?.length ? `<br><i>Revela:</i> ${esc(e.reveals.join(', '))}` : ''}${e.clues?.length ? `<br><i>Pistas:</i> ${esc(e.clues.join(', '))}` : ''}${e.consequences?.length ? `<br><i>Consecuencias:</i> ${esc(e.consequences.join(', '))}` : ''}</td><td>${esc(PLAN_EP_ST[e.status] || e.status)}</td></tr>`).join('')}</table></div>
      ${x.findings.length ? `<h3 style="margin-top:12px">Comprobaciones del plan (${x.findings.length})</h3><ul class="small findings">${x.findings.map((f) => findingRow({ ...f, evidence: f.text + (f.episodes?.length ? ' (ep. ' + f.episodes.join(', ') + ')' : '') })).join('')}</ul>` : '<p class="note ok small">Sin problemas en el plan.</p>'}
      ${p.status === 'draft' ? `<form class="f-plan-ok row" data-season="${p.season}" style="margin-top:8px"><input name="note" placeholder="Nota (opcional)" style="flex:2" /><input name="by" placeholder="Tu nombre" autocomplete="name" style="flex:1" /><button class="btn small" ${blocking ? 'disabled title="Corrige los problemas bloqueantes primero"' : ''}>Aprobar plan</button></form>` : ''}
      <details><summary class="small">Editar el plan (JSON)</summary><form class="f-plan-edit" data-season="${p.season}"><textarea name="json" rows="14" class="mono" style="font-size:12px">${esc(JSON.stringify({ title: p.title, logline: p.logline, centralConflict: p.centralConflict, secondaryConflicts: p.secondaryConflicts, characterArcs: p.characterArcs, rules: p.rules, mysteries: p.mysteries, episodes: p.episodes, channelFit: p.channelFit }, null, 2))}</textarea>
        <p class="small muted">Guardar crea una versión nueva en borrador (la anterior queda en el historial) y hay que volver a aprobarla.</p>
        <div class="row"><input name="by" placeholder="Tu nombre" autocomplete="name" style="flex:1" /><button class="btn small ghost">Guardar como borrador</button></div></form></details>
    </div>`;
  };
  view.innerHTML = `
  <p class="small"><a href="#/series/${esc(series)}">← ${esc(series)}</a></p>
  <h1>Director creativo</h1>
  <p class="sub">Género: ${esc(d.genre.profile?.label || d.genre.id)} · próximo episodio: ${d.next}. El plan aprobado orienta al guionista y al crítico; nunca convierte ideas en canon.</p>

  <h2>Qué debe aportar el episodio ${d.next}</h2>
  <div class="card"><pre class="copy small" style="white-space:pre-wrap">${esc(d.directives || 'Sin plan aprobado: el guionista solo recibe la memoria narrativa.')}</pre></div>

  <h2>Temporadas</h2>
  ${d.plans.length ? d.plans.map(planCard).join('') : empty('Sin planes de temporada.')}

  <h2>Nuevo plan</h2>
  <div class="card">
    <form id="f-draft">
      <p class="small">${d.director.enabled ? 'El director creativo propone un borrador con la API (gasta del presupuesto compartido de agentes).' : '<span class="chip waiting">director desactivado</span> Actívalo en <a href="#/agentes">Agentes</a> para que proponga un plan, o escribe uno a mano abajo (gratis).'}</p>
      <div class="two"><div><label>Temporada</label><input name="season" type="number" min="1" max="20" value="${(d.plans[0]?.plan.season ?? 0) + (d.plans.some((x) => x.plan.status === 'approved') ? 1 : d.plans.length ? 0 : 1)}" /></div><div><label>Episodios</label><input name="episodes" type="number" min="2" max="20" value="6" /></div></div>
      <label>Idea para la temporada (opcional)</label><textarea name="idea"></textarea>
      <div class="row" style="margin-top:8px"><input name="by" placeholder="Tu nombre" autocomplete="name" style="flex:1" /><button type="button" class="btn small" id="b-draft" ${d.director.enabled ? '' : 'disabled aria-disabled="true"'}>Pedir borrador al director</button><button type="button" class="btn small ghost" id="b-manual">Empezar a mano</button></div>
      <div id="draft-status" aria-live="polite"></div>
    </form>
  </div>
  <div id="p-jobs"></div>

  <h2>Misterios y decisiones en la memoria</h2>
  <div class="card small">${d.mysteries.length ? `<ul>${d.mysteries.map((m) => `<li><span class="chip ${FACT_CLS[m.status] || ''}">${esc(FACT[m.status] || m.status)}</span> ${esc(m.question)} [${esc(m.state)}]</li>`).join('')}</ul>` : '<p class="muted">Sin misterios registrados.</p>'}
    ${d.decisions.map((x) => `<p><b>${esc(x.episode)}</b>: ${esc(x.question)} → ${x.outcome ? `${x.outcome.source === 'editorial' ? 'decisión editorial' : 'votos'} ${esc(x.outcome.winner)}` : '<span class="chip waiting">sin votos registrados</span>'}</p>`).join('')}</div>

  <h2>Audiencia</h2>
  <div class="card small">
    ${a.byPlatform.length ? `<div class="scroll"><table><tr><th>Plataforma</th><th>Publicaciones</th><th>Vistas</th><th>Finalización</th><th>Visto medio</th><th>Compartidos / 1000</th></tr>${a.byPlatform.map((r) => `<tr><td>${esc(PLATFORM[r.platform] || r.platform)}</td><td>${r.n}</td><td>${fmt(r.views)}</td><td>${r.completion === null ? 'sin datos' : fmt(r.completion * 100, 1) + ' %'}</td><td>${r.avgWatchPct === null ? 'sin datos' : fmt(r.avgWatchPct * 100, 1) + ' %'}</td><td>${fmt(r.sharesPer1k, 1)}</td></tr>`).join('')}</table></div>` : ''}
    <p class="${a.byPlatform.length ? 'muted' : ''}">${esc(a.note)}</p>
    ${a.drops?.length ? `<p><b>Caídas de retención registradas:</b> ${esc(a.drops.map((x) => `${x.production} (${PLATFORM[x.platform] || x.platform}) en el s ${fmt(x.t_s, 1)}: −${fmt(x.drop * 100, 1)} %`).join(' · '))}</p>` : ''}
  </div>`;
  $$('.f-plan-ok').forEach((f) => (f.onsubmit = (e) => {
    e.preventDefault();
    act(submitter(e), () => post(`/api/series/${series}/plans/${f.dataset.season}/approve`, { by: f.by.value, note: f.note.value || undefined }), 'Plan aprobado.').then((r) => r && router());
  }));
  $$('.f-plan-edit').forEach((f) => (f.onsubmit = (e) => {
    e.preventDefault();
    let plan;
    try { plan = JSON.parse(f.json.value); } catch (err) { toast('JSON inválido: ' + err.message, true); return; }
    act(submitter(e), () => put(`/api/series/${series}/plans/${f.dataset.season}`, { plan, by: f.by.value }), 'Plan guardado como borrador.').then((r) => r && router());
  }));
  $('#b-manual').onclick = (e) => {
    const f = $('#f-draft');
    const season = Number(f.season.value) || 1;
    const n = Math.max(2, Math.min(20, Number(f.episodes.value) || 6));
    const plan = { title: 'Temporada ' + season, logline: f.idea.value.trim(), centralConflict: '', secondaryConflicts: [], characterArcs: [], rules: [], mysteries: [], episodes: Array.from({ length: n }, (_, k) => ({ number: k + 1, title: 'Episodio ' + (k + 1), purpose: '', newInformation: [], clues: [], reveals: [], consequences: [], status: 'planned' })) };
    act(e.currentTarget, () => put(`/api/series/${series}/plans/${season}`, { plan, by: f.by.value }), 'Plan vacío creado: complétalo en «Editar el plan».').then((r) => r && router());
  };
  const f = $('#f-draft');
  f.onsubmit = (e) => e.preventDefault(); // nada se envía con «Intro»: solo con el botón
  const draftBtn = $('#b-draft');
  const statusEl = $('#draft-status');
  const followDraft = () => {
    draftBtn.disabled = true;
    watchJob(statusEl, 'plan-' + series, {
      doneMsg: 'Borrador listo: aparece en la lista de planes de arriba.',
      onDone: (j) => { draftBtn.disabled = !d.director.enabled; if (j.status === 'done') setTimeout(router, 1500); },
    });
  };
  // Si ya hay un borrador en marcha (p. ej. tras recargar la página), se muestra su estado.
  api('/api/control').then((c) => { if (c.jobs.some((j) => j.production === 'plan-' + series && (j.status === 'queued' || j.status === 'running'))) followDraft(); }).catch(() => {});
  draftBtn.onclick = async () => {
    if (draftBtn.disabled) return;
    const by = f.by.value.trim();
    if (by.length < 2) { statusEl.innerHTML = '<div class="status err">Escribe tu nombre antes de pedir el borrador.</div>'; f.by.focus(); return; }
    const season = Number(f.season.value), episodes = Number(f.episodes.value);
    if (!(season >= 1 && season <= 20) || !(episodes >= 2 && episodes <= 20)) { statusEl.innerHTML = '<div class="status err">Temporada entre 1 y 20 y episodios entre 2 y 20.</div>'; return; }
    draftBtn.disabled = true; // evita dobles toques mientras se confirma
    if (!(await ask('El director creativo usará la API de Anthropic y gastará del presupuesto compartido de agentes. ¿Continuar?', 'Pedir borrador'))) { draftBtn.disabled = false; return; }
    statusEl.innerHTML = '<div class="status wait"><span class="spin"></span> Enviando…</div>';
    try {
      await post(`/api/series/${series}/plans/draft`, { season, episodes, idea: f.idea.value.trim() || undefined, by });
      followDraft();
    } catch (err) {
      // 409 = ya hay un borrador de esta serie en la cola: se muestra su estado en vez de duplicarlo.
      if (/ya está en la cola/.test(err.message)) followDraft();
      else { statusEl.innerHTML = `<div class="status err"><b>No se pudo pedir el borrador:</b> ${esc(err.message)}</div>`; draftBtn.disabled = false; }
    }
  };
}

async function viewMemory(series) {
  const { memory: m, keys } = await api(`/api/series/${series}/memory`);
  const showAll = location.search.includes('todo');
  const vis = (x) => showAll || x.status !== 'discarded';
  const factLine = (k, x) => {
    const txt = { timeline: x.text, characters: [x.name || x.character, x.physical, x.psychological, x.location && 'en ' + x.location, x.alive === false && 'MUERTO'].filter(Boolean).join(' · '), relationships: `${x.a} ↔ ${x.b}: ${x.kind}`, knowledge: `${x.who} ${x.knowsNot ? 'NO sabe' : 'sabe'}: ${x.knows}`, viewerUnknowns: x.text + (x.revealPlannedIn ? ` (revelación prevista: ${x.revealPlannedIn})` : ''), objects: `${x.name} — ${x.location}${x.holder ? ' (lo tiene ' + x.holder + ')' : ''}`, rules: x.text, clues: x.text + (x.mystery ? ` → ${x.mystery}` : ''), mysteries: `${x.question} [${x.state}]${x.resolution ? ' → ' + x.resolution : ''}`, conflicts: `${x.text} [${x.state}]`, issues: `[${x.severity}] ${x.text} (${x.state})` }[k];
    return `<li><span class="chip ${FACT_CLS[x.status] || ''}">${esc(FACT[x.status] || x.status)}</span> ${esc(txt)} <span class="muted">· ${esc(x.episode || 'manual')}${x.origin && x.origin !== 'derived' ? ' · ' + esc(x.origin) : ''}</span></li>`;
  };
  view.innerHTML = `
  <p class="small"><a href="#/series/${esc(series)}">← ${esc(series)}</a></p>
  <h1>Memoria narrativa</h1>
  <p class="sub">Canon = episodios aprobados o publicados, o hechos fijados por una persona. Borrador = guiones sin aprobar. Hipótesis = propuestas de agentes. Lo de episodios rechazados queda descartado y nunca pasa a canon.</p>
  <h2>Episodios</h2>
  <div class="card scroll"><table><tr><th>#</th><th>Episodio</th><th>Estado</th></tr>${m.episodes.map((e) => `<tr><td>${e.number}</td><td>${esc(e.title)}<br><span class="small muted">${esc(e.logline)}</span></td><td>${esc({ draft: 'borrador', approved: 'aprobado', published: 'publicado', rejected: 'rechazado' }[e.status])}</td></tr>`).join('')}</table></div>
  <h2>Decisiones del público</h2>
  ${m.decisions.map((d) => `<div class="card small"><b>${esc(d.episode)}</b>: ${esc(d.question)} ${d.options.map((o) => `<span class="chip">${esc(o.key)}. ${esc(o.label)}</span>`).join(' ')}<br>${d.outcome ? `${d.outcome.source === 'editorial' ? 'Decisión editorial' : 'Votos del público'}: <b>${esc(d.outcome.winner)}</b>${d.outcome.tally ? ' (' + esc(d.outcome.tally) + ')' : ''}${d.outcome.note ? ' — ' + esc(d.outcome.note) : ''}` : '<span class="chip waiting">sin votos registrados</span> No hay resultado: el próximo guion no puede darla por resuelta.'}</div>`).join('') || empty('Sin decisiones.')}
  <h2>Quién habla o aparece, y dónde</h2>
  <details class="card"><summary>${m.presences.length} presencias</summary><ul class="small">${m.presences.map((x) => `<li>${esc(x.episode.split('-').pop())}/${esc(x.scene)} · <b>${esc(x.name)}</b> (${esc(x.who)}) ${esc(x.kind)} — ${esc(x.where)}</li>`).join('')}</ul></details>
  ${keys.map((k) => { const list = (m[k] || []).filter(vis); return list.length ? `<h2>${esc(MEM_LABEL[k] || k)}</h2><div class="card"><ul class="small">${list.map((x) => factLine(k, x)).join('')}</ul></div>` : ''; }).join('')}
  <p class="small"><a href="${showAll ? '#/series/' + esc(series) + '/memoria' : '?todo#/series/' + esc(series) + '/memoria'}">${showAll ? 'Ocultar descartados' : 'Mostrar también lo descartado'}</a></p>
  <h2>Añadir un hecho</h2>
  <form class="card" id="f-fact">
    <p class="small muted">Lo que añade una persona puede ser canon. Úsalo para fijar reglas del universo, resolver un misterio o corregir la memoria.</p>
    <div class="two"><div><label>Tipo</label><select name="key">${['rules', 'mysteries', 'clues', 'viewerUnknowns', 'conflicts', 'objects', 'issues'].map((k) => `<option value="${k}">${esc(MEM_LABEL[k])}</option>`).join('')}</select></div>
      <div><label>Estado</label><select name="status"><option value="canon">canon</option><option value="hypothesis">hipótesis</option><option value="discarded">descartado</option></select></div></div>
    <label>Texto</label><textarea name="text" placeholder="Ej.: La otra Lucía no puede cruzar un umbral sin que la inviten."></textarea>
    <div class="two"><div><label>Episodio (opcional)</label><select name="episode"><option value="">—</option>${m.episodes.map((e) => `<option>${esc(e.id)}</option>`).join('')}</select></div><div><label>Tu nombre</label><input name="by" autocomplete="name" /></div></div>
    <div class="row" style="margin-top:10px"><button class="btn">Guardar hecho</button></div>
  </form>`;
  $('#f-fact').onsubmit = (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const k = f.key.value;
    const text = f.text.value.trim();
    const fact = { status: f.status.value, episode: f.episode.value || undefined };
    if (k === 'mysteries') Object.assign(fact, { question: text, state: 'open' });
    else if (k === 'conflicts') Object.assign(fact, { text, state: 'open' });
    else if (k === 'objects') Object.assign(fact, { name: text, location: 'sin especificar' });
    else if (k === 'issues') Object.assign(fact, { text, severity: 'major', state: 'open' });
    else fact.text = text;
    act(submitter(e), () => post(`/api/series/${series}/memory`, { key: k, fact, by: f.by.value }), 'Hecho guardado en la memoria.').then((r) => r && router());
  };
}

async function viewAgents() {
  const d = await api('/api/agents');
  const c = d.config;
  const budgetOff = c.shared.maxUsdPerDay <= 0 || c.shared.maxUsdPerMonth <= 0;
  view.innerHTML = `
  <p class="small"><a href="#/mas">← Más</a></p>
  <h1>Agentes de IA</h1>
  <p class="sub">Director creativo, crítico narrativo y correcciones usan la API de Anthropic. Vienen desactivados y con presupuesto 0: no gastan nada hasta que una persona los active.</p>
  ${budgetOff ? '<div class="note">Presupuesto compartido en 0: ningún agente puede gastar. Sin crítico, cada guion pide tu aprobación editorial antes del audio.</div>' : ''}
  <div class="kpis">${kpi('$' + fmt(d.spend.totalToday, 2), 'gastado hoy (todos los agentes)')}${kpi('$' + fmt(d.spend.totalMonth, 2), 'gastado este mes')}</div>
  <form class="card" id="f-agents" style="margin-top:12px">
    <h3>Presupuesto compartido</h3>
    <p class="small muted">Suma lo que gastan guionista, director, crítico y correcciones. ${c.shared.setBy ? 'Autorizado por ' + esc(c.shared.setBy) + '.' : 'Sin autorización.'}</p>
    <div class="two"><div><label>USD por día (0 = apagado)</label><input name="day" type="number" step="0.5" min="0" max="100" value="${c.shared.maxUsdPerDay}" /></div>
      <div><label>USD por mes (0 = apagado)</label><input name="month" type="number" step="1" min="0" max="1000" value="${c.shared.maxUsdPerMonth}" /></div></div>
    <h3 style="margin-top:14px">Revisión narrativa</h3>
    <div class="two"><div><label>Puntuación mínima (/100)</label><input name="min" type="number" min="50" max="100" value="${c.review.minScore}" /></div>
      <div><label>Ciclos de corrección máx.</label><input name="cycles" type="number" min="0" max="5" value="${c.review.maxCorrectionCycles}" /></div></div>
    <div class="two"><div><label>Mínimo de la estructura (/100)</label><input name="smin" type="number" min="50" max="100" value="${c.review.structureMinScore ?? 80}" /></div>
      <div><label>Correcciones de la estructura máx.</label><input name="scycles" type="number" min="0" max="3" value="${c.review.maxStructureCycles ?? 1}" /></div></div>
    <p class="small muted">La estructura (lógica) se evalúa antes de escribir diálogos y planos; la evaluación final del guion sigue exigiendo ${c.review.minScore}.</p>
    ${d.paid.map((a) => { const x = c.agents[a]; return `<h3 style="margin-top:14px">${esc(d.labels[a])}</h3>
      <label class="check"><input type="checkbox" name="${a}-on" ${x.enabled ? 'checked' : ''} /> Activado</label>
      <div class="two"><div><label>Modelo</label><select name="${a}-model">${d.models.map((m) => `<option value="${esc(m)}" ${m === x.model ? 'selected' : ''}>${esc(MODEL_LABEL[m] || m)}</option>`).join('')}</select></div>
        <div><label>Tope por llamada (USD)</label><input name="${a}-cap" type="number" step="0.05" min="0.05" max="10" value="${x.maxUsdPerCall}" /></div></div>
      ${a === 'corrector' ? `<label>Modelo para correcciones complejas (lógica o contradicciones bloqueantes)</label><select name="corrector-complex"><option value="" ${!x.modelComplex ? 'selected' : ''}>El mismo</option>${d.models.map((m) => `<option value="${esc(m)}" ${m === x.modelComplex ? 'selected' : ''}>${esc(MODEL_LABEL[m] || m)}</option>`).join('')}</select>` : ''}
      <p class="small muted">Hoy $${fmt(d.spend.today[a], 4)} · mes $${fmt(d.spend.month[a], 4)}${a === 'director' ? ' · propone planes de temporada (borradores que una persona aprueba en Series → Planificar temporada).' : ''}</p>`; }).join('')}
    <div class="two" style="margin-top:12px"><div><label>Tu nombre</label><input name="by" autocomplete="name" /></div><div><label>Escribe AUTORIZO GASTO</label><input name="confirm" autocapitalize="characters" autocomplete="off" /></div></div>
    <div class="row" style="margin-top:12px"><button class="btn">Guardar</button></div>
    <p class="small muted">El guionista conserva sus límites propios en Producir → Guionista automático. Clave de Anthropic en el servidor: ${d.apiKeyInEnv ? 'sí' : 'no'}.</p>
  </form>
  <h2>Gasto real por agente</h2>
  ${d.spend.rows.length ? `<div class="card scroll"><table><tr><th>Día</th><th>Agente</th><th>Serie · episodio</th><th>Llamadas</th><th>USD</th></tr>${d.spend.rows.map((r) => `<tr><td>${esc(r.day)}</td><td>${esc(d.labels[r.agent])}</td><td class="small">${esc(r.series)} · ${esc(r.episode)}</td><td>${r.calls}</td><td class="mono">${fmt(r.usd, 4)}</td></tr>`).join('')}</table></div>` : empty('Sin gasto registrado de agentes.')}`;
  $('#f-agents').onsubmit = (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const config = { shared: { maxUsdPerDay: Number(f.day.value), maxUsdPerMonth: Number(f.month.value) }, review: { minScore: Number(f.min.value), maxCorrectionCycles: Number(f.cycles.value), structureMinScore: Number(f.smin.value), maxStructureCycles: Number(f.scycles.value) }, agents: Object.fromEntries(d.paid.map((a) => [a, { ...c.agents[a], enabled: f[a + '-on'].checked, model: f[a + '-model'].value, maxUsdPerCall: Number(f[a + '-cap'].value), ...(a === 'corrector' ? { modelComplex: f['corrector-complex'].value } : {}) }])) };
    act(submitter(e), () => put('/api/agents', { config, by: f.by.value, confirm: f.confirm.value.trim() }), 'Agentes guardados.').then((r) => r && router());
  };
}

// ---------------------------------------------------------------------------
// Más
// ---------------------------------------------------------------------------
function viewMore() {
  view.innerHTML = `<h1>Más</h1>
  <div class="list-links">
    <a href="#/biblioteca">Biblioteca <span>›</span></a>
    <a href="#/distribucion">Distribución <span>›</span></a>
    <a href="#/analitica">Analítica <span>›</span></a>
    <a href="#/finanzas">Finanzas <span>›</span></a>
    <a href="#/agentes">Agentes y presupuestos de IA <span>›</span></a>
    <a href="#/configuracion">Configuración <span>›</span></a>
  </div>
  <div class="row" style="margin-top:22px"><button class="btn ghost" id="b-out">Cerrar sesión</button></div>`;
  $('#b-out').onclick = () => logout();
}

async function viewLibrary() {
  const l = await api('/api/library');
  const c = l.catalog;
  const byKind = (k) => l.audio.filter((a) => a.kind === k);
  const audioTable = (k) => {
    const xs = byKind(k);
    return `<details class="card"><summary>${{ voice: 'Voces', sfx: 'Efectos', music: 'Música' }[k]} (${xs.length})</summary><div class="scroll"><table>${xs.map((a) => `<tr><td><b>${esc(a.id)}</b> <span class="muted small">${esc(a.episode)} · ${fmt(a.duration, 1)} s</span><br><span class="small">${esc(a.text || a.prompt || '')}</span><audio controls preload="none" src="${media(a.file)}" style="width:100%;margin-top:4px"></audio></td></tr>`).join('')}</table></div></details>`;
  };
  view.innerHTML = `<p class="small"><a href="#/mas">← Más</a></p><h1>Biblioteca</h1>
  <p class="sub">Recursos reutilizables. El guionista solo usa lo que está en este catálogo.</p>
  <h2>Personajes (${c.characters.length})</h2>
  <div class="card scroll"><table>${c.characters.map((x) => `<tr><td><b>${esc(x.name)}</b> <span class="muted small mono">${esc(x.id)}</span><br><span class="small">${esc(x.description)}</span></td></tr>`).join('')}</table></div>
  <h2>Escenarios (${c.sets.length})</h2>
  <div class="card scroll"><table>${c.sets.map((x) => `<tr><td><b>${esc(x.id)}</b><br><span class="small">${esc(x.description)}</span><br><span class="muted small">Marcas: ${esc(Object.keys(x.marks).join(', '))} · cámaras: ${esc(Object.keys(x.cameras).join(', '))}</span></td></tr>`).join('')}</table></div>
  <h2>Animación</h2>
  <div class="card small"><p><b>Acciones (${c.actions.length}):</b> ${esc(c.actions.join(', '))}</p><p><b>Expresiones (${c.expressions.length}):</b> ${esc(c.expressions.join(', '))}</p><p><b>Objetos:</b> ${esc(c.props.join(', '))}</p><p><b>Efectos de pantalla:</b> ${esc(c.overlays.join(', '))}</p><p><b>Estilos:</b> ${esc(c.looks.join(', '))} · <b>efectos de voz:</b> ${esc(c.voiceFx.join(', '))}</p></div>
  <h2>Audio generado</h2>
  ${audioTable('voice')}${audioTable('sfx')}${audioTable('music')}
  <h2>Videos (${l.videos.length})</h2>
  ${l.videos.map((v) => `<details class="card"><summary>${esc(v.title)} <span class="chip">${esc(v.kind)}</span></summary><video controls playsinline preload="none" src="${media(v.file)}"></video></details>`).join('') || empty('Sin videos.')}
  <h2>Portadas</h2>
  ${l.covers.length ? `<div class="covers">${l.covers.map((x) => `<a href="#/produccion/${esc(x.production)}"><img loading="lazy" src="${media(x.file)}" alt="${esc(x.production)}" /></a>`).join('')}</div>` : empty('Sin portadas.')}
  <h2>Storyboards</h2>
  ${l.storyboards.length ? l.storyboards.map((f) => `<a class="small" href="${media(f)}" target="_blank">${esc(f)}</a>`).join('<br>') : empty('Sin hojas de storyboard.')}`;
}

async function viewDistribution() {
  const [d, sc] = await Promise.all([api('/api/distribution'), api('/api/schedule')]);
  view.innerHTML = `<p class="small"><a href="#/mas">← Más</a></p><h1>Distribución</h1>
  <p class="sub">La publicación es manual: la fábrica prepara video, portada, textos y subtítulos; tú subes y registras la URL.</p>
  ${na('Publicación automática en TikTok, Facebook, Instagram y YouTube: requiere apps aprobadas por cada plataforma (ver docs/integraciones.md).')}
  <h2>Listas para publicar</h2>
  ${d.ready.length ? d.ready.map((p) => `<div class="card row between"><div><b>${esc(p.id)}</b> ${chip(p.status)} ${p.approved ? '<span class="chip done">aprobada</span>' : '<span class="chip waiting">sin aprobar</span>'}<div class="small muted">${esc(p.platforms.map((x) => PLATFORM[x]).join(' · '))}</div></div>
    <div class="row"><a class="btn small ghost" href="#/produccion/${esc(p.id)}">Abrir</a>${p.approved ? `<a class="btn small" target="_blank" href="${media(`productions/${p.id}/publish/LISTO-PARA-PUBLICAR.md`)}">Hoja</a>` : ''}</div></div>`).join('') : empty('Ninguna producción tiene paquetes todavía.')}
  <h2>Calendario</h2>
  <div class="card small">${sc.schedule.enabled ? `Lote diario de ${sc.schedule.perDay} videos a las ${esc(sc.schedule.runAt)} (${esc(sc.schedule.timezone || '')}).` : 'Sin lote diario programado.'} Los horarios de publicación de cada paquete son sugerencias sin datos propios todavía.</div>
  <h2>Historial</h2>
  ${d.publications.length ? `<div class="card scroll"><table><tr><th>Producción</th><th>Plataforma</th><th>Estado</th><th>URL</th></tr>${d.publications.map((p) => `<tr><td>${esc(p.production)}</td><td>${esc(PLATFORM[p.platform] || p.platform)}</td><td>${esc(p.status)}<br><span class="muted small">${when(p.published_at || p.created_at)}</span></td><td>${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">abrir</a>` : '—'}</td></tr>`).join('')}</table></div>` : empty('Sin publicaciones registradas.')}`;
}

async function viewAnalytics() {
  const a = await api('/api/analytics');
  const r = a.report;
  view.innerHTML = `<p class="small"><a href="#/mas">← Más</a></p><h1>Analítica</h1>
  <p class="sub">Solo datos importados de las plataformas. Ventana: ${esc(r.window)}.</p>
  <div class="note">${esc(r.note)}</div>
  ${a.perProduction.length ? `<h2>Por episodio</h2><div class="card scroll"><table><tr><th>Episodio</th><th>Plataforma</th><th>Ventana</th><th>Vistas</th><th>Media (s)</th><th>Final %</th><th>Compart.</th></tr>${a.perProduction.map((m) => `<tr><td>${esc(m.production)}</td><td>${esc(m.platform)}</td><td>${esc(m.window)}</td><td>${fmt(m.views)}</td><td>${fmt(m.avg_watch_s, 1)}</td><td>${fmt(m.completion_rate, 1)}</td><td>${fmt(m.shares)}</td></tr>`).join('')}</table></div>` : empty('Sin métricas. Importa una exportación con: npm run factory -- metrics import <archivo>.')}
  <h2>Hipótesis</h2>
  ${r.learnings.length ? r.learnings.map((l) => `<div class="card small">${esc(l)}</div>`).join('') : empty(`Se necesitan al menos ${r.minimumSample} publicaciones por grupo para proponer hipótesis.`)}
  ${na('Lectura automática de estadísticas desde las APIs (YouTube Analytics, Graph API, TikTok): pendiente de credenciales y permisos.')}`;
}

async function viewFinance() {
  const f = await api('/api/finance');
  view.innerHTML = `<p class="small"><a href="#/mas">← Más</a></p><h1>Finanzas</h1>
  <div class="grid kpis">
    ${kpi(fmt(f.credits), 'créditos ElevenLabs (total)')}
    ${kpi(f.costUsd === null ? 'sin tarifa' : '$' + fmt(f.costUsd, 2), 'costo de audio', f.costUsd === null)}
    ${kpi('$' + fmt(f.writerUsd, 3), 'guionista automático (USD)')}
    ${kpi(f.verifiedRevenueUsd ? '$' + fmt(f.verifiedRevenueUsd, 2) : 'sin datos', 'ingresos verificados', !f.verifiedRevenueUsd)}
  </div>
  <p class="small muted">${esc(f.note)} ${f.reuseCount} recursos reutilizados sin costo.</p>
  <h2>Por producción</h2>
  ${f.byProduction.length ? `<div class="card scroll"><table><tr><th>Producción</th><th>Créditos</th></tr>${f.byProduction.map((r) => `<tr><td>${esc(r.production || '—')}</td><td>${fmt(r.credits)}</td></tr>`).join('')}</table></div>` : empty('Sin costos registrados.')}
  <h2>Presupuestos por canal</h2>
  <div class="card scroll"><table><tr><th>Canal</th><th>Por episodio</th><th>Mensual</th></tr>${f.channels.map((c) => `<tr><td>${esc(c.name)} ${chip(c.status === 'active' ? 'active' : 'archived', { active: 'activo', archived: 'plantilla' })}</td><td>${fmt(c.budget.perEpisodeCredits)}</td><td>${fmt(c.budget.monthlyCredits)}</td></tr>`).join('')}</table></div>
  <h2>Registro de gasto (últimos 60)</h2>
  <div class="card scroll"><table><tr><th>Fecha</th><th>Proveedor</th><th>Qué</th><th>Acción</th><th>Costo</th></tr>${f.ledger.slice(0, 60).map((e) => `<tr><td class="small">${when(e.at)}</td><td>${esc(e.provider)}</td><td class="small">${esc(e.episode)} · ${esc(e.kind)} · ${esc(e.item)}</td><td>${esc(e.action)}</td><td>${e.usd !== undefined ? '$' + fmt(e.usd, 4) : fmt(e.estimatedCredits) + ' cr'}</td></tr>`).join('')}</table></div>`;
}

async function viewSettings() {
  const s = await api('/api/settings');
  view.innerHTML = `<p class="small"><a href="#/mas">← Más</a></p><h1>Configuración</h1>
  <p class="sub">Las claves nunca se muestran: aquí solo se ve si están definidas y de dónde vienen.</p>
  <h2>Claves de API</h2>
  <div class="card">
    ${location.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(location.hostname) ? '<p class="small alert warn">Esta conexión no es HTTPS: escribe claves solo desde tu red de casa.</p>' : ''}
    ${Object.entries(s.secrets).map(([n, src]) => `<div class="row between"><code>${esc(n)}</code><span class="chip ${src !== 'sin clave' ? 'done' : ''}">${esc({ panel: 'guardada desde el panel', entorno: 'variable de entorno', 'sin clave': 'sin clave' }[src])}</span></div>`).join('')}
    <label>Clave<select id="sk-name">${Object.keys(s.secrets).map((n) => `<option>${esc(n)}</option>`).join('')}</select></label>
    <label>Valor (vacío = borrar la guardada desde el panel)<input id="sk-value" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    <label>Escribe GUARDAR CLAVE<input id="sk-confirm" autocomplete="off" autocapitalize="characters"></label>
    <button class="btn" id="sk-save">Guardar</button>
    <p class="small muted">Se guarda en el servidor (data/secrets/claves.env, fuera de Git) y se aplica sin reiniciar. Tiene prioridad sobre la variable de entorno.</p>
  </div>
  <h2>Integraciones</h2>
  ${s.integrations.map((i) => `<div class="card"><div class="row between"><h3>${esc(i.name)}</h3><span class="chip ${i.status === 'configurada' ? 'done' : ''}">${esc(i.status)}</span></div>
    ${i.env.filter((e) => e.name).map((e) => `<span class="chip ${e.set ? 'done' : ''}">${esc(e.name)}: ${e.set ? 'definida' : 'no definida'}</span>`).join(' ')}
    <p class="small muted">${esc(i.note)}</p></div>`).join('')}
  <h2>Límites</h2>
  <div class="card small"><p><code>FACTORY_MAX_CREDITS</code>: ${esc(s.limits.FACTORY_MAX_CREDITS ?? 'no definido')} · <code>FACTORY_OFFLINE</code>: ${esc(s.limits.FACTORY_OFFLINE ?? 'no')}</p>
    <p>Tarifas ElevenLabs: ${s.pricing.verified === true ? 'verificadas' : 'verificación parcial'} · USD por crédito: ${esc(s.pricing.elevenlabs.usdPerCredit ?? 'sin dato')}</p>
    <p>Los límites del guionista y del lote diario se cambian en <a href="#/producir">Producir</a>.</p></div>
  <h2>Canales e idiomas</h2>
  <div class="card scroll"><table><tr><th>Canal</th><th>Estado</th><th>Idioma</th><th>Zona</th></tr>${s.channels.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.status)}</td><td>${esc(c.language)}</td><td>${esc(c.timezone)}</td></tr>`).join('')}</table></div>
  <h2>Seguridad y permisos</h2>
  <div class="card small"><p>Servidor en ${esc(s.security.host)}:${esc(s.security.port)} · token ${s.security.tokenFromEnv ? 'definido en DASHBOARD_TOKEN' : 'temporal de la sesión'}.</p><p>${esc(s.security.roles)}</p></div>
  ${na('Perfiles con permisos distintos (editor, revisor).')}`;
  $('#sk-save').onclick = (e) => act(e.target, async () => {
    await put('/api/secrets', { name: $('#sk-name').value, value: $('#sk-value').value, confirm: $('#sk-confirm').value });
    viewSettings();
  }, 'Clave actualizada.');
}

// ---------------------------------------------------------------------------
window.addEventListener('hashchange', router);
(async () => {
  if (TOKEN) {
    // Renueva la cookie de medios (Safari la pierde al cerrar la app de inicio).
    try {
      await login(TOKEN);
    } catch {
      TOKEN = '';
      localStorage.removeItem('cs_token');
    }
  }
  router();
})();

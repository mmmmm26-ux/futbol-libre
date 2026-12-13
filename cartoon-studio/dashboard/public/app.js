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

/** Ejecuta una acción de un botón con estado «ocupado» y aviso del resultado. */
async function act(btn, fn, okMsg) {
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
    const b = e.submitter;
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

  let action = '';
  if (st.rejected) action = `<div class="note red"><b>Rechazada</b> por ${esc(st.rejected.by)} (${when(st.rejected.at)}): ${esc(st.rejected.reason)}. Para recuperarla, pide una corrección: el guionista reescribe con tus notas.</div>`;
  else if (busy) action = `<div class="note">Hay un trabajo en marcha para esta producción. Esta página se actualiza sola.</div>`;
  else if (st.currentStage === 'approval_budget' && cur.status === 'waiting_approval') {
    const need = Number((cur.note || '').match(/--credits (\d+)/)?.[1] || 0);
    action = `<div class="card"><h3>Aprobar presupuesto de audio</h3><p class="small">${esc(cur.note)}</p>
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
  on('#b-budget', (b) => act(b, () => post(`/api/productions/${id}/approve`, { what: 'presupuesto', credits: Number($('#a-cred').value), confirm: $('#a-conf').value.trim() }).then(() => post(`/api/productions/${id}/run`, {})), 'Presupuesto aprobado; producción en cola.').then((r) => r && router()));
  on('#b-pub', (b) => act(b, () => post(`/api/productions/${id}/approve`, { what: 'publicacion', confirm: $('#p-conf').value.trim() }).then(() => post(`/api/productions/${id}/run`, {})), 'Publicación aprobada: se prepara la exportación manual.').then((r) => r && router()));
  on('#b-retry', (b) => act(b, () => post(`/api/productions/${id}/run`, {}), 'En cola.').then((r) => r && router()));
  on('#b-from', (b) => confirm(`¿Rehacer ${id} desde «${d.labels[$('#rf-stage').value]}»?`) && act(b, () => post(`/api/productions/${id}/run`, { from: $('#rf-stage').value, force: true }), 'En cola.').then((r) => r && router()));
  on('#b-revise', (b) => act(b, () => post(`/api/productions/${id}/revise`, { notes: $('#r-notes').value }), 'Corrección enviada al guionista.').then((r) => r && router()));
  on('#b-reject', (b) => act(b, () => post(`/api/productions/${id}/reject`, { reason: $('#x-reason').value, confirm: $('#x-conf').value.trim() }), 'Episodio rechazado.').then((r) => r && router()));
  $$('.f-published').forEach((f) => (f.onsubmit = (e) => {
    e.preventDefault();
    act(e.submitter, () => post(`/api/productions/${id}/published`, { platform: f.dataset.platform, url: f.url.value }), 'Publicación registrada.');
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
  $$('[data-stop]', el).forEach((b) => (b.onclick = (e) => {
    e.preventDefault();
    const running = b.classList.contains('danger');
    if (running && !confirm('¿Detener este trabajo ahora? La etapa interrumpida se repetirá al continuar; el audio ya generado queda en caché.')) return;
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
    <div class="row" style="margin-top:10px"><button class="btn" id="b-idea">Añadir a la cola</button><button class="btn ghost" id="b-write" ${writerBlocked ? 'disabled' : ''}>Escribir guion ahora</button></div>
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
    <label>Modelo</label><select name="model">${MODELS.filter((m) => !w.models || w.models.includes(m)).map((m) => `<option value="${esc(m)}" ${m === w.model ? 'selected' : ''}>${esc(MODEL_LABEL[m] || m)}</option>`).join('')}</select>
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
  $('#b-batch').onclick = (e) => confirm(`¿Lanzar un lote de ${count} videos? Respeta los límites de gasto configurados.`) && act(e.currentTarget, () => post('/api/batch', { count }), 'Lote en cola.').then((r) => r && router());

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
    act(e.submitter, () => put('/api/schedule', { schedule, by: f.by.value, confirm: f.confirm.value.trim() }), 'Calendario guardado.').then((r) => r && router());
  };
  $('#f-writer').onsubmit = (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    act(e.submitter, () => put('/api/writer', { model: f.model.value, maxUsdPerDay: Number(f.maxUsdPerDay.value), maxUsdPerMonth: Number(f.maxUsdPerMonth.value), maxUsdPerScript: Number(f.maxUsdPerScript.value), by: f.by.value, confirm: f.confirm.value.trim() }), 'Límites del guionista guardados.').then((r) => r && router());
  };
  setPoll(async () => renderJobs($('#jobs'), await api('/api/jobs')));
}

// ---------------------------------------------------------------------------
// Series y continuidad
// ---------------------------------------------------------------------------
async function viewSeries() {
  const list = await api('/api/series');
  view.innerHTML = `<h1>Series</h1><p class="sub">Identidad, reparto, episodios y continuidad de cada serie.</p>
  ${list.map((s) => `<a class="card prod" style="grid-template-columns:1fr" href="#/series/${esc(s.id)}"><div class="row between"><h3>${esc(s.title)}</h3><span class="chip">${esc(s.style?.look ?? s.style)}</span></div>
    <div class="muted small">${s.cast.length} voces · ${s.episodes.length} episodio(s) · ${s.scripts.length} guion(es)${s.bible ? ' · biblia' : ''}</div></a>`).join('')}
  ${na('Crear series nuevas desde el panel. Hoy se crean con la skill series-creator o copiando series/<id>/series.json.')}`;
}

async function viewSeriesDetail(id) {
  const [list, cont] = await Promise.all([api('/api/series'), api('/api/continuity/' + id)]);
  const s = list.find((x) => x.id === id);
  if (!s) throw new Error('Serie inexistente.');
  const mem = cont.memory;
  view.innerHTML = `
  <p class="small"><a href="#/series">← Series</a></p>
  <h1>${esc(s.title)}</h1><p class="sub">${esc(s.subtitle || '')} · estilo ${esc(s.style?.look ?? s.style)}</p>

  <h2>Continuidad</h2>
  <div class="card">${mem.next.mustContinue ? `<p><b>El episodio ${mem.next.number} debe continuar:</b> ${esc(mem.next.mustContinue)}</p>` : `<p>Próximo episodio: ${mem.next.number}. Sin decisión pendiente.</p>`}
    <p class="small muted">El guionista recibe esta memoria (episodios, decisiones, votos, personajes y escenarios) en cada guion nuevo.</p></div>
  ${mem.episodes.map((e) => `<div class="card"><div class="row between"><h3>${e.number}. ${esc(e.title)}</h3><span class="muted small">${esc(e.id)}</span></div>
    ${e.logline ? `<p class="small">${esc(e.logline)}</p>` : ''}
    ${e.decision ? `<p class="small"><b>Decisión:</b> ${esc(e.decision.question)} ${e.decision.options.map((o) => `<span class="chip ${e.vote?.winner === o.key ? 'done' : ''}">${esc(o.key)}. ${esc(o.label)}</span>`).join(' ')}</p>
      ${e.vote ? `<p class="small">Ganó <b>${esc(e.vote.winner)}</b>${e.vote.tally ? ' (' + esc(e.vote.tally) + ')' : ''}.</p>` : `<form class="f-vote row" data-ep="${esc(e.id)}"><select name="winner" style="width:90px">${e.decision.options.map((o) => `<option>${esc(o.key)}</option>`).join('')}</select><input name="tally" placeholder="Recuento (ej.: A 120 · B 80)" style="flex:1" /><button class="btn small">Registrar voto</button></form>`}` : ''}
    <p class="small muted">Personajes: ${esc(e.characters.join(', ') || '—')} · escenarios: ${esc(e.sets.join(', ') || '—')}</p></div>`).join('') || empty('Sin episodios.')}

  <h2>Reparto y voces</h2>
  <div class="card scroll"><table><tr><th>Papel</th><th>Personaje</th><th>Voz</th><th>Efecto</th></tr>${s.cast.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.character || '— (solo voz)')}</td><td class="mono">${esc(c.voiceId)}<br><span class="muted">${esc(c.model || '')}</span></td><td>${esc(c.fx || '—')}</td></tr>`).join('')}</table></div>
  ${cont.characters.length ? `<h3 style="margin-top:12px">Personajes creados por datos</h3><div class="card small">${cont.characters.map((c) => `<b>${esc(c.name)}</b> (${esc(c.id)}): ${esc(c.description)}`).join('<br>')}</div>` : ''}

  <h2>Episodios</h2>
  <div class="card scroll"><table><tr><th>#</th><th>Título</th><th>Duración</th></tr>${s.episodes.sort((a, b) => a.number - b.number).map((e) => `<tr><td>${e.number}</td><td>${esc(e.title)}<br><span class="muted small mono">${esc(e.file)}</span></td><td>${e.duration ? fmt(e.duration, 1) + ' s' : '—'}</td></tr>`).join('')}</table></div>

  ${s.bible ? `<h2>Biblia visual</h2><details class="card" id="bible"><summary>Abrir biblia</summary><div class="copy small" id="bible-text">Cargando…</div></details>` : ''}`;

  $$('.f-vote').forEach((f) => (f.onsubmit = (e) => {
    e.preventDefault();
    act(e.submitter, () => post(`/api/continuity/${id}/vote`, { episode: f.dataset.ep, winner: f.winner.value, tally: f.tally.value || undefined }), 'Voto registrado: el próximo guion continuará esa opción.').then((r) => r && router());
  }));
  if ($('#bible')) $('#bible').addEventListener('toggle', async () => {
    if ($('#bible-text').dataset.loaded) return;
    const f = await api('/api/file?path=' + encodeURIComponent(s.bible));
    $('#bible-text').textContent = f.content;
    $('#bible-text').dataset.loaded = '1';
  });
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

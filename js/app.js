// Arranque: enrutado por hash, render, delegación de eventos, captura rápida y temporizador de IA.
import { $, $$, db, ls, esc, hoy, mmss, alCambiar, syncInfo, sincronizar, syncActivo, registrarResumen } from './core.js';
import { acciones, formularios, registrar, toast, modal, cerrarModal, leerForm, opciones, avisar } from './ui.js';
import { CAT_DUDA, TIPO_FALLO, temasOrdenados, nombreTemaLargo, resumenMarkdown } from './dominio.js';
import { vistaSesion, sesionActiva, tick, contarCaptura } from './sesion.js';
import * as V from './vistas.js';

registrarResumen(() => resumenMarkdown());

const RUTAS = {
  hoy: ['Hoy', () => V.vistaHoy()],
  sesion: ['Sesión', () => vistaSesion()],
  tracker: ['Tracker', () => V.vistaTracker()],
  plan: ['Plan', () => V.vistaPlan()],
  temario: ['Temario', () => V.vistaTemario()],
  dudas: ['Dudas', () => V.vistaDudas()],
  errores: ['Errores', () => V.vistaErrores()],
  datos: ['Datos', () => V.vistaDatos()],
  analitica: ['Analítica', () => V.vistaAnalitica()],
  ia: ['IA', (a, b) => V.vistaIA(a, b)],
  guia: ['Guía', (a) => V.vistaGuia(a)],
  ajustes: ['Ajustes', () => V.vistaAjustes()],
  tema: [null, (id) => V.vistaTema(id)],
};

const ruta = () => { const [r, ...args] = location.hash.replace(/^#\/?/, '').split('?')[0].split('/'); return { r: RUTAS[r] ? r : 'hoy', args: args.map(decodeURIComponent) }; };

function pintarNav() {
  const { r } = ruta();
  $('#nav').innerHTML = Object.entries(RUTAS).filter(([, [n]]) => n).map(([k, [n]]) => {
    let badge = '';
    if (k === 'dudas') { const x = db.where('dudas', (d) => d.estado !== 'resuelta').length; if (x) badge = x; }
    if (k === 'sesion' && sesionActiva()) badge = '●';
    return `<a href="#/${k}" class="${k === r || (r === 'tema' && k === 'temario') ? 'activo' : ''}">${n}${badge ? ` <span class="badge">${badge}</span>` : ''}</a>`;
  }).join('');
}

// Conserva el foco y el scroll al re-renderizar (los cambios se guardan al salir de cada campo).
function claveFoco(el) {
  if (!el || el === document.body) return null;
  if (el.dataset.guardar) return `[data-guardar="${el.dataset.guardar}"]`;
  if (el.id) return '#' + CSS.escape(el.id);
  const f = el.form?.dataset.form;
  if (f && el.name) return `form[data-form="${f}"] [name="${CSS.escape(el.name)}"]${el.type === 'checkbox' || el.type === 'radio' ? `[value="${CSS.escape(el.value)}"]` : ''}`;
  return null;
}

let ultimaRuta = '';
function render() {
  const { r, args } = ruta();
  const foco = claveFoco(document.activeElement);
  const sel = document.activeElement && 'selectionStart' in document.activeElement ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  const main = $('#main');
  try { main.innerHTML = RUTAS[r][1](...args); } catch (e) { console.error(e); main.innerHTML = `<div class="tarjeta aviso">Error al mostrar esta vista: ${esc(e.message)}</div>`; }
  const hashBase = location.hash.split('?')[0];
  if (hashBase !== ultimaRuta) { ultimaRuta = hashBase; if (r !== 'guia') window.scrollTo(0, 0); }
  else if (foco) { const el = $(foco); if (el) { el.focus({ preventScroll: true }); if (sel && 'setSelectionRange' in el) try { el.setSelectionRange(...sel); } catch {} } }
  pintarNav();
  document.title = (RUTAS[r][0] || 'Tema') + ' · Sistema de estudio';
  if (r === 'ia') V.generarPromptActual();
  if (r === 'guia') filtrarGuia();
  tick();
}

alCambiar(render);
window.addEventListener('hashchange', render);
document.addEventListener('rerender', render);
document.addEventListener('sync-extra', () => { const { r } = ruta(); if (r === 'hoy' || r === 'ia') render(); });
document.addEventListener('sync-estado', pintarSync);

function pintarSync() {
  const e = syncInfo.estado;
  const txt = { local: 'Solo local', pendiente: 'Cambios sin subir', sync: 'Sincronizando…', ok: 'Sincronizado', error: 'Error de sync' }[e] || e;
  const el = $('#sync');
  el.className = 'sync s-' + e; el.textContent = txt; el.title = syncInfo.error || (syncInfo.ultimo ? 'Última: ' + new Date(syncInfo.ultimo).toLocaleString() : '');
}

// ---------- delegación ----------
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (el && !el.matches('input[type=file]')) {
    const fn = acciones[el.dataset.act];
    if (fn) { if (el.tagName !== 'INPUT') ev.preventDefault(); fn(el, ev); }
    return;
  }
  const fila = ev.target.closest('tr[data-ir]');
  if (fila && !ev.target.closest('a,button,input,select')) location.hash = fila.dataset.ir;
  if (ev.target.id === 'modal') cerrarModal();
});

document.addEventListener('submit', (ev) => {
  const f = ev.target.closest('form[data-form]'); if (!f) return;
  ev.preventDefault();
  formularios[f.dataset.form]?.(leerForm(f), f, ev.submitter);
});

document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset.actCambio) return V[el.dataset.actCambio]?.(el);
  if (el.dataset.guardar) {
    const [col, id, campo] = el.dataset.guardar.split(':');
    const v = el.type === 'checkbox' ? el.checked : el.value;
    if (db.get(col, id)?.[campo] !== v) db.patch(col, id, { [campo]: v }, { render: false });
    return;
  }
  if (el.dataset.nav) {
    const extra = el.dataset.extra ? '&' + el.dataset.extra : '';
    const k = { tracker: 'a', dudas: 't', errores: 't', datos: 't' }[el.dataset.nav];
    location.hash = `#/${el.dataset.nav}?${k}=${el.value}${extra}`; return;
  }
  if (el.matches('[data-cambio-tema]')) { const p = new URLSearchParams(location.hash.split('?')[1] || ''); p.set('tema', el.value); location.hash = '#/sesion?' + p; return; }
  const f = el.closest('form[data-auto]');
  if (f) formularios[f.dataset.form]?.(leerForm(f), f);
  if (el.closest('form[data-vivo]')) V.generarPromptActual();
});

document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.dataset.espejo) { const s = $(`[data-salida="${el.dataset.espejo}"]`); if (s) s.textContent = el.value; }
  if (el.closest('form[data-vivo]') && el.id !== 'prompt-salida') V.generarPromptActual();
  if (el.id === 'buscar-guia') filtrarGuia();
});

// ---------- guía: búsqueda ----------
function filtrarGuia() {
  const art = $('#guia-art'); const q = ($('#buscar-guia')?.value || '').trim().toLowerCase();
  if (!art) return;
  let visible = true;
  for (const el of art.children) {
    if (el.tagName === 'H2' || el.tagName === 'H1') visible = !q || seccionContiene(el, q);
    el.hidden = !visible;
  }
}
function seccionContiene(h, q) {
  let t = h.textContent; let n = h.nextElementSibling;
  while (n && n.tagName !== 'H2' && n.tagName !== 'H1') { t += ' ' + n.textContent; n = n.nextElementSibling; }
  return t.toLowerCase().includes(q);
}

// ---------- captura rápida ----------
const TIPOS_CAPTURA = { duda: 'Duda', hueco: 'Hueco', dato: 'Dato', error: 'Error', tarjeta: 'Tarjeta', problema: 'Problema' };
window.capturar = function capturar(k = 'duda', pre = {}) {
  const temaId = pre.temaId || sesionActiva()?.temaId || ls.get('se.ultimoTema', '');
  const selT = `<label>Tema<select name="temaId"><option value="">— sin tema —</option>${temasOrdenados().map((t) => `<option value="${t.id}"${t.id === temaId ? ' selected' : ''}>${esc(nombreTemaLargo(t))}</option>`).join('')}</select></label>`;
  const campos = {
    duda: `<label>Duda (verbalízala para que, al responderla, baje tu confusión)<textarea name="texto" rows="3" autofocus required></textarea></label>
      <fieldset class="chips"><legend>Dirección</legend>${Object.entries(CAT_DUDA).filter(([c]) => c !== 'hueco').map(([c, n], i) => `<label><input type="radio" name="categoria" value="${c}" ${i === 2 ? 'checked' : ''}> ${n}</label>`).join('')}</fieldset>
      <label class="check"><input type="checkbox" name="limitante"> Me impide seguir el tema</label>`,
    hueco: `<label>¿Qué conocimiento previo te falta?<textarea name="texto" rows="2" autofocus required></textarea></label>
      <label class="check"><input type="checkbox" name="limitante"> Es limitante: no puedo seguir sin cubrirlo</label>
      <p class="chico">Limitante → pausa con tiempo límite (puedes usar el prompt «Cubrir un hueco»). No limitante → se resuelve al final de la sesión.</p>`,
    dato: `<label>Dato (plazo, cifra, fecha, artículo, mayoría, órgano…)<input name="texto" autofocus required></label>
      <div class="fila"><label>Página<input name="pagina" inputmode="numeric"></label><label class="check"><input type="checkbox" name="razonado"> Lo razoné</label></div>
      <p class="chico">No lo memorices ahora: al terminar el tema irá a NotebookLM.</p>`,
    error: `<label>Error / laguna<input name="texto" autofocus required></label>
      <label>Tipo<select name="tipo">${opciones(TIPO_FALLO, 'olvido')}</select></label>
      <label>Corrección (lo correcto y por qué)<textarea name="correccion" rows="2"></textarea></label>`,
    tarjeta: `<label>Pregunta (frente)<input name="frente" autofocus required value="${esc(pre.frente || '')}"></label>
      <label>Respuesta exacta (reverso)<textarea name="reverso" rows="2" required>${esc(pre.reverso || '')}</textarea></label>
      <label>Codificación / mnemotecnia<input name="pista"></label>
      <label>Clase<select name="clase">${opciones({ dato: 'Dato', literal: 'Frase literal', pregunta: 'Pregunta corta (para repasos)' }, 'dato')}</select></label>`,
    problema: `<label>Problema (referencia)<input name="ref" autofocus></label>
      <fieldset class="chips"><legend>Resultado</legend>${['resuelto', 'parcial', 'no'].map((r, i) => `<label><input type="radio" name="resultado" value="${r}" ${i === 0 ? 'checked' : ''}> ${r}</label>`).join('')}</fieldset>
      <div class="fila"><label>Tipo de fallo<select name="tipoFallo">${opciones({ comprension: TIPO_FALLO.comprension, formula: TIPO_FALLO.formula, planteamiento: TIPO_FALLO.planteamiento, calculo: TIPO_FALLO.calculo }, '', '—')}</select></label><label>Minutos<input type="number" name="minutos" min="1"></label></div>
      <label>Aprendizaje / primer paso<input name="notas"></label>`,
  };
  modal(`<div class="segmentos">${Object.entries(TIPOS_CAPTURA).map(([x, n]) => `<a href="#" class="${x === k ? 'activo' : ''}" data-act="capturaTipo" data-k="${x}">${n}</a>`).join('')}</div>
    <form id="form-captura" class="pila" data-k="${k}">${campos[k]}${selT}
    <div class="fila fin"><button type="submit" class="btn" name="otra" value="1">Guardar y otra</button><button type="submit" class="btn prim">Guardar</button></div>
    <p class="chico">Ctrl+Enter guarda.</p></form>`, {
    onMount: (m) => {
      const f = m.querySelector('#form-captura');
      f.addEventListener('submit', (ev) => { ev.preventDefault(); ev.stopPropagation(); guardarCaptura(k, leerForm(f), ev.submitter?.name === 'otra'); });
      f.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); f.requestSubmit(); } });
    },
  });
};

function guardarCaptura(k, o, otra) {
  const temaId = o.temaId || null; if (temaId) ls.set('se.ultimoTema', temaId);
  const f = hoy();
  if (k === 'duda' || k === 'hueco') { db.put('dudas', { temaId, texto: o.texto, categoria: k === 'hueco' ? 'hueco' : o.categoria, limitante: o.limitante, estado: 'abierta', fecha: f }); contarCaptura('dudas'); }
  if (k === 'dato') { db.put('datos', { temaId, texto: o.texto, pagina: o.pagina, razonado: o.razonado, estado: 'capturado', fecha: f }); contarCaptura('datos'); }
  if (k === 'error') { db.put('errores', { temaId, texto: o.texto, tipo: o.tipo, correccion: o.correccion, veces: 1, estado: 'activo', fecha: f, origen: sesionActiva() ? 'sesión' : 'manual' }); contarCaptura('errores'); }
  if (k === 'tarjeta') db.put('tarjetas', { temaId, frente: o.frente, reverso: o.reverso, pista: o.pista, clase: o.clase, caja: 1, proxima: f });
  if (k === 'problema') {
    const p = db.put('problemas', { temaId, fecha: f, ref: o.ref, resultado: o.resultado, tipoFallo: o.resultado === 'resuelto' ? '' : o.tipoFallo, minutos: o.minutos, notas: o.notas });
    if (o.resultado !== 'resuelto') db.put('errores', { temaId, texto: `Problema ${o.ref || ''}: ${o.notas || 'no salió'}`.trim(), tipo: o.tipoFallo || 'planteamiento', veces: 1, estado: 'activo', fecha: f, origen: 'problema', problemaId: p.id });
    contarCaptura('problemas');
  }
  toast(`${TIPOS_CAPTURA[k]} guardado.`, { tipo: 'ok', ms: 1800 });
  if (otra) window.capturar(k, { temaId }); else cerrarModal();
}

registrar({
  cerrarModal,
  capturar(el) { window.capturar(el.dataset.k, { temaId: el.dataset.tema || undefined }); },
  capturaTipo(el) { window.capturar(el.dataset.k, { temaId: $('#form-captura [name="temaId"]')?.value }); },
});

// ---------- temporizador de IA (evita bucles de pregunta-respuesta) ----------
let iaFin = ls.get('se.timerIA', null), iaInt = null;
window.timerIA = (min) => { iaFin = Date.now() + min * 60000; ls.set('se.timerIA', iaFin); arrancarTimerIA(); toast(`Temporizador de IA: ${min} min. Luego, vuelve al temario.`); };
function arrancarTimerIA() {
  clearInterval(iaInt); const el = $('#timer-ia');
  if (!iaFin) { el.hidden = true; return; }
  const paso = () => {
    const r = iaFin - Date.now();
    if (r <= 0) { clearInterval(iaInt); iaFin = null; ls.del('se.timerIA'); el.hidden = true; avisar('Tiempo de IA agotado', 'Vuelve al temario.'); toast('Tiempo de IA agotado: vuelve al temario. Si queda algo, anótalo como duda.', { tipo: 'aviso', ms: 10000 }); return; }
    el.hidden = false; el.textContent = 'IA ' + mmss(r);
  };
  paso(); iaInt = setInterval(paso, 1000);
}
registrar({ pararTimerIA() { iaFin = null; ls.del('se.timerIA'); arrancarTimerIA(); } });

// ---------- teclado ----------
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') { cerrarModal(); return; }
  const enCampo = ev.target.closest('input,textarea,select,[contenteditable]');
  if (enCampo || ev.ctrlKey || ev.metaKey || ev.altKey || !$('#modal').hidden) return;
  const S = sesionActiva();
  if ((ev.key === '+' || ev.key === '=') && S && S.fases[S.i].k === 'estudio') { ev.preventDefault(); acciones.pag({ dataset: { d: '1' } }); }
  else if (ev.key === 'd') { ev.preventDefault(); window.capturar('duda'); }
  else if (ev.key === 'c') { ev.preventDefault(); window.capturar('dato'); }
  else if (ev.key === 'e') { ev.preventDefault(); window.capturar('error'); }
});

// ---------- arranque ----------
pintarSync();
arrancarTimerIA();
render();
if (syncActivo()) sincronizar();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// Piezas de interfaz compartidas: acciones delegadas, toasts, modales, formularios y avisos.
import { $, esc, copiar } from './core.js';

export const acciones = {};
export const formularios = {};
export const registrar = (obj) => Object.assign(acciones, obj);
export const registrarForm = (obj) => Object.assign(formularios, obj);

export function toast(msg, { tipo = '', ms = 3500, accion = null } = {}) {
  const cont = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + tipo;
  el.innerHTML = `<span>${esc(msg)}</span>${accion ? `<button class="btn chico">${esc(accion.txt)}</button>` : ''}`;
  if (accion) el.querySelector('button').onclick = () => { accion.fn(); el.remove(); };
  cont.appendChild(el);
  setTimeout(() => el.remove(), accion ? ms + 4000 : ms);
}

let alCerrarModal = null;
export function modal(html, { onMount, alCerrar, ancho = '' } = {}) {
  const m = $('#modal');
  m.innerHTML = `<div class="modal-caja ${ancho}" role="dialog" aria-modal="true"><button class="modal-x" data-act="cerrarModal" aria-label="Cerrar">✕</button>${html}</div>`;
  m.hidden = false;
  document.body.classList.add('con-modal');
  alCerrarModal = alCerrar || null;
  onMount?.(m.firstElementChild);
  const f = m.querySelector('[autofocus]') || m.querySelector('input,textarea,select');
  f?.focus();
}
export function cerrarModal() {
  const m = $('#modal'); if (m.hidden) return;
  m.hidden = true; m.innerHTML = ''; document.body.classList.remove('con-modal');
  const fn = alCerrarModal; alCerrarModal = null; fn?.();
}
export function preguntar(msg, { si = 'Sí', no = 'Cancelar', peligro = false } = {}) {
  return new Promise((res) => {
    let r = false;
    modal(`<p class="pregunta">${esc(msg)}</p><div class="fila fin"><button class="btn" data-act="cerrarModal">${esc(no)}</button><button class="btn ${peligro ? 'peligro' : 'prim'}" id="btn-si">${esc(si)}</button></div>`, {
      onMount: (c) => { c.querySelector('#btn-si').onclick = () => { r = true; cerrarModal(); }; c.querySelector('#btn-si').focus(); },
      alCerrar: () => res(r),
    });
  });
}

export async function copiarConAviso(texto, msg = 'Copiado al portapapeles', extra) {
  const ok = await copiar(texto);
  toast(ok ? msg : 'No se pudo copiar; selecciona y copia a mano.', { tipo: ok ? 'ok' : 'error', ...(extra || {}) });
  return ok;
}

// Lee un formulario a objeto: números en inputs type=number/range, booleanos en checkbox, múltiples en checkbox[name$=[]].
export function leerForm(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.name.endsWith('[]')) { const k = el.name.slice(0, -2); o[k] ||= []; if (el.checked) o[k].push(el.value); continue; }
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else if (el.type === 'number' || el.type === 'range') o[el.name] = el.value === '' ? null : +el.value;
    else o[el.name] = el.value.trim();
  }
  return o;
}

export const opciones = (obj, sel, vacio) => (vacio != null ? `<option value="">${esc(vacio)}</option>` : '') + Object.entries(obj).map(([k, v]) => `<option value="${esc(k)}"${String(k) === String(sel ?? '') ? ' selected' : ''}>${esc(v)}</option>`).join('');

export const respuestaIA = (d) => (d.respuestaIA ? `<details class="resp-ia"><summary>Ver respuesta de la IA (léela, ciérrala y explícala con tus palabras)</summary><div class="resp">${esc(d.respuestaIA)}</div></details>` : '');
export const chipIA = (d) => (d.respuestaIA ? ' <span class="chip azul">IA respondió</span>' : '');

// Botón «?» junto a un campo: despliega debajo qué configura ese campo.
export const q = (txt) => `<button type="button" class="q" data-act="verQ" aria-label="¿Qué es esto?" aria-expanded="false">?</button><small class="expl" hidden>${esc(txt)}</small>`;
registrar({ verQ(el) { const x = el.nextElementSibling; x.hidden = !x.hidden; el.setAttribute('aria-expanded', String(!x.hidden)); } });

export const ayuda = (ancla, txt = '¿Cómo funciona?') => `<a class="ayuda" href="#/guia/${ancla}" title="Ver en la guía">ⓘ ${esc(txt)}</a>`;

// Sonido + vibración + notificación al terminar una fase.
let ctxAudio = null;
export function avisar(titulo, cuerpo = '') {
  try {
    ctxAudio ||= new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctxAudio.createOscillator(); const g = ctxAudio.createGain();
      o.frequency.value = 880; g.gain.setValueAtTime(0.0001, ctxAudio.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctxAudio.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctxAudio.currentTime + t + 0.2);
      o.connect(g).connect(ctxAudio.destination); o.start(ctxAudio.currentTime + t); o.stop(ctxAudio.currentTime + t + 0.22);
    });
  } catch {}
  try { navigator.vibrate?.([200, 100, 200]); } catch {}
  try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification(titulo, { body: cuerpo }); } catch {}
}
export function pedirPermisoNotif() { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch {} }

let wake = null;
export async function mantenerPantalla(on) {
  try {
    if (on && 'wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
    if (!on && wake) { await wake.release(); wake = null; }
  } catch {}
}

// Markdown mínimo para la guía y las notas de la IA (encabezados, listas, tablas, negrita, cursiva, código, citas).
export function md(src) {
  const lineas = src.replace(/\r/g, '').split('\n');
  let html = '', lista = null, tabla = null, parr = [];
  const inline = (s) => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const cerrarP = () => { if (parr.length) { html += `<p>${inline(parr.join(' '))}</p>`; parr = []; } };
  const cerrarL = () => { if (lista) { html += `</${lista}>`; lista = null; } };
  const cerrarT = () => { if (tabla) { html += '</tbody></table></div>'; tabla = null; } };
  for (const l of lineas) {
    const h = l.match(/^(#{1,4})\s+(.*?)(?:\s*\{#([\w-]+)\})?\s*$/);
    if (h) { cerrarP(); cerrarL(); cerrarT(); const n = h[1].length; html += `<h${n}${h[3] ? ` id="g-${h[3]}"` : ''}>${inline(h[2])}</h${n}>`; continue; }
    if (/^\|/.test(l)) {
      cerrarP(); cerrarL();
      const celdas = l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      if (celdas.every((c) => /^:?-+:?$/.test(c))) continue;
      if (!tabla) { tabla = true; html += `<div class="tabla-scroll"><table class="tabla"><thead><tr>${celdas.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>`; continue; }
      html += `<tr>${celdas.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`; continue;
    }
    cerrarT();
    const li = l.match(/^\s*([-*]|\d+\.)\s+(.*)$/);
    if (li) { cerrarP(); const tipo = /\d/.test(li[1]) ? 'ol' : 'ul'; if (lista !== tipo) { cerrarL(); html += `<${tipo}>`; lista = tipo; } html += `<li>${inline(li[2])}</li>`; continue; }
    if (/^>\s?/.test(l)) { cerrarP(); cerrarL(); html += `<blockquote>${inline(l.replace(/^>\s?/, ''))}</blockquote>`; continue; }
    if (/^---+$/.test(l.trim())) { cerrarP(); cerrarL(); html += '<hr>'; continue; }
    if (!l.trim()) { cerrarP(); cerrarL(); continue; }
    if (lista && /^\s{2,}/.test(l)) { html = html.replace(/<\/li>$/, ' ' + inline(l.trim()) + '</li>'); continue; }
    cerrarL(); parr.push(l.trim());
  }
  cerrarP(); cerrarL(); cerrarT();
  return html;
}

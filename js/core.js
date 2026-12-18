// Núcleo: utilidades, almacén local con fusión por registro y sincronización con GitHub Gist.

// ---------- utilidades ----------
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const round = (n, d = 0) => { const f = 10 ** d; return Math.round(n * f) / f; };
export const sum = (a) => a.reduce((s, x) => s + (+x || 0), 0);
export const avg = (a) => (a.length ? sum(a) / a.length : null);

export function fechaISO(d = new Date()) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}
export const hoy = () => fechaISO();
export const parseF = (s) => new Date(s + 'T00:00:00');
export const diasEntre = (a, b) => Math.round((parseF(b) - parseF(a)) / 86400000);
export const sumaDias = (s, n) => { const d = parseF(s); d.setDate(d.getDate() + n); return fechaISO(d); };
export function lunes(s = hoy()) { const d = parseF(s); const w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return fechaISO(d); }
export function semanaId(s = hoy()) {
  const d = parseF(s); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(d.getFullYear(), 0, 4);
  const n = 1 + Math.round(((d - w1) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7);
  return `${d.getFullYear()}-W${String(n).padStart(2, '0')}`;
}
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export const fCorta = (s) => { if (!s) return '—'; const d = parseF(s); return `${d.getDate()} ${MESES[d.getMonth()]}`; };
export const fLarga = (s) => { const d = parseF(s); return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}`; };
export const nombreDia = (i) => ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][i];
export const mmss = (ms) => { const neg = ms < 0; ms = Math.abs(ms); const t = Math.floor(ms / 1000); const m = Math.floor(t / 60); const s = t % 60; return `${neg ? '+' : ''}${m}:${String(s).padStart(2, '0')}`; };

export async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch {
    const t = document.createElement('textarea'); t.value = texto; document.body.appendChild(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  }
}

export function descargar(nombre, texto, tipo = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: tipo }));
  a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// localStorage puede fallar (modo privado); nunca rompemos la app por eso.
export const ls = {
  get(k, def = null) { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch { return def; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

// ---------- modelo ----------
export const COLS = ['asignaturas', 'temas', 'sesiones', 'dudas', 'errores', 'problemas', 'datos', 'tarjetas', 'checkins', 'semanas'];

export const CONFIG_DEF = {
  nombre: '',
  perfil: '', // contexto del estudiante para los prompts de IA
  bloqueMin: 50, descansoMin: 10, primingMin: 5, reconstruccionMin: 5,
  ritmo: 5, // caras por hora objetivo
  horasSemana: 20,
  bloquesPorRepaso: 1,
  bloquesSimulacro: 4,
  semanasMargen: 2, // semanas finales reservadas a repasos/simulacros
  intervalos: [2, 5, 7, 14, 30],
  umbralNaranja: 50, umbralVerde: 70,
  diaErrores: 6, // sábado
  lluviaMin: 15,
  suenoMin: 7,
  atascoMin: 5,
  dudasMin: 25,
  iaMin: 10,
  intentoMin: 15,
  modoPrompt: 'datos', // 'datos' (incluye datos) | 'gist' (Claude Code lee el gist)
  urlApp: '',
};

const vacio = () => ({ schema: 1, config: { ...CONFIG_DEF, u: 0 }, ...Object.fromEntries(COLS.map((c) => [c, []])) });

const K_STATE = 'se.state', K_GIST = 'se.gist', K_SYNC = 'se.sync';
let state = normaliza(ls.get(K_STATE) || vacio());
const oyentes = new Set();
export const alCambiar = (fn) => oyentes.add(fn);
const emitir = () => oyentes.forEach((fn) => fn());

function normaliza(s) {
  const b = vacio();
  const out = { ...b, ...s };
  out.config = { ...CONFIG_DEF, ...(s.config || {}) };
  for (const c of COLS) if (!Array.isArray(out[c])) out[c] = [];
  return out;
}

export const db = {
  all(col) { return state[col].filter((r) => !r._del); },
  get(col, id) { return state[col].find((r) => r.id === id && !r._del) || null; },
  where(col, fn) { return this.all(col).filter(fn); },
  put(col, rec, { render = true } = {}) {
    rec = { ...rec };
    rec.id ||= uid();
    rec.c ||= Date.now();
    rec.u = Date.now();
    const i = state[col].findIndex((r) => r.id === rec.id);
    if (i >= 0) state[col][i] = rec; else state[col].push(rec);
    cambio(render);
    return rec;
  },
  patch(col, id, cambios, opts) { const r = state[col].find((x) => x.id === id); if (!r) return null; return this.put(col, { ...r, ...cambios }, opts); },
  del(col, id) {
    const i = state[col].findIndex((r) => r.id === id);
    if (i >= 0) state[col][i] = { id, _del: true, u: Date.now() };
    cambio();
  },
  get config() { return state.config; },
  setConfig(p) { state.config = { ...state.config, ...p, u: Date.now() }; cambio(); },
  snapshot() { return state; },
  reemplazar(nuevo) { state = normaliza(nuevo); cambio(); },
  fusionar(otro) { state = fusiona(state, normaliza(otro)); cambio(); },
};

let silencio = 0;
export function lote(fn) { silencio++; try { fn(); } finally { silencio--; } cambio(); }

// render=false guarda y sincroniza sin redibujar (edición en línea: el DOM ya muestra el valor
// y redibujar a mitad de un clic haría que el botón pulsado desapareciera).
function cambio(render = true) {
  if (silencio) return;
  ls.set(K_STATE, state);
  sucio = true;
  programarSync();
  if (render) emitir();
}

// Fusión: por registro, gana el más reciente (campo u). Los borrados son lápidas {_del}.
function fusiona(a, b) {
  const out = { schema: 1 };
  out.config = (b.config?.u || 0) > (a.config?.u || 0) ? b.config : a.config;
  const limite = Date.now() - 120 * 86400000;
  for (const c of COLS) {
    const m = new Map();
    for (const r of a[c] || []) m.set(r.id, r);
    for (const r of b[c] || []) { const x = m.get(r.id); if (!x || (r.u || 0) > (x.u || 0)) m.set(r.id, r); }
    out[c] = [...m.values()].filter((r) => !(r._del && r.u < limite));
  }
  return normaliza(out);
}

const firma = (s) => [s.config?.u || 0, ...COLS.map((c) => (s[c] || []).map((r) => r.id + ':' + (r.u || 0)).sort().join(','))].join('|');

// ---------- sincronización con Gist ----------
export const ARCH = { datos: 'estudio.json', resumen: 'resumen.md', notas: 'ia-notas.md', inbox: 'ia-inbox.json' };
export const gistCfg = () => ls.get(K_GIST, { token: '', id: '' });
export const setGistCfg = (c) => { ls.set(K_GIST, c); };
export const syncInfo = { estado: 'local', ultimo: ls.get(K_SYNC, null), error: '', notas: '', inbox: null };
let sucio = false, timer = null, enCurso = null;
let generarResumen = () => '';
export const registrarResumen = (fn) => { generarResumen = fn; };

function setEstado(e, err = '') { syncInfo.estado = e; syncInfo.error = err; document.dispatchEvent(new CustomEvent('sync-estado')); }

async function api(metodo, ruta, cuerpo) {
  const { token } = gistCfg();
  const r = await fetch('https://api.github.com' + ruta, {
    method: metodo,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  if (!r.ok) {
    let msg = r.status + ' ' + r.statusText;
    try { msg += ': ' + (await r.json()).message; } catch {}
    if (r.status === 401) msg = 'Token inválido o caducado (401).';
    if (r.status === 404) msg = 'Gist no encontrado o el token no tiene permiso «gist» (404).';
    throw new Error(msg);
  }
  return r.json();
}

async function contenido(archivo) {
  if (!archivo) return null;
  if (!archivo.truncated) return archivo.content;
  const r = await fetch(archivo.raw_url);
  return r.text();
}

export const syncActivo = () => { const g = gistCfg(); return !!(g.token && g.id); };

function programarSync(ms = 4000) {
  if (!syncActivo()) { setEstado('local'); return; }
  setEstado('pendiente');
  clearTimeout(timer);
  timer = setTimeout(() => sincronizar(), ms);
}

export async function sincronizar({ forzarSubida = false } = {}) {
  if (!syncActivo()) { setEstado('local'); return; }
  if (enCurso) return enCurso;
  enCurso = (async () => {
    setEstado('sync');
    try {
      const { id } = gistCfg();
      const g = await api('GET', '/gists/' + id);
      const raw = await contenido(g.files[ARCH.datos]);
      let remoto = null;
      if (raw) { try { remoto = normaliza(JSON.parse(raw)); } catch { throw new Error(`${ARCH.datos} del gist no es JSON válido.`); } }
      syncInfo.notas = (await contenido(g.files[ARCH.notas])) || '';
      const inboxRaw = await contenido(g.files[ARCH.inbox]);
      syncInfo.inbox = null;
      if (inboxRaw && inboxRaw.trim() && inboxRaw.trim() !== '{}') { try { syncInfo.inbox = JSON.parse(inboxRaw); } catch { syncInfo.inbox = { error: 'ia-inbox.json no es JSON válido' }; } }

      const local = state;
      const fusion = remoto ? fusiona(local, remoto) : local;
      const cambioLocal = firma(fusion) !== firma(local);
      state = fusion;
      ls.set(K_STATE, state);
      if (forzarSubida || sucio || !remoto || firma(fusion) !== firma(remoto)) {
        await api('PATCH', '/gists/' + id, {
          files: {
            [ARCH.datos]: { content: JSON.stringify(state) },
            [ARCH.resumen]: { content: generarResumen() || '# Resumen\n' },
          },
        });
      }
      sucio = false;
      syncInfo.ultimo = Date.now(); ls.set(K_SYNC, syncInfo.ultimo);
      setEstado('ok');
      if (cambioLocal) emitir(); else document.dispatchEvent(new CustomEvent('sync-extra'));
    } catch (e) {
      setEstado('error', e.message || String(e));
    } finally { enCurso = null; }
  })();
  return enCurso;
}

export async function crearGist(token) {
  setGistCfg({ token, id: '' });
  const g = await api('POST', '/gists', {
    description: 'Sistema de estudio · base de datos (no editar estudio.json a mano)',
    public: false,
    files: {
      [ARCH.datos]: { content: JSON.stringify(state) },
      [ARCH.resumen]: { content: generarResumen() || '# Resumen\n' },
      [ARCH.notas]: { content: '# Notas de la IA\n\nClaude Code puede escribir aquí sus recomendaciones; la app las muestra en «Hoy» y en «IA».\n' },
      [ARCH.inbox]: { content: '{}' },
    },
  });
  setGistCfg({ token, id: g.id });
  await sincronizar();
  return g;
}

export async function vaciarInbox() {
  const { id } = gistCfg();
  await api('PATCH', '/gists/' + id, { files: { [ARCH.inbox]: { content: '{}' } } });
  syncInfo.inbox = null;
}

export async function probarToken(token) {
  const r = await fetch('https://api.github.com/user', { headers: { Authorization: 'Bearer ' + token } });
  if (!r.ok) throw new Error('Token rechazado (' + r.status + ')');
  const scopes = r.headers.get('x-oauth-scopes');
  const u = await r.json();
  return { login: u.login, scopes };
}

// Sincroniza al volver a la pestaña y antes de cerrar (best effort).
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') programarSync(500); });
window.addEventListener('online', () => programarSync(500));

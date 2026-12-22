// Sesión guiada: fases cronometradas según el tipo de bloque, capturas rápidas y cierre que alimenta el tracker.
import { db, ls, esc, hoy, mmss, round, clamp, sum, $ } from './core.js';
import { tema, asignatura, nombreTema, nombreTemaLargo, temasOrdenados, temasIntercalables, estadoTema, candidatosRepaso, semana, tipoExamenTema, tarjetasPendientes, calificarTarjeta, erroresPorRevisarSemana, revisarError, MODOS_REPASO, TIPO_FALLO, CAT_DUDA, DESCANSOS, FASES_DES, color } from './dominio.js';
import { registrar, registrarForm, toast, avisar, mantenerPantalla, pedirPermisoNotif, opciones, ayuda, leerForm, copiarConAviso, respuestaIA, chipIA, q } from './ui.js';
import { promptPorId } from './prompts.js';

const K = 'se.sesion';
let S = ls.get(K, null);
const guardar = () => ls.set(K, S);
export const sesionActiva = () => S;

export const TIPOS_SESION = {
  nuevo: { n: 'Estudio nuevo (LAM)', d: 'Priming → lectura + autoexplicación + mapa → reconstrucción.' },
  repaso: { n: 'Repaso', d: 'Recuerdo en frío adaptado al examen → tarjetas → corrección activa.' },
  problemas: { n: 'Problemas (STEM)', d: 'Fracaso productivo: intento con tiempo límite, etiqueta el fallo.' },
  dudas: { n: 'Resolver dudas', d: 'Brújula de la confusión: 20-30 min al final de la sesión.' },
  lluvia: { n: 'Lluvia fina', d: '10-20 min de tarjetas para datos y literales.' },
  errores: { n: 'Documento de errores', d: 'Revisión semanal: doble frecuencia para lo que fallas.' },
  simulacro: { n: 'Simulacro', d: 'Examen de práctica completo: mismo formato y duración que el real, sin apuntes. Opcional.' },
};

function fasesPara(tipo, opts) {
  const c = db.config; const b = opts.bloque || c.bloqueMin;
  const desc = { k: 'descanso', n: 'Descanso', min: opts.descanso || c.descansoMin };
  const cierre = { k: 'cierre', n: 'Cierre', min: 0 };
  switch (tipo) {
    case 'nuevo': return [{ k: 'priming', n: 'Priming', min: c.primingMin }, { k: 'estudio', n: 'Lectura + autoexplicación + mapa', min: Math.max(10, b - c.primingMin - c.reconstruccionMin) }, { k: 'reconstruccion', n: 'Reconstrucción con el mapa', min: c.reconstruccionMin }, cierre, desc];
    case 'repaso': {
      const tieneTarj = tarjetasDeRepaso(opts.temaId, opts.modo).length > 0;
      const frio = Math.round(b * 0.45);
      return [{ k: 'frio', n: 'Recuerdo en frío', min: frio }, ...(tieneTarj ? [{ k: 'tarjetas', n: 'Tarjetas del tema', min: 5 }] : []), { k: 'correccion', n: 'Corrección activa', min: b - frio - (tieneTarj ? 5 : 0) }, cierre, desc];
    }
    case 'problemas': return [{ k: 'intento', n: 'Problemas', min: b }, cierre, desc];
    case 'dudas': return [{ k: 'resolucion', n: 'Resolver dudas', min: c.dudasMin }, cierre];
    case 'lluvia': return [{ k: 'lluvia', n: 'Lluvia fina', min: c.lluviaMin }, cierre];
    case 'errores': return [{ k: 'errores', n: 'Documento de errores', min: 30 }, cierre];
    case 'simulacro': return [{ k: 'simulacro', n: 'Simulacro', min: opts.minSimulacro || 120 }, cierre, desc];
  }
  return [cierre];
}

// En modo «preguntas cortas» las preguntas ya se usan en el recuerdo en frío: no se repiten como tarjetas.
const tarjetasDeRepaso = (temaId, modo) => db.where('tarjetas', (k) => k.temaId === temaId && !(modo === 'cortas' && k.clase === 'pregunta'));
const ahora = () => Date.now();
const fase = () => S?.fases[S.i];
const transcurrido = () => (S ? (S.pausa ? S.pausa : ahora()) - S.t0 - (S.pausado || 0) : 0);
const restante = () => fase().min * 60000 - transcurrido();
const minPorCara = () => (S.objetivo?.paginas ? fase().min / S.objetivo.paginas : 60 / db.config.ritmo);
// Sesiones guardadas antes de existir el recorrido no traen el campo.
const R = () => (S.recorrido ||= { caras: 0, ms: 0, n: 0, avisado: false });

export function iniciar(tipo, opts = {}) {
  const c = db.config;
  const t = tema(opts.temaId);
  const modo = opts.modo || (t ? tipoExamenTema(t) : null);
  S = {
    tipo, temaId: opts.temaId || null, modo, objetivo: opts.objetivo || null,
    fases: fasesPara(tipo, { ...opts, modo }), i: 0, t0: ahora(), pausa: null, pausado: 0, inicio: ahora(), avisado: false,
    paginas: 0, ultimaPagina: ahora(), check: {}, capt: { dudas: 0, datos: 0, errores: 0, problemas: 0 },
    items: [], aciertos: null, total: null, debiles: '', durFases: {}, problemas: [], intento: null, atasco: null,
    tarjIdx: 0, tarjVer: false, errIdx: 0, errVer: false,
    recorrido: { caras: 0, ms: 0, n: 0, avisado: false }, inter: null,
  };
  if (tipo === 'repaso' && t) S.items = itemsRepaso(t, modo);
  guardar(); pedirPermisoNotif(); mantenerPantalla(true);
  location.hash = '#/sesion';
  tick(true);
}

function itemsRepaso(t, modo) {
  if (['desarrollo', 'oral', 'redaccion'].includes(modo)) return (t.secciones || '').split('\n').map((x) => x.trim()).filter(Boolean).map((txt) => ({ txt, r: null }));
  if (modo === 'cortas') return db.where('tarjetas', (k) => k.temaId === t.id && k.clase === 'pregunta').map((k) => ({ txt: k.frente, resp: k.reverso, r: null, ver: false }));
  return [];
}

function pctRepaso() {
  if (S.items.length && S.items.some((x) => x.r)) {
    const hechos = S.items.filter((x) => x.r);
    return Math.round((100 * sum(hechos.map((x) => (x.r === 'si' ? 1 : x.r === 'parcial' ? 0.5 : 0)))) / hechos.length);
  }
  if (S.total) return Math.round((100 * (S.aciertos || 0)) / S.total);
  return null;
}

function siguienteFase() {
  S.durFases[fase().k] = (S.durFases[fase().k] || 0) + transcurrido();
  if (S.i < S.fases.length - 1) { S.i++; S.t0 = ahora(); S.pausa = null; S.pausado = 0; S.avisado = false; }
  guardar();
}

export function terminar(sinGuardar = false) {
  S = null; ls.del(K); mantenerPantalla(false);
  if (!sinGuardar) location.hash = '#/hoy';
}

function minutosActivos() {
  return Math.round(sum(Object.entries(S.durFases).filter(([k]) => k !== 'descanso' && k !== 'cierre').map(([, v]) => v)) / 60000);
}

// ---------- tick ----------
let intervalo = null;
export function tick(forzarRender = false) {
  clearInterval(intervalo);
  if (!S) { pintarMini(); return; }
  if (forzarRender && location.hash.startsWith('#/sesion')) document.dispatchEvent(new CustomEvent('rerender'));
  intervalo = setInterval(actualizar, 1000);
  actualizar();
}

function actualizar() {
  if (!S) return clearInterval(intervalo);
  const f = fase();
  const r = restante();
  if (f.min > 0 && r <= 0 && !S.avisado && !S.pausa) {
    S.avisado = true; guardar();
    avisar(`Fin de: ${f.n}`, f.k === 'descanso' ? 'A por el siguiente bloque.' : 'Pasa a la siguiente fase.');
    toast(`Tiempo de «${f.n}» cumplido. Pasa a la siguiente fase cuando termines la idea.`, { tipo: 'aviso', ms: 8000 });
  }
  if (S.atasco && ahora() - S.atasco > db.config.atascoMin * 60000) {
    S.atasco = null; guardar(); avisar('Más de ' + db.config.atascoMin + ' min atascado', 'Anota la duda y sigue.');
    toast('Llevas ' + db.config.atascoMin + ' min en lo mismo: verbaliza la duda, anótala y sigue avanzando.', { tipo: 'aviso', ms: 10000, accion: { txt: 'Anotar duda', fn: () => window.capturar?.('duda') } });
  }
  if (S.intento && !S.intento.avisado && ahora() - S.intento.t > (S.intento.lim || db.config.intentoMin) * 60000) {
    S.intento.avisado = true; guardar(); avisar('Tiempo límite del problema', 'Etiqueta el fallo antes de mirar la solución.');
  }
  const txt = f.min > 0 ? mmss(r) : '—';
  for (const el of document.querySelectorAll('[data-tick="restante"]')) { el.textContent = txt; el.classList.toggle('extra', r < 0 && f.min > 0); }
  const pr = f.min > 0 ? clamp(transcurrido() / (f.min * 60000), 0, 1) : 1;
  for (const el of document.querySelectorAll('[data-tick="barra"]')) el.style.width = pr * 100 + '%';
  if (f.k === 'estudio') { pintarRitmo(); pintarRecorrido(); }
  if (S.intento) { const el = $('[data-tick="intento"]'); if (el) el.textContent = mmss((S.intento.lim || db.config.intentoMin) * 60000 - (ahora() - S.intento.t)); }
  if (S.atasco) { const el = $('[data-tick="atasco"]'); if (el) el.textContent = mmss(db.config.atascoMin * 60000 - (ahora() - S.atasco)); }
  pintarMini();
}

function pintarRitmo() {
  const el = $('#ritmo'); if (!el) return;
  const obj = S.objetivo?.paginas || 0; const mpc = minPorCara();
  const esperadas = obj ? Math.min(obj, (transcurrido() / 60000) / mpc) : null;
  const enCara = (ahora() - S.ultimaPagina) / 60000;
  const tarde = enCara > mpc;
  el.innerHTML = `<div class="ritmo-fila"><span>Objetivo: <b>${round(mpc, 1)} min/cara</b></span><span class="${tarde ? 'mal' : ''}">En esta cara: <b>${mmss(enCara * 60000)}</b></span>${esperadas != null ? `<span>Deberías ir por: <b>${round(esperadas, 1)}</b></span>` : ''}</div>${tarde ? '<p class="mal chico">Vas lento en esta cara: filtra lo secundario, elige tu batalla y avanza.</p>' : ''}`;
}

// Mini pausa de recorrido cada X caras desde la última. Si no marcas caras, se estiman con el ritmo y el tiempo.
function tocaRecorrido() {
  const n = db.config.recorridoCaras;
  if (!n || S.tipo !== 'nuevo' || fase().k !== 'estudio') return null;
  const r = R();
  const contadas = S.paginas - r.caras;
  const llevas = contadas > 0 ? contadas : Math.floor((transcurrido() - r.ms) / 60000 / minPorCara());
  return llevas >= n ? { llevas, estimado: contadas <= 0 } : null;
}

function pintarRecorrido() {
  const el = $('#recorrido'); if (!el) return;
  const x = tocaRecorrido(); const k = x ? `${x.llevas}-${x.estimado}` : '';
  if (el.dataset.k === k) return; // solo se repinta si cambia, para no perder clics
  el.dataset.k = k; el.hidden = !x;
  el.innerHTML = x ? `<p><b>Llevas ${x.estimado ? '~' : ''}${x.llevas} caras desde el último recorrido</b>${x.estimado ? ' (estimado por tiempo; marca «+1 cara» para afinarlo)' : ''}. Mini pausa: mira solo tu mapa y explica en voz alta lo que llevas, sin mirar el libro. ${ayuda('mapa')}</p>
    <div class="fila"><button class="btn prim" data-act="recorridoHecho">Hecho</button><button class="btn texto" data-act="recorridoLuego">Ahora no</button></div>` : '';
  if (x && !R().avisado) { R().avisado = true; guardar(); avisar('Mini pausa de recorrido', `Llevas ${x.llevas} caras: recorre tu mapa sin mirar.`); }
}

function pintarMini() {
  const m = $('#mini-sesion'); if (!m) return;
  if (!S || location.hash.startsWith('#/sesion')) { m.hidden = true; return; }
  const f = fase();
  m.hidden = false;
  m.innerHTML = `<a href="#/sesion">⏱ ${esc(TIPOS_SESION[S.tipo].n)} · ${esc(f.n)} · <b>${f.min > 0 ? mmss(restante()) : '—'}</b>${S.pausa ? ' (pausa)' : ''}</a>`;
}

// ---------- vistas ----------
export function vistaSesion() {
  return S ? vistaActiva() : vistaInicio();
}

function vistaInicio() {
  const c = db.config; const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const tipo = qs.get('tipo') || 'nuevo';
  const sem = semana();
  const sugeridoNuevo = (sem?.nuevos || []).find((id) => !tema(id)?.primeraFecha) || temasOrdenados().find((t) => !t.primeraFecha)?.id;
  const sugeridoRep = (sem?.repasos || [])[0] || candidatosRepaso()[0]?.t.id;
  const temaSel = qs.get('tema') || (tipo === 'repaso' ? sugeridoRep : sugeridoNuevo) || '';
  const t = tema(temaSel);
  const necesitaTema = ['nuevo', 'repaso', 'problemas'].includes(tipo);
  const temasOpts = temasOrdenados().map((x) => { const e = estadoTema(x); return `<option value="${x.id}"${x.id === temaSel ? ' selected' : ''}>${esc(nombreTemaLargo(x))} — ${e.estado}${e.ultimoPct != null ? ' · ' + e.ultimoPct + '%' : ''}</option>`; }).join('');
  const e = t ? estadoTema(t) : null;
  const pagsDef = Math.round((c.ritmo * c.bloqueMin) / 60);
  const modoDef = t ? tipoExamenTema(t) : 'desarrollo';
  const modoOpts = Object.fromEntries(Object.entries(MODOS_REPASO).map(([k, [, n]]) => [k, n]));
  return `
  <h1>Nueva sesión ${ayuda('sesion', 'Estructura de una sesión')}</h1>
  <div class="tipos">${Object.entries(TIPOS_SESION).map(([k, v]) => `<a class="tipo ${k === tipo ? 'activo' : ''}" href="#/sesion?tipo=${k}${temaSel ? '&tema=' + temaSel : ''}"><b>${esc(v.n)}</b><small>${esc(v.d)}</small></a>`).join('')}</div>
  <form data-form="iniciarSesion" class="tarjeta">
    <input type="hidden" name="tipo" value="${tipo}">
    ${necesitaTema ? `<label>Tema<select name="temaId" required data-cambio-tema>${temasOpts ? '<option value="">— elige —</option>' + temasOpts : ''}</select></label>
      ${!temasOpts ? '<p class="aviso">Aún no tienes temas. <a href="#/temario">Crea tu temario</a>.</p>' : ''}` : ''}
    ${tipo === 'nuevo' ? `
      <div class="fila">
        <label>Caras objetivo de este bloque<input type="number" name="paginas" min="1" value="${pagsDef}"><small>Ritmo ${c.ritmo} caras/h → ${pagsDef} en ${c.bloqueMin} min${t?.paginas ? ` · quedan ${Math.max(0, t.paginas - (e?.paginasHechas || 0))} de ${t.paginas}` : ''}</small></label>
        <label>Desde página<input type="text" name="desde" placeholder="opcional" value="${t?.paginaActual || ''}"></label>
      </div>` : ''}
    ${tipo === 'repaso' ? `<label>Modo de recuerdo (adaptado a tu examen)<select name="modo">${opciones(modoOpts, modoDef === 'desarrollo' && t?.fase >= 2 ? 'redaccion' : modoDef)}</select></label>
      ${t ? `<p class="chico">Último: ${e.ultimoPct ?? '—'}% · ${e.nRep} repasos · ${e.dias != null ? 'hace ' + e.dias + ' d' : ''}. ${t.secciones ? '' : (modoDef === 'desarrollo' ? '⚠ Sin estructura guardada: añade los apartados en el tema para puntuar por secciones.' : '')}</p>` : ''}` : ''}
    ${tipo === 'simulacro' ? `<label>Duración (min)<input type="number" name="minSimulacro" value="120" min="10"></label>` : ''}
    ${['nuevo', 'repaso', 'problemas', 'simulacro'].includes(tipo) ? `
    <fieldset class="fila"><legend>Bloque</legend>
      <label class="radio"><input type="radio" name="bloque" value="${c.bloqueMin}" checked> ${c.bloqueMin} + ${c.descansoMin}</label>
      <label class="radio"><input type="radio" name="bloque" value="90"> 90 + 15 (avanzado)</label>
    </fieldset>` : ''}
    ${tipo === 'lluvia' ? `<p>${tarjetasPendientes().length} tarjetas pendientes hoy.</p>` : ''}
    ${tipo === 'dudas' ? `<p>${db.where('dudas', (d) => d.estado !== 'resuelta').length} dudas abiertas.</p>` : ''}
    ${tipo === 'errores' ? `<p>${erroresPorRevisarSemana().length} errores sin revisar esta semana.</p>` : ''}
    <p class="chico">Objetivo concreto por bloque · descanso de recuperación (sin móvil) · el ocio, al final del día.</p>
    <button class="btn prim grande">Empezar</button>
  </form>`;
}

function vistaActiva() {
  const f = fase(); const t = tema(S.temaId);
  const pills = S.fases.map((x, i) => `<span class="pill ${i === S.i ? 'activa' : i < S.i ? 'hecha' : ''}">${esc(x.n)}</span>`).join('');
  return `
  <div class="sesion-cab">
    <div><small>${esc(TIPOS_SESION[S.tipo].n)}${t ? ' · ' + esc(nombreTemaLargo(t)) : ''}</small>
    <div class="pills">${pills}</div></div>
  </div>
  <div class="reloj tarjeta">
    <div class="reloj-fase">${esc(f.n)}</div>
    ${f.min > 0 ? `<div class="reloj-t" data-tick="restante">${mmss(restante())}</div><div class="barra"><div data-tick="barra"></div></div>` : ''}
    <div class="fila centro">
      ${f.min > 0 ? `<button class="btn" data-act="pausa">${S.pausa ? '▶ Reanudar' : '⏸ Pausa'}</button>` : ''}
      ${f.k !== 'cierre' ? `<button class="btn prim" data-act="faseSig">${S.i < S.fases.length - 1 ? 'Siguiente: ' + esc(S.fases[S.i + 1].n) + ' →' : 'Terminar'}</button>` : ''}
      ${f.k !== 'cierre' && f.k !== 'descanso' && S.fases.some((x) => x.k === 'cierre') ? `<button class="btn" data-act="irCierre">Ir al cierre</button>` : ''}
      <button class="btn texto" data-act="abandonar">Abandonar</button>
    </div>
  </div>
  ${panel(f.k, t)}`;
}

const capturas = (t) => `
  <div class="capturas">
    <button class="btn" data-act="capturar" data-k="duda">+ Duda</button>
    <button class="btn" data-act="capturar" data-k="dato">+ Dato</button>
    <button class="btn" data-act="capturar" data-k="hueco">+ Hueco</button>
    ${tipoExamenTema(t) === 'stem' ? '<button class="btn" data-act="capturar" data-k="problema">+ Problema</button>' : ''}
    <button class="btn" data-act="capturar" data-k="error">+ Error</button>
    <button class="btn ${S.atasco ? 'aviso' : ''}" data-act="atasco">${S.atasco ? 'Atasco: <span data-tick="atasco"></span>' : '⚑ Me atasqué'}</button>
  </div>
  <p class="chico">Capturado en esta sesión: ${S.capt.dudas} dudas · ${S.capt.datos} datos · ${S.capt.errores} errores${S.capt.problemas ? ' · ' + S.capt.problemas + ' problemas' : ''}</p>`;

const check = (k, txt) => `<label class="check"><input type="checkbox" data-act="check" data-k="${k}" ${S.check[k] ? 'checked' : ''}> ${txt}</label>`;

function panel(k, t) {
  const ex = tipoExamenTema(t);
  switch (k) {
    case 'priming': return `<div class="tarjeta">
      <h3>Priming (≈${db.config.primingMin} min) ${ayuda('priming')}</h3>
      ${check('p1', 'Ojeé la estructura: secciones y apartados')}
      ${check('p2', 'Miré palabras en negrita / clave')}
      ${check('p3', 'Anticipé la narrativa: de qué va y cómo se desarrolla')}
      ${check('p4', 'Lo conecté con temas que ya estudié')}
      ${check('p5', 'Me surgieron preguntas o curiosidad (anótalas como dudas)')}
      ${ex === 'desarrollo' ? '<p class="nota">Desarrollo: la estructura es el objeto central de esta primera sesión. Intenta memorizar y razonar el índice.</p>' : ''}
      <p>¿Texto denso o de un campo nuevo? <a href="#/ia/priming/${S.temaId || ''}">Priming asistido por IA</a> (3 frases + 1 por apartado).</p>
      ${capturas(t)}</div>`;
    case 'estudio': return `<div class="tarjeta">
      <div class="contador">
        <button class="btn grande" data-act="pag" data-d="-1" aria-label="Restar cara">−</button>
        <div><div class="num">${S.paginas}</div><small>caras${S.objetivo?.paginas ? ' de ' + S.objetivo.paginas : ''}</small></div>
        <button class="btn prim grande" data-act="pag" data-d="1" aria-label="Sumar cara">+1 cara</button>
      </div>
      <div id="ritmo"></div>
      <div id="recorrido" class="nota" hidden></div>
      </div>
      <div class="tarjeta">
      <h3>Lectura + autoexplicación + mapa ${ayuda('autoexplicacion')}</h3>
      <ol class="pasos">
        <li>Lee 1-3 párrafos (según densidad).</li>
        <li><b>Tapa</b> y explícalo en voz alta con <b>tus</b> palabras. No parafrasees el texto.</li>
        <li>Comprueba rápido si encaja.</li>
        <li>Busca conexiones, un ejemplo familiar y jerarquiza: ¿esto es principal o secundario?</li>
        <li>Al mapa: solo la palabra evocadora + flechas que representen relaciones.</li>
      </ol>
      <p class="nota">Lo suficiente, no todo: 60 % de comprensión vale. Datos → captúralos, no los memorices. Duda que te frena → anótala y sigue (máx. ${db.config.atascoMin} min).</p>
      ${ex === 'desarrollo' ? '<p class="nota">Desarrollo: cada varias páginas haz una mini pausa y recuerda por apartados apoyándote en el mapa.</p>' : ''}
      ${ex === 'stem' ? `<p class="nota">STEM: haz las demostraciones en papel en paralelo. ¿Atascado? <a href="#/ia/tutor/${S.temaId || ''}">Tutor IA</a>. Reserva tiempo <b>hoy</b> para aplicar con problemas.</p>` : ''}
      ${capturas(t)}</div>`;
    case 'reconstruccion': return `<div class="tarjeta">
      <h3>Reconstrucción con el mapa ${ayuda('mapa')}</h3>
      <p>Mira solo tu mapa. Recorre cada palabra y explica en voz alta, <b>sin mirar el libro</b>, qué querías decir. Cuesta: así se interioriza.</p>
      ${check('r1', 'Reconstruí la explicación desde el mapa')}
      ${check('r2', 'Marqué lo que no pude reconstruir (será lo primero en el repaso)')}
      <button class="btn prim grande" data-act="faseSig">Ya terminé, pasar al cierre →</button>
      ${capturas(t)}</div>`;
    case 'frio': return panelFrio(t);
    case 'tarjetas': {
      const ks = tarjetasDeRepaso(S.temaId, S.modo);
      return `<div class="tarjeta"><h3>Tarjetas del tema</h3>${revisor(ks, 'S')}</div>`;
    }
    case 'correccion': {
      const deb = S.items.filter((x) => x.r && x.r !== 'si');
      return `<div class="tarjeta">
      <h3>Corrección activa ${ayuda('repasos')}</h3>
      <p>Estudia <b>de forma activa (LAM) solo las áreas débiles</b>, no el tema entero. Los errores guían el repaso.</p>
      ${deb.length ? `<ul class="lista">${deb.map((x) => `<li><span class="chip ${x.r === 'parcial' ? 'naranja' : 'rojo'}">${x.r === 'parcial' ? 'parcial' : 'no'}</span> ${esc(x.txt)}</li>`).join('')}</ul>` : ''}
      <label>Áreas débiles / lagunas / errores detectados<textarea name="debiles" rows="4" data-campo="debiles" placeholder="Una por línea">${esc(S.debiles)}</textarea></label>
      <button class="btn" data-act="debilesAErrores">Pasar al documento de errores</button>
      ${check('c1', 'Estudié de forma activa las áreas débiles')}
      ${capturas(t)}</div>`;
    }
    case 'intento': return panelProblemas();
    case 'resolucion': {
      const ds = db.where('dudas', (d) => d.estado !== 'resuelta').sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
      return `<div class="tarjeta">
      <h3>Brújula de la confusión ${ayuda('brujula')}</h3>
      <p>Una por una. Con la IA: explicación en 3 niveles y <b>tiempo límite</b> (no bucles de pregunta-respuesta).</p>
      <div class="fila"><a class="btn" href="#/ia/dudas3/">Prompt: 3 niveles (todas)</a><button class="btn" data-act="timerIA">⏱ IA ${db.config.iaMin} min</button></div>
      ${ds.map((d) => `<div class="duda"><div><span class="chip">${esc(CAT_DUDA[d.categoria] || d.categoria)}</span> ${d.limitante ? '<span class="chip rojo">bloquea</span>' : ''}${chipIA(d)} <small>${esc(nombreTemaLargo(tema(d.temaId)))}</small></div><p>${esc(d.texto)}</p>
        ${respuestaIA(d)}
        <textarea rows="2" placeholder="Tu respuesta, con tus palabras" data-resp="${d.id}">${esc(d.respuesta || '')}</textarea>
        <button class="btn chico prim" data-act="resolverDuda" data-id="${d.id}">Resuelta</button></div>`).join('') || '<p class="vacio">No hay dudas abiertas. 🎉</p>'}
      </div>`;
    }
    case 'lluvia': return `<div class="tarjeta"><h3>Lluvia fina ${ayuda('literales')}</h3><p class="chico">Recuerda la respuesta completa, sin pistas, antes de girar. Si una se resiste, codifícala con sentido.</p>${revisor(tarjetasPendientes(), 'S')}</div>`;
    case 'errores': return panelErrores();
    case 'simulacro': return `<div class="tarjeta"><h3>Simulacro</h3><p>Condiciones reales: solo lo que tendrás en el examen. Al terminar, anota la nota y captura los errores.</p>${capturas(t)}</div>`;
    case 'cierre': return panelCierre(t);
    case 'descanso': {
      const dudasHoy = db.where('dudas', (d) => d.estado !== 'resuelta' && d.fecha === hoy()).length;
      return `<div class="tarjeta">
      <h3>Descanso de recuperación ${ayuda('sesion')}</h3>
      <p>Deja de estimular al cerebro. <b>Nada de móvil, videos ni juegos.</b> Elige uno:</p>
      <ul class="lista">${DESCANSOS.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <div class="fila">
        ${S.temaId ? `<button class="btn prim" data-act="otroBloque">Otro bloque del mismo tema</button>` : ''}
        <button class="btn" data-act="finDia">Terminar por ahora</button>
      </div>
      ${dudasHoy ? `<p class="aviso">Tienes ${dudasHoy} duda(s) de hoy. Al terminar la sesión de estudio dedica ${db.config.dudasMin} min a resolverlas: <button class="btn chico" data-act="iniciarTipo" data-tipo="dudas">Resolver dudas</button></p>` : ''}
      </div>`;
    }
  }
  return '';
}

function panelFrio(t) {
  const m = S.modo;
  const instr = {
    desarrollo: 'Recuerda el tema completo <b>en voz alta</b>, sin mirar ni releer antes, garabateando un mapa minimalista. Marca cada apartado.',
    oral: 'Recuerda el tema en voz alta, sin mirar. Marca cada apartado.',
    redaccion: 'Redacta el tema a mano, en frío. Luego compara con la estructura y marca cada apartado.',
    cortas: 'Responde cada pregunta en frío (en voz alta o por escrito) antes de ver la respuesta.',
    test: 'Haz un bloque de preguntas del banco / plataforma / NotebookLM. Necesitas suficientes preguntas distintas.',
    stem: 'Resuelve problemas representativos en frío, solo con lo que tendrías en el examen.',
  }[m] || '';
  let cuerpo = '';
  if (S.items.length) {
    cuerpo = `<ol class="items">${S.items.map((x, i) => `<li class="${x.r ? 'r-' + x.r : ''}"><div>${esc(x.txt)}${x.resp != null ? (x.ver ? `<div class="resp">${esc(x.resp)}</div>` : ` <button class="btn chico" data-act="verItem" data-i="${i}">Ver respuesta</button>`) : ''}</div>
      <div class="tri"><button class="btn chico ${x.r === 'si' ? 'sel' : ''}" data-act="marcaItem" data-i="${i}" data-r="si" title="Lo recordé">✓</button><button class="btn chico ${x.r === 'parcial' ? 'sel' : ''}" data-act="marcaItem" data-i="${i}" data-r="parcial" title="Parcial">~</button><button class="btn chico ${x.r === 'no' ? 'sel' : ''}" data-act="marcaItem" data-i="${i}" data-r="no" title="No lo recordé">✗</button></div></li>`).join('')}</ol>`;
  } else {
    const lbl = m === 'stem' ? ['Problemas resueltos', 'Problemas intentados'] : ['Aciertos', 'Total preguntas'];
    cuerpo = `<div class="fila"><label>${lbl[0]}<input type="number" min="0" data-campo="aciertos" value="${S.aciertos ?? ''}"></label><label>${lbl[1]}<input type="number" min="0" data-campo="total" value="${S.total ?? ''}"></label></div>
      ${['desarrollo', 'oral', 'redaccion'].includes(m) ? '<p class="chico">Consejo: guarda la estructura del tema (apartados) para puntuar por secciones. <a href="#/tema/' + S.temaId + '">Editar tema</a></p>' : ''}
      ${m === 'cortas' ? `<p class="chico">No hay preguntas guardadas para este tema. <a href="#/ia/preguntas/${S.temaId}">Genera una lista con IA</a> e impórtala.</p>` : ''}
      ${m === 'test' ? `<p class="chico">¿Pocas preguntas? <a href="#/ia/nlm-test/${S.temaId}">Cuestionario con distractores en NotebookLM</a>.</p>` : ''}`;
  }
  const p = pctRepaso();
  return `<div class="tarjeta"><h3>Recuerdo activo en frío ${ayuda('repasos')}</h3><p>${instr}</p>${cuerpo}
    <p>Resultado provisional: <b class="chip ${color(p)}">${p != null ? p + '%' : '—'}</b></p>${capturas(t)}
    ${m === 'stem' ? bloqueIntercalado() + zonaIntento(false) : ''}</div>`;
}

function panelProblemas() {
  return `<div class="tarjeta">
    <h3>Fracaso productivo ${ayuda('stem')}</h3>
    <ul class="lista"><li>Usa los ejemplos del profesor para entender «de qué va el juego».</li><li><b>Regla de oro:</b> intenta antes de mirar la solución. Puedes usar teoría y formulario permitido.</li><li>Si no sale: etiqueta el fallo y explica tu primer paso; luego pide guía a la IA.</li></ul>
    ${bloqueIntercalado()}
    ${zonaIntento(true)}
    <p><a href="#/ia/variaciones/${S.temaId || ''}">Generar variaciones de problemas</a></p>
  </div>`;
}

const AYUDA_INTER = 'Un problema que obliga a combinar conceptos de varios temas ya estudiados, en vez de practicar cada tema aislado. La app sortea el tema de esta sesión + 2 temas estudiados de la misma asignatura (marca o desmarca los que quieras) y te prepara el prompt para que la IA genere el problema con la solución aparte. El intento se guarda en todos los temas combinados y el error, en el tema donde fallaste. Video: «cuando llevemos varios temas, intentaremos intercalar» problemas de distintos temas; no da frecuencia ni número de temas: los 3 temas del sorteo son una estimación mía.';

function bloqueIntercalado() {
  if (S.intento) return '';
  const cands = temasIntercalables(S.temaId);
  const cab = `<h4>Problema intercalado ${q(AYUDA_INTER)}</h4>`;
  if (!cands.some((x) => x.id !== S.temaId)) return `<div class="intercalado">${cab}<p class="chico">Cuando tengas otro tema estudiado de esta asignatura podrás combinarlos aquí.</p></div>`;
  if (!S.inter) return `<div class="intercalado">${cab}
    ${!S.problemas.length ? `<p class="nota">Llevas ${cands.length} temas estudiados de esta asignatura: puedes empezar con un problema que combine varios.</p>` : ''}
    <button class="btn" data-act="sortearInter">🎲 Sortear temas</button></div>`;
  return `<div class="intercalado">${cab}
    <p class="chico">Temas a combinar (al menos 2):</p>
    ${cands.map((x) => `<label class="check"><input type="checkbox" data-act="interTema" data-id="${x.id}" ${S.inter.temas.includes(x.id) ? 'checked' : ''}> ${esc(nombreTema(x))}${x.id === S.temaId ? ' <small>(esta sesión)</small>' : ''}</label>`).join('')}
    <div class="fila"><button class="btn" data-act="sortearInter">🎲 Sortear otra vez</button><button class="btn" data-act="copiarIntercalado">Copiar prompt para la IA</button><button class="btn prim" data-act="empezarIntento" data-inter="1">Empezar intento intercalado</button></div>
    <p class="chico">Pega el prompt en la IA, lee solo el enunciado e inténtalo con tiempo límite antes de mirar la solución.</p></div>`;
}

// Intento en curso + lista de la sesión. `normal` muestra también el arranque de un intento de un solo tema.
function zonaIntento(normal) {
  const lim = S.intento?.lim || db.config.intentoMin;
  const ts = S.intento?.temas;
  const lista = S.problemas.length ? `<h4>En esta sesión</h4><ul class="lista">${S.problemas.map((p) => `<li><span class="chip ${p.resultado === 'resuelto' ? 'verde' : p.resultado === 'parcial' ? 'naranja' : 'rojo'}">${p.resultado}</span> ${esc(p.ref || 'problema')}${p.temas ? ' <small>(intercalado)</small>' : ''} · ${p.minutos} min${p.tipoFallo ? ' · ' + TIPO_FALLO[p.tipoFallo] : ''}</li>`).join('')}</ul>` : '';
  if (!S.intento) return (normal ? `<div class="fila"><input id="ref-prob" placeholder="Referencia del problema (opcional)"><label>Límite (min)<input id="lim-prob" type="number" value="${lim}" min="1" style="width:5em"></label><button class="btn prim" data-act="empezarIntento">Empezar intento</button></div>` : '') + lista;
  return `<div class="intento"><div>Intento en curso: <b data-tick="intento"></b></div>
      ${ts ? `<p class="chico">Intercalado: ${ts.map((id) => esc(nombreTema(tema(id)))).join(' + ')}</p>` : ''}
      <form data-form="registrarProblema" class="pila">
        <label>Problema (referencia)<input name="ref" value="${esc(S.intento.ref || '')}" placeholder="Hoja 3 · ej. 5"></label>
        <fieldset class="fila"><legend>Resultado</legend>${['resuelto', 'parcial', 'no'].map((r) => `<label class="radio"><input type="radio" name="resultado" value="${r}" ${r === 'resuelto' ? 'checked' : ''}> ${r === 'no' ? 'no salió' : r}</label>`).join('')}</fieldset>
        <label>Tipo de fallo (si no salió del todo)<select name="tipoFallo">${opciones({ comprension: TIPO_FALLO.comprension, formula: TIPO_FALLO.formula, planteamiento: TIPO_FALLO.planteamiento, calculo: TIPO_FALLO.calculo }, '', '—')}</select></label>
        ${ts ? `<label><span>Tema donde estuvo el fallo ${q('El error se apunta en el documento de errores de este tema, para que guíe sus repasos. Si fallaste al combinarlos, elige el tema que más pesó en ese paso.')}</span><select name="temaFallo">${opciones(Object.fromEntries(ts.map((id) => [id, nombreTema(tema(id))])), ts[0])}</select></label>` : ''}
        <label>Mi primer paso y por qué<input name="primerPaso"></label>
        <label>Qué aprendí / estrategia reutilizable<input name="notas"></label>
        <label class="check"><input type="checkbox" name="variacion"> Es una variación generada</label>
        <div class="fila"><button class="btn prim">Guardar intento</button><a class="btn" href="#/ia/problema/${S.temaId || ''}">Pedir guía a la IA</a></div>
      </form></div>${lista}`;
}

function panelErrores() {
  const xs = erroresPorRevisarSemana();
  const x = xs[0];
  return `<div class="tarjeta"><h3>Documento de errores ${ayuda('subir-nota')}</h3>
    <p class="chico">Vuelve a enfrentarte a cada error en frío. Dos aciertos seguidos → superado.</p>
    ${x ? `<div class="flash"><small>${esc(nombreTemaLargo(tema(x.temaId)))} · ${esc(TIPO_FALLO[x.tipo] || '')} · ${x.veces || 1}×</small><p class="frente">${esc(x.texto)}</p>
      ${S.errVer ? `<p class="resp">${esc(x.correccion || '(sin corrección anotada)')}</p><div class="fila centro"><button class="btn peligro" data-act="revErr" data-id="${x.id}" data-ok="0">✗ Fallé otra vez</button><button class="btn ok" data-act="revErr" data-id="${x.id}" data-ok="1">✓ Ya lo domino</button></div>`
      : `<button class="btn prim" data-act="verErr">Ver corrección</button>`}
      <p class="chico">Quedan ${xs.length}</p></div>` : '<p class="vacio">No quedan errores por revisar esta semana.</p>'}
  </div>`;
}

function panelCierre(t) {
  const c = db.config; const e = t ? estadoTema(t) : null;
  if (S.tipo === 'nuevo') {
    const quedan = t?.paginas ? t.paginas - e.paginasHechas - S.paginas : null;
    return `<form data-form="cerrarSesion" class="tarjeta">
      <h3>Cierre del bloque</h3>
      <div class="fila"><label>Caras estudiadas<input type="number" name="paginas" min="0" value="${S.paginas}"></label><label>Hasta página<input name="hasta" placeholder="opcional"></label></div>
      <label>Comprensión estimada: <b data-salida="comp">60</b>%<input type="range" name="pct" min="0" max="100" step="5" value="60" data-espejo="comp"><small>En la primera pasada un 60 % es válido: la profundidad llega con los repasos.</small></label>
      <fieldset><legend>Checklist LAM</legend>
      ${['Priming', 'Autoexplicación en voz alta sin mirar', 'Mapa de palabras evocadoras', 'Reconstrucción al final'].map((x, i) => `<label class="check"><input type="checkbox" name="lam[]" value="${i}" ${[S.check.p1, true, true, S.check.r1][i] ? 'checked' : ''}> ${x}</label>`).join('')}</fieldset>
      <label class="check grande"><input type="checkbox" name="terminado" ${quedan != null && quedan <= 0 ? 'checked' : ''}> Terminé la primera pasada del tema (entra al tracker)</label>
      <label>Notas<input name="notas"></label>
      <button class="btn prim grande">Guardar y descansar</button>
    </form>`;
  }
  if (S.tipo === 'repaso') {
    const p = pctRepaso();
    return `<form data-form="cerrarSesion" class="tarjeta">
      <h3>Registrar en el tracker</h3>
      <label>Recuerdo: <b data-salida="pct">${p ?? 50}</b>%<input type="range" name="pct" min="0" max="100" step="5" value="${p ?? 50}" data-espejo="pct"><small>Rojo &lt; ${c.umbralNaranja}% · naranja &lt; ${c.umbralVerde}% · verde ≥ ${c.umbralVerde}%. No se espera verde desde el principio: capas de pintura.</small></label>
      ${tipoExamenTema(t) === 'desarrollo' ? `<label>Fase del tema (desarrollo)<select name="fase">${opciones(Object.fromEntries(FASES_DES.map((x, i) => [i, x])), t.fase ?? 0)}</select><small>Estructura → comprensión oral → redacción y forma → datos.</small></label>` : ''}
      <label class="check"><input type="checkbox" name="corregido" ${S.check.c1 ? 'checked' : ''}> Hice la corrección activa de las áreas débiles</label>
      <label>Notas<input name="notas" value="${esc(S.debiles.split('\n').filter(Boolean).slice(0, 3).join('; '))}"></label>
      <button class="btn prim grande">Guardar en el tracker</button>
    </form>`;
  }
  if (S.tipo === 'simulacro') return `<form data-form="cerrarSesion" class="tarjeta"><h3>Resultado del simulacro</h3>
      <label>Nota (%)<input type="number" name="pct" min="0" max="100"></label>
      <label>Asignatura<select name="asignaturaId">${opciones(Object.fromEntries(db.all('asignaturas').map((a) => [a.id, a.nombre])), '')}</select></label>
      <label>Notas / áreas a corregir<textarea name="notas" rows="3"></textarea></label>
      <button class="btn prim grande">Guardar</button></form>`;
  return `<form data-form="cerrarSesion" class="tarjeta"><h3>Cierre</h3><label>Notas<input name="notas"></label><button class="btn prim grande">Guardar sesión</button></form>`;
}

// Revisor de tarjetas compartido (sesión y vista Datos). `clave` distingue el estado del índice.
export const revisorEstado = { V: { idx: 0, ver: false } };
export function revisor(lista, clave = 'V') {
  const st = clave === 'S' ? { idx: S.tarjIdx, ver: S.tarjVer } : revisorEstado.V;
  const k = lista[st.idx % Math.max(1, lista.length)];
  if (!lista.length || st.idx >= lista.length) return `<p class="vacio">${lista.length ? 'Ronda terminada.' : 'No hay tarjetas pendientes.'}</p>${lista.length ? `<button class="btn" data-act="tarjReiniciar" data-c="${clave}">Otra ronda</button>` : ''}`;
  return `<div class="flash">
    <small>${st.idx + 1}/${lista.length} · ${esc(nombreTemaLargo(tema(k.temaId)))} · caja ${k.caja || 1}</small>
    <p class="frente">${esc(k.frente)}</p>
    ${st.ver ? `<p class="resp">${esc(k.reverso)}</p>${k.pista ? `<p class="chico">Codificación: ${esc(k.pista)}</p>` : ''}
      <div class="fila centro"><button class="btn peligro" data-act="tarjNota" data-c="${clave}" data-id="${k.id}" data-ok="0">✗ No</button><button class="btn ok" data-act="tarjNota" data-c="${clave}" data-id="${k.id}" data-ok="1">✓ Sí</button></div>`
    : `<button class="btn prim" data-act="tarjVer" data-c="${clave}">Ver respuesta</button>`}
  </div>`;
}

// ---------- acciones ----------
const rr = () => document.dispatchEvent(new CustomEvent('rerender'));

registrar({
  pausa() { if (S.pausa) { S.pausado += ahora() - S.pausa; S.pausa = null; } else S.pausa = ahora(); guardar(); rr(); },
  faseSig() {
    if (S.i >= S.fases.length - 1) { terminar(); return; }
    siguienteFase(); rr();
  },
  irCierre() { while (fase().k !== 'cierre') siguienteFase(); rr(); },
  async abandonar() {
    const { preguntar } = await import('./ui.js');
    if (await preguntar('¿Abandonar la sesión sin guardarla? Las capturas (dudas, datos…) se conservan.', { si: 'Abandonar', peligro: true })) terminar();
  },
  pag(el) { S.paginas = Math.max(0, S.paginas + +el.dataset.d); S.ultimaPagina = ahora(); S.atasco = null; guardar(); rr(); },
  check(el) { S.check[el.dataset.k] = el.checked; guardar(); },
  atasco() { S.atasco = S.atasco ? null : ahora(); guardar(); rr(); },
  marcaItem(el) { const it = S.items[+el.dataset.i]; it.r = it.r === el.dataset.r ? null : el.dataset.r; syncDebiles(); guardar(); rr(); },
  verItem(el) { S.items[+el.dataset.i].ver = true; guardar(); rr(); },
  debilesAErrores() {
    const lineas = S.debiles.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!lineas.length) return toast('No hay áreas débiles anotadas.');
    const existentes = new Set(db.where('errores', (x) => x.temaId === S.temaId).map((x) => x.texto));
    let n = 0;
    for (const l of lineas) if (!existentes.has(l)) { db.put('errores', { temaId: S.temaId, texto: l, tipo: S.modo === 'stem' ? 'comprension' : 'olvido', veces: 1, estado: 'activo', fecha: hoy(), origen: 'repaso' }); n++; }
    S.capt.errores += n; guardar(); toast(`${n} error(es) añadidos al documento de errores.`, { tipo: 'ok' }); rr();
  },
  empezarIntento(el) {
    const inter = !!el.dataset.inter;
    if (inter && (S.inter?.temas.length || 0) < 2) return toast('Marca al menos 2 temas para combinar.', { tipo: 'error' });
    S.intento = { t: ahora(), ref: $('#ref-prob')?.value || (inter ? 'Intercalado (IA)' : ''), lim: +($('#lim-prob')?.value) || db.config.intentoMin, ...(inter ? { temas: [...S.inter.temas] } : {}) };
    guardar(); rr();
  },
  sortearInter() {
    const otros = temasIntercalables(S.temaId).filter((x) => x.id !== S.temaId).map((x) => x.id);
    for (let i = otros.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [otros[i], otros[j]] = [otros[j], otros[i]]; }
    S.inter = { temas: [...(S.temaId ? [S.temaId] : []), ...otros.slice(0, S.temaId ? 2 : 3)] }; guardar(); rr();
  },
  interTema(el) { const ts = S.inter.temas; S.inter.temas = el.checked ? [...ts, el.dataset.id] : ts.filter((x) => x !== el.dataset.id); guardar(); },
  copiarIntercalado() {
    if (S.inter.temas.length < 2) return toast('Marca al menos 2 temas para combinar.', { tipo: 'error' });
    copiarConAviso(promptPorId('intercalado').gen({ temas: S.inter.temas }), 'Prompt copiado. Lee solo el enunciado e inténtalo antes de mirar la solución.');
  },
  recorridoHecho() { const r = R(); Object.assign(r, { caras: S.paginas, ms: transcurrido(), n: r.n + 1, avisado: false }); guardar(); toast('Recorrido hecho. Sigue leyendo.', { tipo: 'ok' }); rr(); },
  recorridoLuego() { Object.assign(R(), { caras: S.paginas, ms: transcurrido(), avisado: false }); guardar(); rr(); },
  resolverDuda(el) {
    const d = db.get('dudas', el.dataset.id); const txt = (document.querySelector(`[data-resp="${el.dataset.id}"]`)?.value || '').trim();
    if (!txt) return toast('Escribe la respuesta con tus palabras antes de marcarla resuelta.', { tipo: 'error' });
    db.put('dudas', { ...d, respuesta: txt, estado: 'resuelta', resueltaEn: hoy() }); toast('Duda resuelta.', { tipo: 'ok' });
  },
  timerIA() { window.timerIA?.(db.config.iaMin); },
  tarjVer(el) { if (el.dataset.c === 'S') { S.tarjVer = true; guardar(); } else revisorEstado.V.ver = true; rr(); },
  tarjNota(el) {
    const k = db.get('tarjetas', el.dataset.id); calificarTarjeta(k, el.dataset.ok === '1');
    // la lista de pendientes se recalcula: la tarjeta calificada sale de ella, así que el índice solo avanza en listas fijas
    if (el.dataset.c === 'S') { if (fase().k === 'tarjetas') S.tarjIdx++; S.tarjVer = false; guardar(); } else { revisorEstado.V.ver = false; if (revisorEstado.V.fija) revisorEstado.V.idx++; }
    rr();
  },
  tarjReiniciar(el) { if (el.dataset.c === 'S') { S.tarjIdx = 0; S.tarjVer = false; guardar(); } else revisorEstado.V = { idx: 0, ver: false, fija: revisorEstado.V.fija }; rr(); },
  verErr() { S.errVer = true; guardar(); rr(); },
  revErr(el) { revisarError(db.get('errores', el.dataset.id), el.dataset.ok === '1'); S.errVer = false; guardar(); rr(); },
  otroBloque() { const { tipo, temaId, modo, objetivo } = S; terminar(true); iniciar(tipo, { temaId, modo, objetivo }); },
  finDia() { terminar(); toast('Bien. El ocio, al final del día.'); },
  iniciarTipo(el) { terminar(true); location.hash = '#/sesion?tipo=' + el.dataset.tipo; },
});

function syncDebiles() {
  const auto = S.items.filter((x) => x.r && x.r !== 'si').map((x) => x.txt);
  const manual = S.debiles.split('\n').filter((l) => l.trim() && !S.items.some((x) => x.txt === l.trim()));
  S.debiles = [...auto, ...manual].join('\n');
}

// Campos libres dentro del panel (aciertos, total, debiles) se guardan al escribir.
document.addEventListener('input', (ev) => {
  const k = ev.target.dataset?.campo; if (!k || !S) return;
  S[k] = ev.target.type === 'number' ? (ev.target.value === '' ? null : +ev.target.value) : ev.target.value;
  guardar();
  if (k !== 'debiles') { const p = pctRepaso(); const b = ev.target.closest('.tarjeta')?.querySelector('b.chip'); if (b) { b.textContent = p != null ? p + '%' : '—'; b.className = 'chip ' + color(p); } }
});

registrarForm({
  iniciarSesion(o) {
    if (['nuevo', 'repaso', 'problemas'].includes(o.tipo) && !o.temaId) return toast('Elige un tema.', { tipo: 'error' });
    const bloque = +o.bloque || db.config.bloqueMin;
    iniciar(o.tipo, { temaId: o.temaId, modo: o.modo, bloque, descanso: bloque >= 90 ? 15 : db.config.descansoMin, objetivo: o.paginas ? { paginas: o.paginas, desde: o.desde } : null, minSimulacro: o.minSimulacro });
  },
  registrarProblema(o) {
    const min = Math.max(1, Math.round((ahora() - S.intento.t) / 60000));
    const ts = S.intento.temas || null; // intercalado: el intento cuenta en todos los temas combinados
    const p = db.put('problemas', { temaId: S.temaId || ts?.[0], ...(ts ? { temas: ts } : {}), fecha: hoy(), ref: o.ref, resultado: o.resultado, tipoFallo: o.resultado === 'resuelto' ? '' : o.tipoFallo, primerPaso: o.primerPaso, notas: o.notas, minutos: min, variacion: o.variacion });
    if (o.resultado !== 'resuelto') db.put('errores', { temaId: ts ? o.temaFallo || ts[0] : S.temaId, texto: `Problema ${o.ref || ''}: ${o.notas || o.primerPaso || 'no salió'}`.trim(), tipo: o.tipoFallo || 'planteamiento', veces: 1, estado: 'activo', fecha: hoy(), origen: 'problema', problemaId: p.id });
    S.problemas.push({ ref: o.ref, resultado: o.resultado, minutos: min, tipoFallo: p.tipoFallo, temas: ts }); S.capt.problemas++;
    S.intento = null; guardar(); toast('Intento registrado.', { tipo: 'ok' }); rr();
  },
  cerrarSesion(o) {
    const t = tema(S.temaId);
    const reg = { fecha: hoy(), hora: new Date().toTimeString().slice(0, 5), tipo: S.tipo, temaId: S.temaId, minutos: minutosActivos() || 1, notas: o.notas || '' };
    if (S.tipo === 'nuevo') {
      Object.assign(reg, { paginas: o.paginas || 0, comprension: o.pct, lam: o.lam || [], objetivo: S.objetivo?.paginas || null, recorridos: S.recorrido?.n || 0 });
      if (t) db.put('temas', { ...t, paginaActual: o.hasta || t.paginaActual || '', ...(o.terminado ? { primeraFecha: t.primeraFecha || hoy(), comprension: o.pct, fase: t.fase ?? 0 } : {}) });
    }
    if (S.tipo === 'repaso') {
      Object.assign(reg, { pct: o.pct, modo: S.modo, debiles: S.debiles, corregido: o.corregido, items: S.items.map((x) => ({ txt: x.txt, r: x.r })) });
      if (t && o.fase != null) db.put('temas', { ...t, fase: +o.fase });
    }
    if (S.tipo === 'simulacro') Object.assign(reg, { pct: o.pct, asignaturaId: o.asignaturaId });
    if (S.tipo === 'problemas') Object.assign(reg, { problemas: S.problemas.length, resueltos: S.problemas.filter((p) => p.resultado === 'resuelto').length });
    db.put('sesiones', reg);
    toast(S.tipo === 'repaso' ? `Registrado: ${o.pct}%` : 'Sesión guardada.', { tipo: 'ok' });
    siguienteFase();
    if (fase().k === 'cierre') { terminar(); return; } // sin descanso
    rr();
  },
});

export function contarCaptura(k) { if (S && S.capt[k] != null) { S.capt[k]++; guardar(); } }

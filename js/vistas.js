// Vistas: Hoy, Temario, Tema, Tracker, Plan, Dudas, Errores, Datos, Analítica, IA, Guía y Ajustes.
import { db, esc, hoy, fLarga, fCorta, sumaDias, semanaId, lunes, diasEntre, round, sum, avg, nombreDia, syncInfo, gistCfg, setGistCfg, crearGist, sincronizar, probarToken, syncActivo, vaciarInbox, descargar, ARCH, CONFIG_DEF, lote, parseF, fechaISO } from './core.js';
import { TIPOS_EXAMEN, MODOS_REPASO, CAT_DUDA, TIPO_FALLO, CAUSAS, FASES_DES, color, etiquetaColor, asignatura, tema, nombreTema, nombreTemaLargo, tipoExamenTema, temasOrdenados, estadoTema, problemasDeTema, candidatosRepaso, numerosPlan, capacidadSemana, semana, tarjetasPendientes, erroresActivos, erroresPorRevisarSemana, revisarError, revisionErroresHecha, pilares, resumenMarkdown, fechaRel } from './dominio.js';
import { registrar, registrarForm, toast, modal, cerrarModal, preguntar, copiarConAviso, opciones, ayuda, md, leerForm, respuestaIA, chipIA, q } from './ui.js';
import { PROMPTS, GRUPOS, promptPorId, extraerJSON, resumenImport, aplicarImport } from './prompts.js';
import { sesionActiva, iniciar, revisor, revisorEstado } from './sesion.js';

const rr = () => document.dispatchEvent(new CustomEvent('rerender'));
const qs = () => new URLSearchParams(location.hash.split('?')[1] || '');
const chipPct = (p, extra = '') => `<span class="chip ${color(p)}" title="${etiquetaColor[color(p)]}">${p != null ? p + '%' : '—'}${extra}</span>`;
const selTemas = (sel, vacio = '— sin tema —', name = 'temaId') => `<select name="${name}">${vacio != null ? `<option value="">${esc(vacio)}</option>` : ''}${temasOrdenados().map((t) => `<option value="${t.id}"${t.id === sel ? ' selected' : ''}>${esc(nombreTemaLargo(t))}</option>`).join('')}</select>`;
const vacio = (txt) => `<p class="vacio">${txt}</p>`;

// Barras horizontales sencillas (una sola serie: el título nombra la medida; el valor va como texto).
function barras(items, { max, unidad = '', marca = null } = {}) {
  const m = max ?? Math.max(1, ...items.map((x) => x.v || 0));
  return `<div class="barras">${items.map((x) => `<div class="b-fila" title="${esc(x.l)}: ${esc(x.txt ?? x.v + unidad)}"><span class="b-l">${esc(x.l)}</span><span class="b-pista">${marca != null ? `<i class="b-marca" style="left:${Math.min(100, (marca / m) * 100)}%"></i>` : ''}<span class="b-barra ${x.cls || ''}" style="width:${Math.max(x.v ? 1.5 : 0, Math.min(100, ((x.v || 0) / m) * 100))}%"></span></span><span class="b-v">${esc(x.txt ?? round(x.v || 0, 1) + unidad)}</span></div>`).join('')}</div>`;
}

// ====================== HOY ======================
export function vistaHoy() {
  const c = db.config; const asigs = db.all('asignaturas');
  if (!asigs.length) return onboarding();
  const n = numerosPlan(); const pil = pilares(); const sem = semana(); const ck = db.get('checkins', hoy()) || {};
  const sesHoy = db.where('sesiones', (s) => s.fecha === hoy());
  const minHoy = sum(sesHoy.map((s) => s.minutos));
  const bloquesHoy = sesHoy.filter((s) => ['nuevo', 'repaso', 'problemas', 'simulacro'].includes(s.tipo)).length;
  const cand = candidatosRepaso();
  // Según el video, los repasos los eliges tú cada semana (teoría + va peor + menos trabajado); la teoría sola no manda.
  const repasadoSemana = (id) => db.all('sesiones').some((s) => s.temaId === id && s.tipo === 'repaso' && s.fecha >= lunes());
  const conPlan = !!sem?.repasos?.length;
  const toca = conPlan ? cand.filter((x) => sem.repasos.includes(x.t.id) && !repasadoSemana(x.t.id)) : cand.slice(0, 5);
  const nuevoSug = (sem?.nuevos || []).map(tema).find((t) => t && !t.primeraFecha) || temasOrdenados().find((t) => !t.primeraFecha);
  const lluvia = tarjetasPendientes().length;
  const dudas = db.where('dudas', (d) => d.estado !== 'resuelta').length;
  const errSem = erroresPorRevisarSemana().length;
  const lluviaHecha = sesHoy.some((s) => s.tipo === 'lluvia');
  const stem = asigs.some((a) => a.tipoExamen === 'stem');
  const notaIA = c.notaIA;
  return `
  <h1>${fLarga(hoy())}</h1>
  <p class="sub">${n.examen ? `Examen en <b>${n.diasExamen} días</b> (${fCorta(n.examen)}) · ` : ''}${n.estudiados}/${n.total} temas estudiados${n.ritmoTemas != null ? ` · ritmo necesario <b>${round(n.ritmoTemas, 1)} temas/semana</b>` : ''}</p>
  ${inboxCard()}
  ${syncInfo.notas && syncInfo.notas.replace(/^# .*\n/, '').trim() && !/Claude Code puede escribir aquí/.test(syncInfo.notas) ? `<details class="tarjeta nota-ia" open><summary>Notas de la IA (gist)</summary>${md(syncInfo.notas)}</details>` : ''}
  ${notaIA?.texto ? `<div class="tarjeta nota-ia"><small>Nota importada ${fCorta(notaIA.fecha)}</small><p>${esc(notaIA.texto)}</p><button class="btn chico texto" data-act="borrarNotaIA">Ocultar</button></div>` : ''}

  <div class="rejilla">
    <section class="tarjeta">
      <h2>Empezar</h2>
      <div class="acciones-grandes">
        ${nuevoSug ? `<button class="btn prim" data-act="iniciar" data-tipo="nuevo" data-tema="${nuevoSug.id}"><b>Estudio nuevo</b><small>${esc(nombreTemaLargo(nuevoSug))}</small></button>` : ''}
        ${toca[0] ? `<button class="btn prim" data-act="iniciar" data-tipo="repaso" data-tema="${toca[0].t.id}"><b>Repasar</b><small>${esc(nombreTema(toca[0].t))} · ${conPlan ? 'de tu plan' : 'sugerido'}</small></button>` : ''}
        <button class="btn ${lluvia && !lluviaHecha ? 'prim' : ''}" data-act="iniciar" data-tipo="lluvia"><b>Lluvia fina</b><small>${lluvia} tarjetas pendientes${lluviaHecha ? ' · hecha hoy ✓' : ''}</small></button>
        <button class="btn" data-act="iniciar" data-tipo="dudas"><b>Resolver dudas</b><small>${dudas} abiertas</small></button>
        ${errSem ? `<button class="btn" data-act="iniciar" data-tipo="errores"><b>Documento de errores</b><small>${errSem} por revisar · ${revisionErroresHecha() ? 'revisión de esta semana hecha ✓' : 'una vez esta semana, el día que elijas'}</small></button>` : ''}
        ${stem ? `<a class="btn" href="#/sesion?tipo=problemas"><b>Problemas</b><small>fracaso productivo</small></a>` : ''}
        <a class="btn" href="#/sesion"><b>Otra sesión…</b><small>elige tipo y tema</small></a>
      </div>
    </section>

    <section class="tarjeta">
      <h2>Check-in ${ayuda('conducta', 'Sueño')}</h2>
      <form data-form="checkin" data-auto class="fila">
        <label>Horas de sueño<input type="number" step="0.5" min="0" max="14" name="sueno" value="${ck.sueno ?? ''}" placeholder="7.5"></label>
        <label>Bloques planeados hoy<input type="number" min="0" max="20" name="bloquesPlan" value="${ck.bloquesPlan ?? ''}"></label>
      </form>
      ${ck.sueno != null && ck.sueno <= 6 ? `<p class="aviso">Dormir 6 h o menos es contraproducente: hoy prioriza calidad sobre cantidad y no recortes sueño mañana.</p>` : ''}
      <p>Hoy: <b>${round(minHoy / 60, 1)} h</b> · ${bloquesHoy}${ck.bloquesPlan ? '/' + ck.bloquesPlan : ''} bloques${sesHoy.length ? ` · ${sesHoy.map((s) => s.tipo).join(', ')}` : ''}</p>
    </section>

    <section class="tarjeta">
      <h2>${conPlan ? 'Repasos pendientes de tu plan' : 'Sugerencias de repaso'} ${ayuda('espaciada')}</h2>
      ${!conPlan ? `<p class="chico">Aún no eliges los repasos de esta semana. Estas son sugerencias combinando los tres ingredientes; <a href="#/plan">elige los tuyos en Plan</a>.</p>` : ''}
      ${toca.length ? `<ul class="lista">${toca.map((x) => `<li class="fila-esp"><span><a href="#/tema/${x.t.id}">${esc(nombreTema(x.t))}</a> ${chipPct(x.e.ultimoPct)} <small>${esc(x.razones.join(' · '))}</small></span><button class="btn chico" data-act="iniciar" data-tipo="repaso" data-tema="${x.t.id}">Repasar</button></li>`).join('')}</ul>` : vacio(conPlan ? 'Hiciste todos los repasos de tu plan esta semana.' : 'Aún no hay temas estudiados.')}
    </section>

    <section class="tarjeta">
      <h2>Pilares de la motivación ${ayuda('pilares')}</h2>
      ${['progreso', 'adherencia', 'claridad'].map((k) => `<div class="pilar"><span class="chip ${pil[k].nivel}">${k[0].toUpperCase() + k.slice(1)}</span> <span>${esc(pil[k].txt)}</span></div>`).join('')}
      ${!sem ? `<p><a class="btn chico prim" href="#/plan">Planificar esta semana</a></p>` : ''}
    </section>

    <section class="tarjeta">
      <h2>Semana ${semanaId()}</h2>
      ${sem ? `<h4>Temas nuevos</h4><ul class="lista">${(sem.nuevos || []).map((id) => { const t = tema(id); if (!t) return ''; const e = estadoTema(t); return `<li>${e.primera ? '✓' : '○'} <a href="#/tema/${id}">${esc(nombreTema(t))}</a> <small>${t.paginas ? Math.min(e.paginasHechas, t.paginas) + '/' + t.paginas + ' caras' : e.estado}</small></li>`; }).join('') || '<li>—</li>'}</ul>
        <h4>Repasos</h4><ul class="lista">${(sem.repasos || []).map((id) => { const t = tema(id); if (!t) return ''; const hecho = db.where('sesiones', (s) => s.temaId === id && s.tipo === 'repaso' && s.fecha >= lunes()).pop(); return `<li>${hecho ? '✓ ' + chipPct(hecho.pct) : '○'} <a href="#/tema/${id}">${esc(nombreTema(t))}</a></li>`; }).join('') || '<li>—</li>'}</ul>
        ${sem.simulacro ? '<p>Simulacro planificado esta semana.</p>' : ''}${sem.nota ? `<p class="chico">${esc(sem.nota)}</p>` : ''}`
      : vacio('Sin plan. <a href="#/plan">Haz números y elige la semana</a>.')}
    </section>
  </div>`;
}

function onboarding() {
  return `<h1>Bienvenido</h1>
  <div class="tarjeta">
    <p>Este sistema gestiona el método: tú estudias del libro; la app lleva el tracker, el plan, dudas, errores, datos y tarjetas, y te prepara los prompts para Claude / Gemini / NotebookLM.</p>
    <ol class="pasos">
      <li><b>(Opcional, recomendado)</b> Conecta un Gist para sincronizar entre dispositivos y que Claude Code pueda leer tus datos: <a href="#/ajustes">Ajustes</a>.</li>
      <li>Crea tu asignatura con su <b>tipo de examen</b> y fecha: el modo de repaso se adapta a eso.</li>
      <li>Pega el índice del temario (un tema por línea).</li>
      <li>Si ya estudiaste algunos temas, regístralos en cada tema («primera pasada» y repasos previos) para que el tracker arranque con datos reales.</li>
      <li>Haz números en <a href="#/plan">Plan</a> y empieza tu primera sesión.</li>
    </ol>
    <a class="btn prim grande" href="#/temario">Crear temario</a>
    <a class="btn" href="#/guia">Leer el método</a>
  </div>`;
}

function inboxCard() {
  const ib = syncInfo.inbox; if (!ib) return '';
  if (ib.error) return `<div class="tarjeta aviso">${esc(ib.error)}</div>`;
  return `<div class="tarjeta destacada"><b>La IA dejó elementos en ${ARCH.inbox}:</b> ${esc(resumenImport(ib))}.
    <div class="fila"><button class="btn prim" data-act="aplicarInbox">Importar</button><button class="btn" data-act="descartarInbox">Descartar</button></div></div>`;
}

// ====================== TEMARIO ======================
export function vistaTemario() {
  const asigs = db.all('asignaturas');
  return `<h1>Temario</h1>
  ${asigs.map((a) => {
    const ts = temasOrdenados(a.id);
    return `<section class="tarjeta">
      <form data-form="asignatura" data-auto class="fila">
        <input type="hidden" name="id" value="${a.id}">
        <label>Asignatura<input name="nombre" value="${esc(a.nombre)}" required></label>
        <label><span>Tipo de examen ${q(AYUDA_ASIG.tipoExamen)}</span><select name="tipoExamen">${opciones(TIPOS_EXAMEN, a.tipoExamen)}</select></label>
        <label><span>Fecha de examen ${q(AYUDA_ASIG.fechaExamen)}</span><input type="date" name="fechaExamen" value="${a.fechaExamen || ''}"></label>
        <label><span>Terminar temario antes de (opcional) ${q(AYUDA_ASIG.fechaTemario)}</span><input type="date" name="fechaTemario" value="${a.fechaTemario || ''}"></label>
      </form>
      <div class="tabla-scroll"><table class="tabla compacta"><thead><tr><th></th><th>Bloque</th><th>Tema</th><th>Págs</th><th>Estado</th></tr></thead><tbody>
      ${ts.map((t, i) => { const e = estadoTema(t); return `<tr><td class="nowrap"><button class="btn mini" data-act="moverTema" data-id="${t.id}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Subir">↑</button><button class="btn mini" data-act="moverTema" data-id="${t.id}" data-d="1" ${i === ts.length - 1 ? 'disabled' : ''} aria-label="Bajar">↓</button></td><td>${esc(t.bloque || '')}</td><td><a href="#/tema/${t.id}">${esc(t.titulo)}</a></td><td>${t.paginas || ''}</td><td>${e.estado}${e.ultimoPct != null ? ' ' + chipPct(e.ultimoPct) : ''}</td></tr>`; }).join('') || '<tr><td colspan="5">Sin temas.</td></tr>'}
      </tbody></table></div>
      <details ${ts.length ? '' : 'open'}><summary>Añadir temas</summary>
        <form data-form="temasLote" class="pila">
          <input type="hidden" name="asignaturaId" value="${a.id}">
          <label>Un tema por línea. Formatos: <code>Título</code> · <code>Título | páginas</code> · <code>Bloque | Título | páginas</code><textarea name="lineas" rows="6" placeholder="Bloque I | Tema 1. La Constitución | 24&#10;Bloque I | Tema 2. Derechos fundamentales | 18"></textarea></label>
          <button class="btn prim">Añadir</button>
        </form></details>
      <button class="btn texto peligro" data-act="borrarAsig" data-id="${a.id}">Borrar asignatura</button>
    </section>`;
  }).join('')}
  <section class="tarjeta">
    <h2>Nueva asignatura</h2>
    <form data-form="asignatura" class="fila">
      <label>Nombre<input name="nombre" required placeholder="Derecho Constitucional"></label>
      <label><span>Tipo de examen ${q(AYUDA_ASIG.tipoExamen)}</span><select name="tipoExamen">${opciones(TIPOS_EXAMEN, 'desarrollo')}</select></label>
      <label><span>Fecha de examen ${q(AYUDA_ASIG.fechaExamen)}</span><input type="date" name="fechaExamen"></label>
      <label><span>Terminar temario antes de (opcional) ${q(AYUDA_ASIG.fechaTemario)}</span><input type="date" name="fechaTemario"></label>
      <button class="btn prim">Crear</button>
    </form>
    <p class="chico">El tipo de examen decide cómo se hace el recuerdo en frío de los repasos y qué ayudas aparecen. ${ayuda('repasos')}</p>
  </section>`;
}

// ====================== TEMA ======================
export function vistaTema(id) {
  const t = tema(id); if (!t) return vacio('Tema no encontrado. <a href="#/temario">Volver</a>');
  const a = asignatura(t.asignaturaId); const e = estadoTema(t); const ex = tipoExamenTema(t);
  const dudas = db.where('dudas', (d) => d.temaId === id);
  const errs = db.where('errores', (x) => x.temaId === id);
  const datos = db.where('datos', (d) => d.temaId === id);
  const tarj = db.where('tarjetas', (k) => k.temaId === id);
  const probs = problemasDeTema(id);
  const causas = t.causas || [];
  return `<p class="miga"><a href="#/temario">${esc(a?.nombre || 'Temario')}</a> ›</p>
  <h1>${esc(t.titulo)}</h1>
  <p class="sub">${esc(TIPOS_EXAMEN[ex])} · ${e.estado} · ${e.paginasHechas}/${t.paginas || '?'} caras · ${round(e.minutos / 60, 1)} h${e.ultimaFecha ? ' · ' + e.dias + ' d sin repasar' : ''}</p>
  <div class="fila">
    ${!e.primera ? `<button class="btn prim" data-act="iniciar" data-tipo="nuevo" data-tema="${id}">Estudiar (LAM)</button>` : ''}
    ${e.primera ? `<button class="btn prim" data-act="iniciar" data-tipo="repaso" data-tema="${id}">Repasar</button>` : ''}
    ${ex === 'stem' ? `<button class="btn" data-act="iniciar" data-tipo="problemas" data-tema="${id}">Problemas</button>` : ''}
    <button class="btn" data-act="capturar" data-k="duda" data-tema="${id}">+ Duda</button>
    <button class="btn" data-act="capturar" data-k="dato" data-tema="${id}">+ Dato</button>
    <button class="btn" data-act="capturar" data-k="error" data-tema="${id}">+ Error</button>
  </div>

  <div class="rejilla">
  <section class="tarjeta">
    <h2>Tracker del tema</h2>
    <div class="celdas">
      <div class="celda c-${e.primera ? 'azul' : 'gris'}"><small>1ª pasada</small><b>${e.primera ? fCorta(e.primera) : '—'}</b><small>${t.comprension != null && e.primera ? t.comprension + '% compr.' : ''}</small></div>
      ${e.repasos.map((r, i) => `<div class="celda c-${color(r.pct)}" title="${esc(r.modo || '')} ${esc(r.notas || '')}"><small>R${i + 1}</small><b>${r.pct}%</b><small>${fCorta(r.fecha)}</small></div>`).join('')}
    </div>
    <details><summary>Registrar algo hecho fuera de la app</summary>
      <form data-form="backfill" class="pila">
        <input type="hidden" name="temaId" value="${id}">
        <div class="fila"><label>Qué<select name="que"><option value="primera">Primera pasada</option><option value="repaso">Repaso</option></select></label><label>Fecha<input type="date" name="fecha" value="${hoy()}"></label><label>% (comprensión o recuerdo)<input type="number" name="pct" min="0" max="100" value="60"></label></div>
        <button class="btn">Registrar</button>
      </form></details>
    ${e.ses.length ? `<details><summary>Sesiones (${e.ses.length})</summary><ul class="lista">${e.ses.slice().reverse().map((s) => `<li><small>${fCorta(s.fecha)}</small> ${s.tipo} · ${s.minutos} min${s.paginas ? ' · ' + s.paginas + ' caras' : ''}${s.pct != null ? ' · ' + s.pct + '%' : ''}${s.comprension != null ? ' · compr. ' + s.comprension + '%' : ''} ${s.notas ? '· ' + esc(s.notas) : ''} <button class="btn mini texto" data-act="borrar" data-col="sesiones" data-id="${s.id}" aria-label="Borrar sesión">✕</button></li>`).join('')}</ul></details>` : ''}
  </section>

  <section class="tarjeta">
    <h2>Datos del tema</h2>
    <form data-form="tema" data-auto class="pila">
      <input type="hidden" name="id" value="${id}">
      <div class="fila"><label>Título<input name="titulo" value="${esc(t.titulo)}"></label><label>Bloque<input name="bloque" value="${esc(t.bloque || '')}"></label><label>Caras<input type="number" name="paginas" min="0" value="${t.paginas || ''}"></label></div>
      <label>Fuente / referencia (libro, PDF, páginas)<input name="fuente" value="${esc(t.fuente || '')}"></label>
      ${ex === 'desarrollo' || ex === 'oral' ? `<label>Fase (desarrollo)<select name="fase">${opciones(Object.fromEntries(FASES_DES.map((x, i) => [i, x])), t.fase ?? 0)}</select></label>` : ''}
      <label>Estructura / apartados (uno por línea) ${ayuda('desarrollo', 'por qué')}<textarea name="secciones" rows="5" placeholder="1. Concepto&#10;2. Antecedentes&#10;3. Regulación actual">${esc(t.secciones || '')}</textarea><small>Se usa para puntuar el recuerdo en frío por apartados. <a href="#/ia/estructura/${id}">Extraer con IA</a></small></label>
      <label>Notas<textarea name="notas" rows="2">${esc(t.notas || '')}</textarea></label>
    </form>
    <button class="btn texto peligro" data-act="borrarTema" data-id="${id}">Borrar tema</button>
  </section>

  <section class="tarjeta">
    <h2>¿Por qué cuesta? ${ayuda('causa', 'Identificar la causa')}</h2>
    <form data-form="causas" data-auto class="pila"><input type="hidden" name="id" value="${id}">
      ${Object.entries(CAUSAS).map(([k, v]) => `<label class="check"><input type="checkbox" name="causas[]" value="${k}" ${causas.includes(k) ? 'checked' : ''}> ${esc(v.n)}</label>`).join('')}
    </form>
    ${causas.map((k) => `<div class="estrategia"><b>${esc(CAUSAS[k].n)}:</b> ${esc(CAUSAS[k].e)} ${CAUSAS[k].p === 'notebooklm' ? `<a href="#/ia/nlm-datos/${id}">Prompt NotebookLM</a>` : CAUSAS[k].p === 'hueco' ? `<a href="#/ia/hueco/${id}">Prompt hueco</a>` : `<a href="#/ia/${CAUSAS[k].p}/${id}">Prompt</a>`}</div>`).join('')}
    ${!causas.length ? `<p class="chico">No sabes por qué: <a href="#/ia/diagnostico/${id}">diagnóstico con IA</a>.</p>` : ''}
  </section>

  <section class="tarjeta">
    <h2>Dudas (${dudas.filter((d) => d.estado !== 'resuelta').length} abiertas)</h2>
    ${listaDudas(dudas, true)}
    <a href="#/ia/dudas3/${id}">Prompt: resolver en 3 niveles</a>
  </section>

  <section class="tarjeta">
    <h2>Errores (${errs.filter((x) => x.estado !== 'superado').length} activos)</h2>
    ${listaErrores(errs)}
  </section>

  <section class="tarjeta">
    <h2>Datos capturados (${datos.length}) ${ayuda('datos')}</h2>
    ${listaDatos(datos)}
    <div class="fila"><a class="btn chico" href="#/ia/nlm-datos/${id}">NotebookLM: preguntas y respuestas</a><a class="btn chico" href="#/ia/nlm-test/${id}">NotebookLM: test con distractores</a></div>
  </section>

  <section class="tarjeta">
    <h2>Tarjetas (${tarj.length})</h2>
    ${tarj.length ? `<ul class="lista">${tarj.map((k) => `<li><b>${esc(k.frente)}</b> → ${esc(k.reverso)} <small>caja ${k.caja || 1} · ${k.clase || 'dato'}</small> <button class="btn mini texto" data-act="borrar" data-col="tarjetas" data-id="${k.id}" aria-label="Borrar">✕</button></li>`).join('')}</ul>` : vacio('Sin tarjetas.')}
    <div class="fila"><button class="btn chico" data-act="capturar" data-k="tarjeta" data-tema="${id}">+ Tarjeta</button><a class="btn chico" href="#/ia/preguntas/${id}">Preguntas cortas con IA</a><a class="btn chico" href="#/ia/mnemo/${id}">Codificar literales</a></div>
  </section>

  ${ex === 'stem' || probs.length ? `<section class="tarjeta"><h2>Problemas (${probs.length})</h2>${tablaProblemas(probs)}<div class="fila"><a class="btn chico" href="#/ia/tutor/${id}">Tutor IA</a><a class="btn chico" href="#/ia/variaciones/${id}">Variaciones</a></div></section>` : ''}
  </div>`;
}

// ====================== TRACKER ======================
export function vistaTracker() {
  const asigId = qs().get('a') || '';
  const asigs = db.all('asignaturas');
  const ts = temasOrdenados(asigId || undefined);
  const est = ts.map((t) => ({ t, e: estadoTema(t) }));
  const maxR = Math.max(1, ...est.map((x) => x.e.repasos.length));
  const cand = new Map(candidatosRepaso(asigId || undefined).map((x) => [x.t.id, x]));
  const ultimos = est.filter((x) => x.e.primera).map((x) => color(x.e.ultimoPct));
  const cuenta = (c) => ultimos.filter((x) => x === c).length;
  let bloqueAnt = null, asigAnt = null;
  return `<h1>Tracker ${ayuda('tracker')}</h1>
  <div class="fila">
    <label>Asignatura<select data-nav="tracker">${opciones(Object.fromEntries(asigs.map((a) => [a.id, a.nombre])), asigId, 'Todas')}</select></label>
    <span class="leyenda"><span class="chip azul">1ª pasada</span><span class="chip rojo">&lt; ${db.config.umbralNaranja}%</span><span class="chip naranja">&lt; ${db.config.umbralVerde}%</span><span class="chip verde">≥ ${db.config.umbralVerde}%</span></span>
    <button class="btn chico" data-act="copiarTracker">Copiar para compañero</button>
  </div>
  <p class="sub">Último estado: ${cuenta('verde')} verdes · ${cuenta('naranja')} naranjas · ${cuenta('rojo')} rojos · ${est.length - ultimos.length} sin estudiar. Capas de pintura: no se espera verde al principio.</p>
  <div class="tabla-scroll"><table class="tabla tracker">
    <thead><tr><th class="fijo">Tema</th><th>Págs</th><th>1ª</th>${Array.from({ length: maxR }, (_, i) => `<th>R${i + 1}</th>`).join('')}<th title="Días desde el último repaso (o desde la 1ª pasada)">Sin repasar</th><th title="Prioridad para repasar (tiempo sin repasar + va peor + menos trabajado)">Prio.</th></tr></thead>
    <tbody>${est.map(({ t, e }) => {
      let cab = '';
      if (!asigId && t.asignaturaId !== asigAnt) { asigAnt = t.asignaturaId; bloqueAnt = null; cab += `<tr class="grupo a"><td colspan="${maxR + 5}">${esc(asignatura(t.asignaturaId)?.nombre || '')}</td></tr>`; }
      if ((t.bloque || '') !== bloqueAnt) { bloqueAnt = t.bloque || ''; if (t.bloque) cab += `<tr class="grupo"><td colspan="${maxR + 5}">${esc(t.bloque)}</td></tr>`; }
      const c = cand.get(t.id);
      return cab + `<tr data-ir="#/tema/${t.id}"><td class="fijo"><a href="#/tema/${t.id}">${esc(t.titulo)}</a></td><td>${t.paginas || ''}</td>
        <td class="c-${e.primera ? 'azul' : e.estado === 'en curso' ? 'curso' : 'gris'}">${e.primera ? `${t.comprension ?? ''}${t.comprension != null ? '%' : ''}<small>${fCorta(e.primera)}</small>` : e.estado === 'en curso' ? `<small>${e.paginasHechas}/${t.paginas || '?'}</small>` : ''}</td>
        ${Array.from({ length: maxR }, (_, i) => { const r = e.repasos[i]; return r ? `<td class="c-${color(r.pct)}" title="${esc((r.modo || '') + ' ' + (r.notas || ''))}">${r.pct}%<small>${fCorta(r.fecha)}</small></td>` : '<td></td>'; }).join('')}
        <td>${e.ultimaFecha ? e.dias + ' d' : ''}</td><td>${c ? c.score : ''}</td></tr>`;
    }).join('') || `<tr><td colspan="6">Sin temas. <a href="#/temario">Crea tu temario</a>.</td></tr>`}</tbody>
  </table></div>`;
}

// ====================== PLAN ======================
export function vistaPlan() {
  const c = db.config; const sid = qs().get('s') || semanaId();
  const sem = db.get('semanas', sid) || { id: sid, nuevos: [], repasos: [] };
  const n = numerosPlan(); const cap = capacidadSemana(sem);
  const lunesS = lunesDeSemana(sid);
  const asigs = db.all('asignaturas');
  const cand = candidatosRepaso();
  const sugNuevos = Math.max(1, Math.ceil(n.ritmoTemas || 1));
  const pend = n.pendientes.map((x) => x.t);
  const ck = sem.check || {};
  return `<h1>Plan semanal ${ayuda('tracker', 'Hacer números')}</h1>
  <div class="fila">
    <a class="btn chico" href="#/plan?s=${semanaId(sumaDias(lunesS, -7))}">← Anterior</a>
    <b>${sid}</b> <small>(${fCorta(lunesS)} – ${fCorta(sumaDias(lunesS, 6))})</small>
    <a class="btn chico" href="#/plan?s=${semanaId(sumaDias(lunesS, 7))}">Siguiente →</a>
    ${sid !== semanaId() ? '<a class="btn chico" href="#/plan">Esta semana</a>' : ''}
  </div>

  <section class="tarjeta">
    <h2>Hacer números (claridad)</h2>
    <div class="tabla-scroll"><table class="tabla compacta"><thead><tr><th>Asignatura</th><th>Contar hasta</th><th>Semanas</th><th>Pendientes</th><th>Temas/semana</th></tr></thead><tbody>
    ${asigs.map((a) => { const m = numerosPlan(a.id); return `<tr><td>${esc(a.nombre)}</td><td>${a.fechaTemario ? fCorta(a.fechaTemario) + ' <small>(temario)</small>' : a.fechaExamen ? fCorta(a.fechaExamen) + ' <small>(examen)</small>' : '<a href="#/temario">poner fecha</a>'}</td><td>${m.semanas ?? '—'}</td><td>${m.pendientes.length}/${m.total}</td><td><b>${m.ritmoTemas != null ? round(m.ritmoTemas, 2) : '—'}</b></td></tr>`; }).join('')}
    </tbody></table></div>
    <p class="chico">Semanas = las que faltan hasta la fecha «terminar temario» de la asignatura o, si no la pusiste, hasta el examen. Ambas fechas se ponen en <a href="#/temario">Temario</a>. Temas/semana = temas pendientes ÷ semanas. Si el ritmo no es asumible, decide qué temas sacrificar o dejar para el final.</p>
  </section>

  <form data-form="semana" data-auto class="rejilla">
    <input type="hidden" name="id" value="${sid}">
    <section class="tarjeta">
      <h2>Capacidad</h2>
      <div class="fila"><label><span>Bloques disponibles esta semana ${q('Bloques que de verdad puedes estudiar esta semana. Por defecto sale de «Horas de estudio / semana» de Ajustes; cámbialo aquí si esta semana tienes más o menos tiempo. Con esto la app calcula cuántos repasos caben.')}</span><input type="number" name="bloquesDisponibles" min="0" value="${sem.bloquesDisponibles || n.bloquesSemana}"><small>${c.horasSemana} h/semana ÷ ${c.bloqueMin + c.descansoMin} min = ${n.bloquesSemana}</small></label>
      <label class="check"><input type="checkbox" name="simulacro" ${sem.simulacro ? 'checked' : ''}> Simulacro: examen de práctica completo (~${c.bloquesSimulacro} bloques)</label></div>
      ${barras([
        { l: 'Temas nuevos', v: cap.bNuevos, txt: cap.bNuevos + ' bloques' },
        { l: 'Repasos', v: cap.bRep, txt: cap.bRep + ' bloques' },
        { l: 'Simulacro', v: cap.bSim, txt: cap.bSim + ' bloques' },
        { l: 'Libres', v: Math.max(0, cap.libres), txt: cap.libres + ' bloques', cls: cap.libres < 0 ? 'mal' : '' },
      ], { max: cap.disp })}
      ${cap.libres < 0 ? `<p class="aviso">No cabe: sobran ${-cap.libres} bloques. Quita repasos de menor prioridad o un tema nuevo.</p>` : `<p class="chico">Caben ~${cap.repasosQueCaben} repasos con los temas nuevos elegidos.</p>`}
    </section>

    <section class="tarjeta">
      <h2>Temas nuevos (${(sem.nuevos || []).length}) <small>sugerido: ${sugNuevos}</small></h2>
      ${pend.length ? pend.slice(0, 12).map((t, i) => { const e = estadoTema(t); return `<label class="check"><input type="checkbox" name="nuevos[]" value="${t.id}" ${(sem.nuevos || []).includes(t.id) ? 'checked' : ''}> ${esc(nombreTemaLargo(t))} <small>${t.paginas || '?'} caras${e.paginasHechas ? ' · ' + e.paginasHechas + ' hechas' : ''} · ~${n.bloquesPorTema(Math.max(1, (t.paginas || n.pagsMedia) - e.paginasHechas))} bloques</small>${i < sugNuevos && !(sem.nuevos || []).length ? ' <span class="chip">sugerido</span>' : ''}</label>`; }).join('') : vacio('No quedan temas nuevos.')}
      ${(sem.nuevos || []).filter((id) => tema(id)?.primeraFecha).map((id) => `<label class="check"><input type="checkbox" name="nuevos[]" value="${id}" checked> ✓ ${esc(nombreTemaLargo(tema(id)))}</label>`).join('')}
    </section>

    <section class="tarjeta ancha">
      <h2>Repasos: repetición espaciada adaptativa ${ayuda('espaciada')}</h2>
      <p class="chico">Tres ingredientes: <b>tiempo sin repasar</b>, <b>va peor</b> (último %) y <b>menos trabajado</b> (nº repasos). La prioridad los combina; tú marcas los que caben esta semana y «Hoy» te muestra solo esos.</p>
      ${cand.length ? `<div class="tabla-scroll"><table class="tabla compacta"><thead><tr><th></th><th>Tema</th><th>Sin repasar</th><th>Último</th><th>Repasos</th><th>Prioridad</th></tr></thead><tbody>
      ${cand.map((x) => `<tr><td><input type="checkbox" name="repasos[]" value="${x.t.id}" ${(sem.repasos || []).includes(x.t.id) ? 'checked' : ''} aria-label="Elegir"></td><td><a href="#/tema/${x.t.id}">${esc(nombreTema(x.t))}</a> <small>${esc(asignatura(x.t.asignaturaId)?.nombre || '')}</small></td><td>${x.e.dias} d</td><td>${chipPct(x.e.ultimoPct)}</td><td>${x.e.nRep}</td><td>${x.score}</td></tr>`).join('')}
      </tbody></table></div>` : vacio('Aún no hay temas estudiados.')}
    </section>

    <section class="tarjeta">
      <h2>Revisión semanal</h2>
      ${[['tracker', 'Abrí el tracker y revisé la semana pasada'], ['repasos', 'Elegí repasos con los tres ingredientes'], ['nuevos', 'Elegí temas nuevos según el ritmo'], ['errores', 'Tengo pensado qué día haré la revisión de errores'], ['companero', 'Compartí el tracker con mi compañero'], ['sueno', 'El plan respeta sueño y tiempo libre']].map(([k, l]) => `<label class="check"><input type="checkbox" name="ck_${k}" ${ck[k] ? 'checked' : ''}> ${l}</label>`).join('')}
      <label>Nota de la semana<textarea name="nota" rows="2">${esc(sem.nota || '')}</textarea></label>
      <a class="btn chico" href="#/ia/plan">Pedir propuesta a la IA</a>
    </section>
  </form>`;
}
const lunesDeSemana = (sid) => { const [y, w] = sid.split('-W').map(Number); const d = new Date(y, 0, 4); const l = lunes(fechaISO(d)); return sumaDias(l, (w - 1) * 7); };

// ====================== DUDAS ======================
function listaDudas(ds, compacta = false) {
  if (!ds.length) return vacio('Sin dudas.');
  return ds.sort((a, b) => (a.estado === 'resuelta') - (b.estado === 'resuelta') || (b.fecha || '').localeCompare(a.fecha || '')).map((d) => `<div class="duda ${d.estado === 'resuelta' ? 'resuelta' : ''}">
    <div class="fila-esp"><span><span class="chip">${esc(CAT_DUDA[d.categoria] || d.categoria)}</span>${d.limitante ? ' <span class="chip rojo">bloquea</span>' : ''}${chipIA(d)} ${compacta ? '' : `<small><a href="#/tema/${d.temaId}">${esc(nombreTemaLargo(tema(d.temaId)))}</a></small>`} <small>${fCorta(d.fecha)}</small></span>
    <span>${d.estado === 'resuelta' ? `<button class="btn mini" data-act="reabrirDuda" data-id="${d.id}">Reabrir</button>` : ''}<button class="btn mini texto" data-act="borrar" data-col="dudas" data-id="${d.id}" aria-label="Borrar">✕</button></span></div>
    <p>${esc(d.texto)}</p>
    ${respuestaIA(d)}
    <textarea rows="2" data-guardar="dudas:${d.id}:respuesta" placeholder="Tu respuesta, con tus palabras (obligatoria para marcarla resuelta)">${esc(d.respuesta || '')}</textarea>
    ${d.estado !== 'resuelta' ? `<button class="btn chico prim" data-act="resolverDuda" data-id="${d.id}">Marcar resuelta</button>` : ''}
  </div>`).join('');
}

export function vistaDudas() {
  const f = qs().get('f') || 'abiertas'; const tid = qs().get('t') || '';
  const todas = db.all('dudas');
  const ds = todas.filter((d) => (f === 'todas' || (f === 'abiertas' ? d.estado !== 'resuelta' : d.estado === 'resuelta')) && (!tid || d.temaId === tid));
  const abiertas = todas.filter((d) => d.estado !== 'resuelta');
  const porCat = Object.keys(CAT_DUDA).map((k) => ({ l: CAT_DUDA[k], v: abiertas.filter((d) => d.categoria === k).length }));
  return `<h1>Dudas · brújula de la confusión ${ayuda('brujula')}</h1>
  <p class="sub">Verbaliza, no te atasques más de ${db.config.atascoMin} min, y resuélvelas al final de la sesión (${db.config.dudasMin} min). La confusión es señal de que estás pensando.</p>
  <div class="fila"><button class="btn prim" data-act="iniciar" data-tipo="dudas">Sesión de resolución (${db.config.dudasMin} min)</button><a class="btn" href="#/ia/dudas3/${tid}">Prompt 3 niveles</a><button class="btn" data-act="capturar" data-k="duda" data-tema="${tid}">+ Duda</button></div>
  <div class="rejilla">
    <section class="tarjeta ancha">
      <div class="fila">
        <div class="segmentos">${['abiertas', 'resueltas', 'todas'].map((x) => `<a class="${x === f ? 'activo' : ''}" href="#/dudas?f=${x}${tid ? '&t=' + tid : ''}">${x}</a>`).join('')}</div>
        <label>Tema<select data-nav="dudas" data-extra="f=${f}">${opciones(Object.fromEntries(temasOrdenados().map((t) => [t.id, nombreTemaLargo(t)])), tid, 'Todos')}</select></label>
      </div>
      ${listaDudas(ds)}
    </section>
    <section class="tarjeta"><h2>Abiertas por dirección</h2>${barras(porCat)}<p class="chico">Sintaxis densa → lectura en dos pasos. Estructura → priming / tabla sinóptica. Concepto central → explicación en 3 niveles. Hueco → estructura mínima viable.</p></section>
  </div>`;
}

// ====================== ERRORES ======================
function listaErrores(xs) {
  if (!xs.length) return vacio('Sin errores registrados.');
  return xs.sort((a, b) => (a.estado === 'superado') - (b.estado === 'superado') || (b.veces || 1) - (a.veces || 1)).map((x) => `<div class="error ${x.estado === 'superado' ? 'resuelta' : ''}">
    <div class="fila-esp"><span><select class="mini-sel" data-guardar="errores:${x.id}:tipo">${opciones(TIPO_FALLO, x.tipo)}</select> <span class="chip ${(x.veces || 1) >= 3 ? 'rojo' : (x.veces || 1) >= 2 ? 'naranja' : ''}">${x.veces || 1}×</span> ${x.estado === 'superado' ? '<span class="chip verde">superado</span>' : ''} <small>${esc(x.origen || '')} ${fCorta(x.fecha)}${x.ultimaRevision ? ' · rev. ' + fCorta(x.ultimaRevision) : ''}</small></span>
    <span>${x.estado !== 'superado' ? `<button class="btn mini ok" data-act="revErrLista" data-id="${x.id}" data-ok="1" title="Lo acerté">✓</button><button class="btn mini peligro" data-act="revErrLista" data-id="${x.id}" data-ok="0" title="Lo volví a fallar">✗</button>` : `<button class="btn mini" data-act="reactivarError" data-id="${x.id}">Reactivar</button>`}<button class="btn mini texto" data-act="borrar" data-col="errores" data-id="${x.id}" aria-label="Borrar">✕</button></span></div>
    <input class="sin-borde" data-guardar="errores:${x.id}:texto" value="${esc(x.texto)}">
    <textarea rows="1" data-guardar="errores:${x.id}:correccion" placeholder="Corrección: qué es lo correcto y por qué">${esc(x.correccion || '')}</textarea>
  </div>`).join('');
}
function tablaProblemas(ps) {
  if (!ps.length) return vacio('Sin intentos registrados.');
  return `<div class="tabla-scroll"><table class="tabla compacta"><thead><tr><th>Fecha</th><th>Problema</th><th>Resultado</th><th>Fallo</th><th>Min</th><th>Aprendizaje</th></tr></thead><tbody>${ps.sort((a, b) => b.fecha.localeCompare(a.fecha)).map((p) => `<tr><td>${fCorta(p.fecha)}</td><td>${esc(p.ref || '')}${p.variacion ? ' <small>(var.)</small>' : ''}${p.temas ? ` <small title="${esc(p.temas.map((x) => nombreTema(tema(x))).join(' + '))}">(intercalado · ${p.temas.length} temas)</small>` : ''}</td><td><span class="chip ${p.resultado === 'resuelto' ? 'verde' : p.resultado === 'parcial' ? 'naranja' : 'rojo'}">${p.resultado}</span></td><td>${esc(TIPO_FALLO[p.tipoFallo] || '')}</td><td>${p.minutos || ''}</td><td>${esc(p.notas || p.primerPaso || '')}</td></tr>`).join('')}</tbody></table></div>`;
}

export function vistaErrores() {
  const tab = qs().get('v') || 'activos'; const tid = qs().get('t') || '';
  const todos = db.where('errores', (x) => !tid || x.temaId === tid);
  const activos = todos.filter((x) => x.estado !== 'superado');
  const porRev = erroresPorRevisarSemana().length;
  const porTipo = Object.keys(TIPO_FALLO).map((k) => ({ l: TIPO_FALLO[k], v: activos.filter((x) => x.tipo === k).length })).filter((x) => x.v);
  const probs = problemasDeTema(tid);
  const grupos = {};
  for (const x of (tab === 'superados' ? todos.filter((x) => x.estado === 'superado') : activos)) (grupos[x.temaId || ''] ||= []).push(x);
  return `<h1>Documento de errores ${ayuda('subir-nota', 'Cómo subir nota')}</h1>
  <p class="sub">Una vez por semana, el día que tú elijas, te vuelves a enfrentar a tus errores: doble frecuencia para lo que fallas repetidamente. Dos aciertos seguidos → superado. ${revisionErroresHecha() ? '<b>Revisión de esta semana hecha ✓</b>' : 'Esta semana aún no la haces.'}</p>
  <div class="fila"><button class="btn ${revisionErroresHecha() ? '' : 'prim'}" data-act="iniciar" data-tipo="errores" ${porRev ? '' : 'disabled'}>Revisar ahora (${porRev} pendientes esta semana)</button><button class="btn" data-act="capturar" data-k="error" data-tema="${tid}">+ Error</button><a class="btn" href="#/ia/errores/${tid}">Analizar con IA</a></div>
  <div class="fila">
    <div class="segmentos">${[['activos', 'Activos'], ['superados', 'Superados'], ['problemas', 'Problemas STEM']].map(([k, l]) => `<a class="${k === tab ? 'activo' : ''}" href="#/errores?v=${k}${tid ? '&t=' + tid : ''}">${l}</a>`).join('')}</div>
    <label>Tema<select data-nav="errores" data-extra="v=${tab}">${opciones(Object.fromEntries(temasOrdenados().map((t) => [t.id, nombreTemaLargo(t)])), tid, 'Todos')}</select></label>
  </div>
  <div class="rejilla">
  <section class="tarjeta ancha">
  ${tab === 'problemas' ? `<p>Resueltos sin ayuda: <b>${probs.filter((p) => p.resultado === 'resuelto').length}/${probs.length}</b>. ${ayuda('stem', 'Fracaso productivo')}</p>${tablaProblemas(probs)}`
    : Object.entries(grupos).map(([id, xs]) => `<h3>${id ? `<a href="#/tema/${id}">${esc(nombreTemaLargo(tema(id)))}</a>` : 'Sin tema'}</h3>${listaErrores(xs)}`).join('') || vacio(tab === 'activos' ? 'Sin errores activos.' : 'Nada aún.')}
  </section>
  <section class="tarjeta"><h2>Activos por causa</h2>${porTipo.length ? barras(porTipo) : vacio('—')}
    <ul class="lista chico"><li><b>Comprensión</b> → repaso con corrección activa.</li><li><b>Fórmulas</b> → identifica las útiles y razona por qué van ahí.</li><li><b>Planteamiento</b> → más práctica + marcos mentales para demostraciones.</li><li><b>Cálculo</b> → práctica y atención.</li></ul></section>
  </div>`;
}

// ====================== DATOS Y TARJETAS ======================
function listaDatos(ds) {
  if (!ds.length) return vacio('Sin datos capturados.');
  const est = { capturado: 'Capturado', notebooklm: 'En NotebookLM', tarjeta: 'En tarjeta', dominado: 'Dominado' };
  return `<ul class="lista">${ds.map((d) => `<li class="fila-esp"><span>${esc(d.texto)} ${d.pagina ? `<small>p. ${esc(d.pagina)}</small>` : ''} ${d.razonado ? '<small>· razonado</small>' : ''}</span><span class="nowrap"><select class="mini-sel" data-guardar="datos:${d.id}:estado">${opciones(est, d.estado || 'capturado')}</select><button class="btn mini" data-act="datoATarjeta" data-id="${d.id}" title="Crear tarjeta">→ tarjeta</button><button class="btn mini texto" data-act="borrar" data-col="datos" data-id="${d.id}" aria-label="Borrar">✕</button></span></li>`).join('')}</ul>`;
}

export function vistaDatos() {
  const tab = qs().get('v') || 'lluvia'; const tid = qs().get('t') || '';
  const datos = db.where('datos', (d) => !tid || d.temaId === tid);
  const tarj = db.where('tarjetas', (k) => !tid || k.temaId === tid);
  const pend = tarjetasPendientes();
  return `<h1>Datos y tarjetas ${ayuda('datos')}</h1>
  <p class="sub">Nunca memorices datos en la primera pasada: razónalos y captúralos. Al terminar el tema → NotebookLM. Los que se resisten → tarjetas + lluvia fina (${db.config.lluviaMin} min/día).</p>
  <div class="fila">
    <div class="segmentos">${[['lluvia', `Lluvia fina (${pend.length})`], ['datos', `Datos (${datos.length})`], ['tarjetas', `Tarjetas (${tarj.length})`]].map(([k, l]) => `<a class="${k === tab ? 'activo' : ''}" href="#/datos?v=${k}${tid ? '&t=' + tid : ''}">${l}</a>`).join('')}</div>
    <label>Tema<select data-nav="datos" data-extra="v=${tab}">${opciones(Object.fromEntries(temasOrdenados().map((t) => [t.id, nombreTemaLargo(t)])), tid, 'Todos')}</select></label>
  </div>
  ${tab === 'lluvia' ? `<section class="tarjeta"><div class="fila"><button class="btn prim" data-act="iniciar" data-tipo="lluvia">Sesión cronometrada (${db.config.lluviaMin} min)</button></div>${revisor(pend.filter((k) => !tid || k.temaId === tid), 'V')}</section>` : ''}
  ${tab === 'datos' ? `<section class="tarjeta"><div class="fila"><button class="btn" data-act="capturar" data-k="dato" data-tema="${tid}">+ Dato</button>${tid ? `<a class="btn" href="#/ia/nlm-datos/${tid}">Copiar lista para NotebookLM</a>` : '<small>Filtra por tema para exportar a NotebookLM.</small>'}</div>${listaDatos(datos)}</section>` : ''}
  ${tab === 'tarjetas' ? `<section class="tarjeta"><div class="fila"><button class="btn" data-act="capturar" data-k="tarjeta" data-tema="${tid}">+ Tarjeta</button><a class="btn" href="#/ia/mnemo/${tid}">Codificar con IA</a></div>
    ${tarj.length ? `<div class="tabla-scroll"><table class="tabla compacta"><thead><tr><th>Pregunta</th><th>Respuesta</th><th>Clase</th><th>Caja</th><th>Próxima</th><th>✓/✗</th><th></th></tr></thead><tbody>${tarj.map((k) => `<tr><td><input class="sin-borde" data-guardar="tarjetas:${k.id}:frente" value="${esc(k.frente)}"></td><td><input class="sin-borde" data-guardar="tarjetas:${k.id}:reverso" value="${esc(k.reverso)}"></td><td>${esc(k.clase || 'dato')}</td><td>${k.caja || 1}</td><td>${fechaRel(k.proxima)}</td><td>${k.aciertos || 0}/${k.fallos || 0}</td><td><button class="btn mini texto" data-act="borrar" data-col="tarjetas" data-id="${k.id}" aria-label="Borrar">✕</button></td></tr>`).join('')}</tbody></table></div>` : vacio('Sin tarjetas.')}</section>` : ''}`;
}

// ====================== ANALÍTICA ======================
export function vistaAnalitica() {
  const c = db.config; const ses = db.all('sesiones');
  const semanas = Array.from({ length: 8 }, (_, i) => lunes(sumaDias(hoy(), -7 * (7 - i))));
  const porSem = semanas.map((l) => { const xs = ses.filter((s) => s.fecha >= l && s.fecha < sumaDias(l, 7)); const tot = sum(xs.map((s) => s.minutos)); const cons = sum(xs.filter((s) => s.tipo === 'nuevo').map((s) => s.minutos)); return { l, tot, practica: tot ? Math.round(100 * (tot - cons) / tot) : null }; });
  const nuevas = ses.filter((s) => s.tipo === 'nuevo' && s.paginas && s.minutos >= 10).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(-12);
  const ritmoMed = avg(nuevas.map((s) => s.paginas / (s.minutos / 60)));
  const temas = db.all('temas'); const est = temas.map((t) => estadoTema(t));
  const capas = [0, 1, 2, 3, 4].map((i) => { const v = est.map((e) => e.repasos[i]?.pct).filter((x) => x != null); return { l: 'R' + (i + 1), v: avg(v), n: v.length }; }).filter((x) => x.n);
  const ult = est.filter((e) => e.primera).map((e) => color(e.ultimoPct));
  const estados = [['verde', 'Verde'], ['naranja', 'Naranja'], ['rojo', 'Rojo']].map(([k, l]) => ({ l, v: ult.filter((x) => x === k).length, cls: k }));
  const errores = db.all('errores');
  const errTipo = Object.keys(TIPO_FALLO).map((k) => ({ l: TIPO_FALLO[k], v: errores.filter((x) => x.tipo === k).length })).filter((x) => x.v);
  const dudas = db.all('dudas');
  const probs = db.all('problemas');
  const dias = Array.from({ length: 14 }, (_, i) => sumaDias(hoy(), i - 13));
  const adher = dias.map((d) => { const ck = db.get('checkins', d) || {}; const b = ses.filter((s) => s.fecha === d && ['nuevo', 'repaso', 'problemas', 'simulacro'].includes(s.tipo)).length; return { d, b, plan: ck.bloquesPlan, sueno: ck.sueno, lluvia: ses.some((s) => s.fecha === d && s.tipo === 'lluvia') }; });
  const diasPlan = adher.filter((x) => x.plan); const cumpl = diasPlan.length ? Math.round(100 * sum(diasPlan.map((x) => Math.min(1, x.b / x.plan))) / diasPlan.length) : null;
  const riesgo = temas.map((t, i) => ({ t, e: est[i] })).filter(({ e }) => e.primera && ((e.dias > e.intervalo * 2) || (e.repasos.length >= 2 && e.repasos.slice(-2).every((r) => color(r.pct) === 'rojo'))));
  const practicaTot = (() => { const tot = sum(ses.map((s) => s.minutos)); const cons = sum(ses.filter((s) => s.tipo === 'nuevo').map((s) => s.minutos)); return tot ? Math.round(100 * (tot - cons) / tot) : null; })();
  return `<h1>Analítica</h1>
  <div class="kpis">
    <div class="kpi"><small>Temario estudiado</small><b>${est.filter((e) => e.primera).length}/${temas.length}</b></div>
    <div class="kpi"><small>Con ≥ 1 repaso</small><b>${est.filter((e) => e.nRep).length}</b></div>
    <div class="kpi"><small>Ritmo medio</small><b>${ritmoMed ? round(ritmoMed, 1) : '—'}</b><small>caras/h (obj. ${c.ritmo})</small></div>
    <div class="kpi"><small>Tiempo en práctica</small><b>${practicaTot != null ? practicaTot + '%' : '—'}</b><small>objetivo: invertir el 80/20</small></div>
    <div class="kpi"><small>Cumplimiento de bloques (14 d)</small><b>${cumpl != null ? cumpl + '%' : '—'}</b></div>
    <div class="kpi"><small>Problemas sin ayuda</small><b>${probs.length ? Math.round(100 * probs.filter((p) => p.resultado === 'resuelto').length / probs.length) + '%' : '—'}</b></div>
  </div>
  <div class="rejilla">
    <section class="tarjeta"><h2>Horas de estudio por semana</h2>${barras(porSem.map((x) => ({ l: fCorta(x.l), v: x.tot / 60, txt: round(x.tot / 60, 1) + ' h' + (x.practica != null ? ` · ${x.practica}% práctica` : '') })))}<p class="chico">«Práctica» = todo lo que no es consumir información nueva (repasos, problemas, lluvia fina, errores, simulacros). ${ayuda('ochenta-veinte', '80/20')}</p></section>
    <section class="tarjeta"><h2>Ritmo en estudio nuevo (caras/h)</h2>${nuevas.length ? barras(nuevas.map((s) => ({ l: fCorta(s.fecha) + ' ' + (nombreTema(tema(s.temaId)) || '').slice(0, 14), v: s.paginas / (s.minutos / 60), txt: round(s.paginas / (s.minutos / 60), 1) })), { marca: c.ritmo, max: Math.max(10, ...nuevas.map((s) => s.paginas / (s.minutos / 60))) }) + `<p class="chico">La línea vertical marca tu objetivo (${c.ritmo}). Sube hacia 10 a medida que domines la técnica.</p>` : vacio('Sin sesiones de estudio nuevo.')}</section>
    <section class="tarjeta"><h2>Capas de pintura: recuerdo medio por repaso</h2>${capas.length ? barras(capas.map((x) => ({ l: x.l, v: x.v, txt: round(x.v) + '% (' + x.n + ' temas)', cls: color(x.v) })), { max: 100 }) : vacio('Sin repasos aún.')}<p class="chico">Debería subir repaso a repaso. ${ayuda('pintura', 'Parábola')}</p></section>
    <section class="tarjeta"><h2>Último estado de los temas estudiados</h2>${ult.length ? barras(estados) : vacio('—')}</section>
    <section class="tarjeta"><h2>Errores por causa (total)</h2>${errTipo.length ? barras(errTipo) : vacio('—')}<p class="chico">Activos: ${errores.filter((x) => x.estado !== 'superado').length} · superados: ${errores.filter((x) => x.estado === 'superado').length}</p></section>
    <section class="tarjeta"><h2>Dudas por dirección</h2>${dudas.length ? barras(Object.keys(CAT_DUDA).map((k) => ({ l: CAT_DUDA[k], v: dudas.filter((d) => d.categoria === k).length }))) : vacio('—')}<p class="chico">Resueltas: ${dudas.filter((d) => d.estado === 'resuelta').length}/${dudas.length}</p></section>
    <section class="tarjeta ancha"><h2>Adherencia (14 días)</h2>
      <div class="tabla-scroll"><table class="tabla compacta"><thead><tr><th>Día</th>${adher.map((x) => `<th>${parseF(x.d).getDate()}</th>`).join('')}</tr></thead><tbody>
        <tr><td>Bloques</td>${adher.map((x) => `<td class="${x.plan ? (x.b >= x.plan ? 'c-verde' : x.b ? 'c-naranja' : 'c-rojo') : ''}">${x.b}${x.plan ? '/' + x.plan : ''}</td>`).join('')}</tr>
        <tr><td>Sueño</td>${adher.map((x) => `<td class="${x.sueno != null ? (x.sueno <= 6 ? 'c-rojo' : x.sueno < c.suenoMin ? 'c-naranja' : '') : ''}">${x.sueno ?? ''}</td>`).join('')}</tr>
        <tr><td>Lluvia fina</td>${adher.map((x) => `<td>${x.lluvia ? '✓' : ''}</td>`).join('')}</tr>
      </tbody></table></div></section>
    <section class="tarjeta"><h2>Temas en riesgo</h2>${riesgo.length ? `<ul class="lista">${riesgo.map(({ t, e }) => `<li><a href="#/tema/${t.id}">${esc(nombreTemaLargo(t))}</a> ${chipPct(e.ultimoPct)} <small>${e.dias > e.intervalo * 2 ? 'sin repasar ' + e.dias + ' d' : 'rojo repetido'}</small></li>`).join('')}</ul>` : vacio('Ninguno.')}</section>
  </div>`;
}

// ====================== IA ======================
export function vistaIA(pid, temaId) {
  const p = promptPorId(pid) || null;
  const modo = db.config.modoPrompt; const g = gistCfg();
  return `<h1>IA: prompts e intercambio</h1>
  <p class="sub">La app no llama a ninguna IA: prepara el contexto, tú lo pegas. La IA responde y, si genera tarjetas, errores, respuestas o un plan, lo importas aquí. Úsala con tiempo límite.</p>
  <div class="ia">
    <nav class="ia-lista">${GRUPOS.map((gr) => `<h4>${esc(gr)}</h4>${PROMPTS.filter((x) => x.grupo === gr).map((x) => `<a class="${x.id === pid ? 'activo' : ''}" href="#/ia/${x.id}/${temaId || ''}">${esc(x.titulo)}</a>`).join('')}`).join('')}</nav>
    <div class="ia-panel">
    ${p ? `<section class="tarjeta">
      <h2>${esc(p.titulo)}</h2><p class="chico">Para: <b>${esc(p.para)}</b> · ${esc(p.cuando)}</p>
      <form data-form="prompt" data-vivo class="pila">
        <input type="hidden" name="pid" value="${p.id}">
        <fieldset class="fila"><legend>Contexto</legend>
          <label class="radio"><input type="radio" name="modo" value="datos" ${modo !== 'gist' ? 'checked' : ''}> Incluir mis datos en el texto (Claude web, Gemini, NotebookLM)</label>
          <label class="radio"><input type="radio" name="modo" value="gist" ${modo === 'gist' ? 'checked' : ''} ${g.id ? '' : 'disabled'}> Que Claude Code lea el gist${g.id ? '' : ' (configura el gist)'}</label>
        </fieldset>
        ${p.tema ? `<label>Tema${selTemas(temaId, '— elige —')}</label>` : ''}
        ${(p.campos || []).map((f) => `<label>${esc(f.l)}${f.sel ? `<select name="${f.k}">${opciones(f.sel, '', '—')}</select>` : f.area ? `<textarea name="${f.k}" rows="4" placeholder="${esc(f.ph || '')}"></textarea>` : `<input name="${f.k}" placeholder="${esc(f.ph || '')}">`}</label>`).join('')}
        <label>Prompt (puedes editarlo antes de copiar)<textarea id="prompt-salida" rows="14" class="mono"></textarea></label>
        <div class="fila"><button type="button" class="btn prim" data-act="copiarPrompt">Copiar</button><button type="button" class="btn" data-act="copiarPrompt" data-timer="1">Copiar + temporizador IA ${db.config.iaMin} min</button></div>
      </form></section>` : `<section class="tarjeta"><p>Elige un prompt de la lista. Cada uno corresponde a un momento del método.</p></section>`}

    <section class="tarjeta">
      <h2>Importar respuesta de la IA</h2>
      <form data-form="importarIA" class="pila">
        <textarea name="texto" rows="5" class="mono" placeholder="Pega aquí la respuesta completa o solo el bloque \`\`\`json"></textarea>
        <button class="btn prim">Revisar e importar</button>
      </form>
      ${inboxCard()}
    </section>

    <section class="tarjeta">
      <h2>Claude Code</h2>
      ${g.id ? `<p>Comandos que Claude Code puede usar (o pégale el prompt «Instrucción general»):</p>
      <pre class="mono">gh gist view ${g.id} -f ${ARCH.resumen}
gh gist view ${g.id} -f ${ARCH.datos}
gh gist view ${g.id} -f ${ARCH.notas}</pre>
      <p class="chico">Claude Code escribe recomendaciones en <code>${ARCH.notas}</code> (se muestran en «Hoy») y elementos importables en <code>${ARCH.inbox}</code> (aparecen como aviso para importar).</p>
      <button class="btn chico" data-act="copiarTexto" data-t="gh gist view ${g.id} -f ${ARCH.resumen}">Copiar comando</button>` : `<p>Configura un gist en <a href="#/ajustes">Ajustes</a> para que Claude Code lea y escriba en tu sistema.</p>`}
    </section>

    <section class="tarjeta">
      <h2>Exportar</h2>
      <div class="fila"><button class="btn" data-act="copiarResumen">Copiar resumen (Markdown)</button><button class="btn" data-act="descargarJSON">Descargar JSON</button><a class="btn" href="metodo.md" target="_blank">metodo.md</a></div>
      <p class="chico">El resumen sirve como fuente en NotebookLM o para pegar en cualquier chat.</p>
    </section>
    ${syncInfo.notas ? `<section class="tarjeta nota-ia"><h2>${ARCH.notas}</h2>${md(syncInfo.notas)}</section>` : ''}
    </div>
  </div>`;
}

export function generarPromptActual() {
  const f = document.querySelector('form[data-form="prompt"]'); if (!f) return;
  const o = leerForm(f); const p = promptPorId(o.pid);
  const out = document.getElementById('prompt-salida');
  try { out.value = p.gen(o); } catch (e) { out.value = 'Error generando: ' + e.message; }
}

// ====================== GUÍA ======================
const URL_VIDEO = 'https://www.youtube.com/watch?v=Kw01Wvaf1Zs';
let guiaHTML = null;
export function vistaGuia(ancla) {
  if (guiaHTML == null) {
    fetch('metodo.md').then((r) => (r.ok ? r.text() : Promise.reject(r.status))).then((t) => { guiaHTML = md(t); rr(); }).catch(() => { guiaHTML = '<p class="aviso">No se pudo cargar metodo.md (¿abres la app con file://? usa un servidor o GitHub Pages).</p>'; rr(); });
    return '<p>Cargando guía…</p>';
  }
  setTimeout(() => { if (ancla) document.getElementById('g-' + ancla)?.scrollIntoView({ block: 'start' }); }, 0);
  const tmp = document.createElement('div'); tmp.innerHTML = guiaHTML;
  const toc = [...tmp.querySelectorAll('h2[id],h3[id]')].map((h) => `<a class="toc-${h.tagName.toLowerCase()}" href="#/guia/${h.id.slice(2)}">${h.textContent}</a>`).join('');
  const tr = db.config.transcripcion;
  const fuente = `<div class="fila fuente"><a class="btn" href="${URL_VIDEO}" target="_blank" rel="noopener">▶ Ver el video</a>
    <button class="btn" data-act="${tr ? 'copiarTranscripcion' : 'editarTranscripcion'}">${tr ? 'Copiar transcripción' : 'Pegar transcripción'}</button>
    ${tr ? '<button class="btn texto" data-act="editarTranscripcion">Cambiar</button>' : ''}
    ${q('La transcripción no viaja con la app (el repositorio es público): la pegas una vez y se guarda con tus datos (en tu gist secreto si lo tienes configurado). Así puedes copiarla entera para dársela a una IA.')}</div>`;
  return `${fuente}<div class="guia"><nav class="toc"><input type="search" id="buscar-guia" placeholder="Buscar en la guía…">${toc}</nav><article class="md" id="guia-art">${guiaHTML}</article></div>`;
}

// Qué configura cada campo. «Video:» = lo que dice el video; el resto es cómo lo usa la app.
const AYUDA_CFG = {
  perfil: 'Solo para la IA: se pega al principio de cada prompt para que adapte las explicaciones a lo que ya sabes. No cambia nada más.',
  bloqueMin: 'Duración de cada bloque de estudio en Sesión. También sirve para calcular cuántos bloques caben en tu semana (Plan). Video: 50 min al principio; 90 solo si ya eres capaz.',
  descansoMin: 'Descanso entre bloques: Sesión lo cuenta y te avisa al acabar. Video: 10 min tras un bloque de 50; 15 tras uno de 90.',
  primingMin: 'Primera fase del estudio nuevo: ojear el tema (títulos, esquemas, preguntas) antes de leerlo. Video: unos 5 min de calentamiento.',
  reconstruccionMin: 'Última fase del bloque de estudio nuevo: recorrer tu mapa y explicar cada palabra sin mirar. El video dice «unos minutos» al final de cada bloque; los 5 min son una estimación mía. Si acabas antes, pulsa «Ya terminé».',
  recorridoCaras: 'Durante el estudio nuevo, cada X caras la app te sugiere una mini pausa: mirar solo tu mapa y explicar en voz alta lo que llevas, sin mirar el libro. Cuenta las caras que marcas con «+1 cara»; si no las marcas, las estima con tu ritmo y el tiempo que llevas. 0 = no sugerir. Video: «cuando llevemos varias páginas» haz una mini pausa para recordar lo estudiado apoyándote en el mapa (lo dice para temas de desarrollo de 6-10 páginas). No da número: las 3 caras son una estimación mía.',
  ritmo: 'Caras por hora que intentas cubrir. Sesión te propone cuántas caras hacer en el bloque y te marca si vas lento; Plan lo usa para estimar cuántos bloques lleva un tema. Video: unas 5 caras/h en temas densos o al empezar; 7-10 si ya dominas la técnica.',
  horasSemana: 'Horas que puedes estudiar a la semana (es tu realidad, no viene del video). Plan las divide entre bloque + descanso para saber cuántos bloques tienes. En Plan puedes cambiarlo para una semana concreta.',
  bloquesPorRepaso: 'Cuántos bloques te lleva repasar un tema. Solo se usa en Plan para decirte cuántos repasos caben en la semana. El video no da cifra: pon lo que tardes tú.',
  bloquesSimulacro: 'Cuántos bloques ocupa un simulacro (examen de práctica completo, con el formato y la duración del real). Plan lo resta de tu semana si marcas «Simulacro». Pon la duración de tu examen.',
  umbralNaranja: 'Por debajo de este % la celda del tracker sale roja; desde este %, naranja. Video: naranja ≈ 50 %.',
  umbralVerde: 'Desde este % la celda del tracker sale verde. Video: verde = 70 % o más.',
  lluviaMin: 'Duración de la sesión diaria de lluvia fina (repasar tarjetas de datos). Video: 10-20 min al día.',
  dudasMin: 'Duración de la sesión «Resolver dudas», que haces al terminar de estudiar. Video: 20-30 min.',
  atascoMin: 'Si pulsas «Me atasqué» mientras estudias, a los X minutos suena un aviso para que anotes la duda y sigas. Video: no te atasques más de 5 min.',
  iaMin: 'Cuenta atrás que arranca al pulsar «Copiar + temporizador IA», para no pasar demasiado rato con la IA. Video: con la IA debe ser fluido y rápido, sin pasar horas; los minutos son una estimación mía.',
  intentoMin: 'En la sesión de Problemas, tiempo para intentar cada problema antes de mirar la solución (se puede cambiar en cada problema). Video: 10, 15 o 20 min según el tipo de problema.',
  suenoMin: 'Horas de sueño que consideras suficientes. Se compara con el sueño que anotas en Hoy (pilar adherencia): por debajo sale naranja; 6 h o menos, rojo. Video: dormir 6 h o menos es muy contraproducente.',
  urlApp: 'Dirección de esta app. Los prompts la usan para enlazar el método (metodo.md) y que la IA pueda leerlo. Normalmente no hay que tocarla.',
  modoPrompt: '«Incluir datos»: el prompt lleva tus datos copiados dentro; sirve para cualquier IA. «Claude Code lee el gist»: el prompt lleva los comandos para que Claude Code lea tu gist (más corto; necesita gh instalado).',
};
const AYUDA_ASIG = {
  tipoExamen: 'Cambia cómo te propone repasar la app (recuerdo en frío por apartados, preguntas cortas, test o problemas) y si te muestra las fases de desarrollo o lo de STEM.',
  fechaExamen: 'Fecha del examen. Si no pones «Terminar temario antes de», Plan cuenta las semanas hasta aquí para calcular cuántos temas nuevos por semana necesitas.',
  fechaTemario: 'Fecha en la que quieres tener vista todo el temario por primera vez (p. ej. para dejar las últimas semanas solo para repasar). Si la pones, Plan cuenta las semanas hasta aquí en lugar de hasta el examen. Video: «semanas que faltan para el examen o para completar el temario».',
};

// ====================== AJUSTES ======================
export function vistaAjustes() {
  const c = db.config; const g = gistCfg();
  const num = (k, l, extra = '') => `<label><span>${l} ${q(AYUDA_CFG[k])}</span><input type="number" name="${k}" value="${c[k]}" ${extra}></label>`;
  return `<h1>Ajustes</h1>
  <section class="tarjeta">
    <h2>Base de datos en GitHub Gist</h2>
    <p class="chico">Tus datos viven en un gist <b>secreto</b> (no listado, pero accesible para quien tenga la URL). El token se guarda solo en este navegador. Crea un token clásico con <b>únicamente el permiso «gist»</b>: <a href="https://github.com/settings/tokens/new?scopes=gist&description=Sistema%20de%20estudio" target="_blank" rel="noopener">crear token</a>.</p>
    <form data-form="gist" class="pila">
      <label><span>Token ${q('Llave de GitHub para guardar tus datos en tu gist. Crea un token clásico con solo el permiso «gist» (enlace de arriba). Se guarda únicamente en este navegador.')}</span><input type="password" name="token" value="${esc(g.token)}" autocomplete="off" placeholder="ghp_…"></label>
      <label><span>ID del gist ${q('Identificador del gist donde viven tus datos. La primera vez déjalo vacío y pulsa «Crear gist nuevo». En otro dispositivo pega aquí el mismo ID.')}</span><input name="id" value="${esc(g.id)}" placeholder="vacío = crear uno nuevo"></label>
      <div class="fila"><button class="btn prim">Guardar y sincronizar</button><button type="button" class="btn" data-act="crearGist">Crear gist nuevo</button><button type="button" class="btn" data-act="probarToken">Probar token</button>${g.id ? `<a class="btn" href="https://gist.github.com/${esc(g.id)}" target="_blank" rel="noopener">Abrir gist</a>` : ''}</div>
    </form>
    <p>Estado: <b>${esc(syncInfo.estado)}</b>${syncInfo.ultimo ? ' · última sincronización ' + new Date(syncInfo.ultimo).toLocaleString() : ''}${syncInfo.error ? `<br><span class="mal">${esc(syncInfo.error)}</span>` : ''}</p>
    ${syncActivo() ? `<div class="fila"><button class="btn" data-act="syncAhora">Sincronizar ahora</button><button class="btn texto peligro" data-act="desconectarGist">Desconectar este dispositivo</button></div>` : ''}
    <p class="chico">Varios dispositivos: usa el mismo token (o uno por dispositivo) y el mismo ID. Los cambios se fusionan registro a registro; gana la edición más reciente.</p>
  </section>

  <form data-form="config" data-auto class="tarjeta pila">
    <h2>Método</h2>
    <label><span>Tu perfil ${q(AYUDA_CFG.perfil)}</span><input name="perfil" value="${esc(c.perfil)}" placeholder="Opositor a Hacienda, vengo de ingeniería, no sé de leyes"></label>
    <div class="fila">${num('bloqueMin', 'Bloque (min)', 'min=20 max=120')}${num('descansoMin', 'Descanso (min)', 'min=5 max=30')}${num('primingMin', 'Priming (min)', 'min=0 max=15')}${num('reconstruccionMin', 'Reconstrucción (min)', 'min=0 max=15')}${num('recorridoCaras', 'Recorrido cada (caras)', 'min=0 max=20')}</div>
    <div class="fila">${num('ritmo', 'Ritmo objetivo (caras/h)', 'min=1 max=20 step=0.5')}${num('horasSemana', 'Horas de estudio / semana', 'min=1 max=80')}${num('bloquesPorRepaso', 'Bloques por repaso', 'min=0.5 max=4 step=0.5')}${num('bloquesSimulacro', 'Bloques por simulacro', 'min=1 max=10')}</div>
    <div class="fila">${num('umbralNaranja', 'Naranja desde (%)', 'min=0 max=100')}${num('umbralVerde', 'Verde desde (%)', 'min=0 max=100')}</div>
    <div class="fila">${num('lluviaMin', 'Lluvia fina (min/día)', 'min=5 max=40')}${num('dudasMin', 'Resolver dudas (min)', 'min=10 max=45')}${num('atascoMin', 'Atasco máximo (min)', 'min=1 max=15')}</div>
    <div class="fila">${num('iaMin', 'Temporizador IA (min)', 'min=1 max=60')}${num('intentoMin', 'Límite por problema (min)', 'min=1 max=60')}${num('suenoMin', 'Sueño objetivo (h)', 'min=5 max=10 step=0.5')}</div>
    <label><span>URL de la app ${q(AYUDA_CFG.urlApp)}</span><input name="urlApp" value="${esc(c.urlApp || (location.protocol.startsWith('http') ? location.origin + location.pathname : ''))}"></label>
    <label><span>Modo de prompt por defecto ${q(AYUDA_CFG.modoPrompt)}</span><select name="modoPrompt">${opciones({ datos: 'Incluir datos en el texto', gist: 'Claude Code lee el gist' }, c.modoPrompt)}</select></label>
    <button type="button" class="btn texto" data-act="configDefecto">Restaurar valores por defecto</button>
  </form>

  <section class="tarjeta">
    <h2>Copia de seguridad</h2>
    <div class="fila"><button class="btn" data-act="descargarJSON">Descargar JSON</button><label class="btn">Importar JSON<input type="file" accept="application/json" data-act-cambio="importarArchivo" hidden></label></div>
    <p class="chico">Importar fusiona con lo que tienes (no borra nada).</p>
    <button class="btn texto peligro" data-act="borrarLocal">Borrar los datos de este navegador</button>
  </section>`;
}

// ====================== acciones ======================
registrar({
  iniciar(el) { if (sesionActiva()) { location.hash = '#/sesion'; return toast('Ya hay una sesión en curso.'); } iniciar(el.dataset.tipo, { temaId: el.dataset.tema }); },
  async borrar(el) { if (await preguntar('¿Borrar este elemento?', { si: 'Borrar', peligro: true })) db.del(el.dataset.col, el.dataset.id); },
  resolverDuda(el) {
    const d = db.get('dudas', el.dataset.id); const txt = (document.querySelector(`[data-guardar="dudas:${d.id}:respuesta"]`)?.value ?? d.respuesta ?? '').trim();
    if (!txt) return toast('Escribe la respuesta con tus palabras antes de marcarla resuelta.', { tipo: 'error' });
    db.put('dudas', { ...d, respuesta: txt, estado: 'resuelta', resueltaEn: hoy() });
  },
  reabrirDuda(el) { db.patch('dudas', el.dataset.id, { estado: 'abierta' }); },
  revErrLista(el) { revisarError(db.get('errores', el.dataset.id), el.dataset.ok === '1'); },
  reactivarError(el) { db.patch('errores', el.dataset.id, { estado: 'activo', aciertosSeguidos: 0 }); },
  datoATarjeta(el) { const d = db.get('datos', el.dataset.id); db.put('datos', { ...d, estado: 'tarjeta' }); window.capturar('tarjeta', { temaId: d.temaId, reverso: d.texto }); },
  moverTema(el) {
    const t = tema(el.dataset.id); const ts = temasOrdenados(t.asignaturaId); const i = ts.findIndex((x) => x.id === t.id); const j = i + +el.dataset.d;
    if (j < 0 || j >= ts.length) return;
    [ts[i], ts[j]] = [ts[j], ts[i]];
    lote(() => ts.forEach((x, k) => { if ((x.orden ?? -1) !== k) db.put('temas', { ...x, orden: k }); }));
  },
  async borrarAsig(el) {
    const ts = temasOrdenados(el.dataset.id);
    if (!(await preguntar(`¿Borrar la asignatura y sus ${ts.length} temas? Las sesiones, dudas y errores quedan sin tema.`, { si: 'Borrar', peligro: true }))) return;
    lote(() => { ts.forEach((t) => db.del('temas', t.id)); db.del('asignaturas', el.dataset.id); });
  },
  async borrarTema(el) { if (await preguntar('¿Borrar este tema?', { si: 'Borrar', peligro: true })) { db.del('temas', el.dataset.id); location.hash = '#/temario'; } },
  borrarNotaIA() { db.setConfig({ notaIA: null }); },
  async aplicarInbox() { const ib = syncInfo.inbox; aplicarImport(ib); try { await vaciarInbox(); } catch (e) { toast('Importado, pero no pude vaciar el inbox: ' + e.message, { tipo: 'error' }); } toast('Importado: ' + resumenImport(ib), { tipo: 'ok' }); rr(); },
  async descartarInbox() { try { await vaciarInbox(); rr(); } catch (e) { toast(e.message, { tipo: 'error' }); } },
  copiarPrompt(el) { const t = document.getElementById('prompt-salida')?.value || ''; copiarConAviso(t, 'Prompt copiado. Pégalo en la IA.'); if (el.dataset.timer) window.timerIA(db.config.iaMin); },
  copiarTexto(el) { copiarConAviso(el.dataset.t); },
  copiarResumen() { copiarConAviso(resumenMarkdown()); },
  copiarTranscripcion() { copiarConAviso(db.config.transcripcion, 'Transcripción del video copiada.'); },
  editarTranscripcion() {
    modal(`<h2>Transcripción del video</h2><p class="chico">Pega la transcripción completa (de YouTube: «Mostrar transcripción»). Se guarda con tus datos, no en la app pública.</p>
      <form data-form="transcripcion" class="pila"><textarea name="texto" rows="14" class="mono">${esc(db.config.transcripcion || '')}</textarea><button class="btn prim">Guardar</button></form>`);
  },
  copiarTracker() { copiarConAviso(resumenMarkdown({ corto: true }), 'Tracker copiado: compártelo con tu compañero de estudio.'); },
  descargarJSON() { descargar(`estudio-${hoy()}.json`, JSON.stringify(db.snapshot(), null, 1)); },
  async crearGist() {
    const token = document.querySelector('form[data-form="gist"] [name="token"]').value.trim();
    if (!token) return toast('Pon primero el token.', { tipo: 'error' });
    try { const g = await crearGist(token); toast('Gist creado: ' + g.id, { tipo: 'ok' }); rr(); } catch (e) { toast(e.message, { tipo: 'error', ms: 8000 }); }
  },
  async probarToken() {
    const token = document.querySelector('form[data-form="gist"] [name="token"]').value.trim();
    try { const r = await probarToken(token); toast(`OK: ${r.login}. Permisos: ${r.scopes || '(token fino)'}${r.scopes && !r.scopes.includes('gist') ? ' — ¡falta «gist»!' : ''}`, { tipo: r.scopes && !r.scopes.includes('gist') ? 'error' : 'ok', ms: 8000 }); } catch (e) { toast(e.message, { tipo: 'error' }); }
  },
  async syncAhora() { await sincronizar({ forzarSubida: true }); toast(syncInfo.error || 'Sincronizado.', { tipo: syncInfo.error ? 'error' : 'ok' }); rr(); },
  async desconectarGist() { if (await preguntar('¿Quitar el token y el ID de este navegador? Los datos locales se quedan.')) { setGistCfg({ token: '', id: '' }); rr(); } },
  async configDefecto() { if (await preguntar('¿Restaurar los ajustes del método por defecto?')) { const { perfil, urlApp } = db.config; db.setConfig({ ...CONFIG_DEF, perfil, urlApp }); } },
  async borrarLocal() { if (await preguntar('¿Borrar todos los datos de este navegador? Si tienes gist, se volverán a descargar al sincronizar.', { si: 'Borrar', peligro: true })) { localStorage.clear(); location.reload(); } },
});

registrarForm({
  checkin(o) { db.put('checkins', { ...(db.get('checkins', hoy()) || {}), id: hoy(), sueno: o.sueno, bloquesPlan: o.bloquesPlan }); },
  asignatura(o, form) {
    if (!o.nombre) return;
    const prev = o.id ? db.get('asignaturas', o.id) : {};
    db.put('asignaturas', { ...prev, ...o, id: o.id || undefined });
    if (!o.id) form.reset();
  },
  temasLote(o) {
    const lineas = o.lineas.split('\n').map((l) => l.trim()).filter(Boolean);
    const base = temasOrdenados(o.asignaturaId).length;
    lote(() => lineas.forEach((l, i) => {
      const p = l.split('|').map((x) => x.trim());
      let bloque = '', titulo = l, paginas = null;
      if (p.length === 2) { titulo = p[0]; paginas = parseInt(p[1]) || null; }
      if (p.length >= 3) { bloque = p[0]; titulo = p[1]; paginas = parseInt(p[2]) || null; }
      db.put('temas', { asignaturaId: o.asignaturaId, bloque, titulo, paginas, orden: base + i });
    }));
    toast(`${lineas.length} tema(s) añadidos.`, { tipo: 'ok' });
  },
  tema(o) { const t = tema(o.id); db.put('temas', { ...t, ...o, fase: o.fase != null ? +o.fase : t.fase }); },
  causas(o) { db.patch('temas', o.id, { causas: o.causas || [] }); },
  backfill(o) {
    const t = tema(o.temaId);
    if (o.que === 'primera') db.put('temas', { ...t, primeraFecha: o.fecha, comprension: o.pct });
    else db.put('sesiones', { fecha: o.fecha, tipo: 'repaso', temaId: o.temaId, pct: o.pct, minutos: 0, modo: tipoExamenTema(t), notas: 'registrado a mano' });
    toast('Registrado.', { tipo: 'ok' });
  },
  semana(o) {
    const prev = db.get('semanas', o.id) || {};
    const check = {}; for (const k of Object.keys(o)) if (k.startsWith('ck_')) check[k.slice(3)] = o[k];
    db.put('semanas', { ...prev, id: o.id, nuevos: o.nuevos || [], repasos: o.repasos || [], simulacro: o.simulacro, bloquesDisponibles: o.bloquesDisponibles, nota: o.nota, check });
  },
  transcripcion(o) { db.setConfig({ transcripcion: o.texto }); cerrarModal(); toast(o.texto ? 'Transcripción guardada.' : 'Transcripción borrada.', { tipo: 'ok' }); },
  config(o) {
    db.setConfig(o);
  },
  async gist(o) {
    setGistCfg({ token: o.token, id: o.id });
    if (!o.id) return toast('Sin ID: pulsa «Crear gist nuevo» o pega el ID de uno existente.');
    await sincronizar(); toast(syncInfo.error || 'Conectado y sincronizado.', { tipo: syncInfo.error ? 'error' : 'ok', ms: 6000 }); rr();
  },
  importarIA(o) {
    let obj; try { obj = extraerJSON(o.texto); } catch (e) { return toast('No pude leer el JSON: ' + e.message, { tipo: 'error', ms: 6000 }); }
    const res = resumenImport(obj);
    modal(`<h3>Importar</h3><p>Se importará: <b>${esc(res)}</b>.</p>${obj.tarjetas?.length ? `<ul class="lista chico">${obj.tarjetas.slice(0, 8).map((k) => `<li>${esc(k.frente)} → ${esc(k.reverso)}</li>`).join('')}${obj.tarjetas.length > 8 ? '<li>…</li>' : ''}</ul>` : ''}<div class="fila fin"><button class="btn" data-act="cerrarModal">Cancelar</button><button class="btn prim" id="ok-imp">Importar</button></div>`, {
      onMount: (m) => { m.querySelector('#ok-imp').onclick = () => { aplicarImport(obj); cerrarModal(); toast('Importado: ' + res, { tipo: 'ok' }); }; },
    });
  },
});

export async function importarArchivo(input) {
  const f = input.files[0]; if (!f) return;
  try { const o = JSON.parse(await f.text()); db.fusionar(o); toast('Copia importada y fusionada.', { tipo: 'ok' }); } catch (e) { toast('Archivo no válido: ' + e.message, { tipo: 'error' }); }
}

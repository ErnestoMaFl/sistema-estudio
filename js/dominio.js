// Reglas del método: tracker, repetición espaciada adaptativa, números del plan, tarjetas y resumen para IA.
import { db, hoy, diasEntre, sumaDias, semanaId, lunes, round, avg, sum, fCorta } from './core.js';

export const TIPOS_EXAMEN = {
  desarrollo: 'Desarrollo (tema completo)',
  cortas: 'Preguntas cortas',
  test: 'Tipo test',
  stem: 'Problemas (STEM)',
  oral: 'Oral',
};
export const MODOS_REPASO = {
  desarrollo: ['oral', 'Recuerdo en voz alta + mapa garabateado'],
  redaccion: ['redaccion', 'Redacción a mano del tema'],
  cortas: ['cortas', 'Preguntas cortas en frío'],
  test: ['test', 'Banco de preguntas tipo test'],
  stem: ['stem', 'Problemas representativos en frío'],
  oral: ['oral', 'Recuerdo en voz alta'],
};
export const CAT_DUDA = {
  sintaxis: 'Sintaxis densa',
  estructura: 'Estructura del tema',
  concepto: 'Concepto central',
  vocabulario: 'Vocabulario',
  hueco: 'Hueco previo (gap)',
};
export const TIPO_FALLO = {
  comprension: 'Comprensión',
  formula: 'Fórmulas / recursos',
  planteamiento: 'Planteamiento',
  calculo: 'Cálculo',
  olvido: 'Olvido / laguna',
  confusion: 'Confusión entre parecidos',
  literalidad: 'Literalidad / forma',
};
export const CAUSAS = {
  datos: { n: 'Muchos datos que memorizar', e: 'No los memorices ahora: captúralos (dato — página) y al terminar el tema llévalos a NotebookLM (preguntas y respuestas, test con distractores). Los que se resistan → tarjetas + lluvia fina.', p: 'notebooklm' },
  densas: { n: 'Frases densas / lenguaje técnico o legislativo', e: 'Lectura en dos pasos: 1) tema central y estructura de 1-3 párrafos (qué temas se tocan, no qué se dice); 2) relee rápido y rellena huecos con 1-3 palabras evocadoras. Separa cuerpo principal y subordinadas. Si vienes de otro campo: priming asistido por IA.', p: 'priming' },
  razonamiento: { n: 'Razonamiento / hilo complicado', e: 'Papel y lápiz acompañando el razonamiento + autoexplicación en voz alta. En STEM: demostraciones en paralelo y la IA como tutor cuando te atasques.', p: 'tutor' },
  paralelismos: { n: 'Estructura con paralelismos (parecidos pero distintos)', e: 'Tabla sinóptica: elementos comunes y diferencias de un vistazo; luego estudia con esa estructura clara.', p: 'sinoptica' },
  hueco: { n: 'Hueco previo de conocimiento', e: 'Estructura mínima viable: solo cubre el hueco si te impide estudiar el tema. Si es limitante: pausa con tiempo límite (puede ser con IA). Si no: anótalo y resuélvelo al final de la sesión.', p: 'hueco' },
};
export const DESCANSOS = [
  'Mirar una pared en blanco o un punto fijo',
  'Meditar / mindfulness',
  'Estiramientos o rutina de movilidad',
  'Pasear sin auriculares',
  'Ir por agua o café, en silencio',
  'Ojos cerrados, respiración lenta',
];
// Teoría de la repetición espaciada tal como la cita el video (1-2 d, 4-5 d, 1 semana, 2 semanas, 1 mes).
// No es configurable: es solo uno de los tres ingredientes para que TÚ elijas los repasos de la semana.
export const INTERVALOS_TEORIA = [2, 5, 7, 14, 30];
export const FASES_DES = ['Estructura', 'Comprensión oral', 'Redacción y forma', 'Datos'];

export function color(pct) {
  if (pct == null || pct === '') return 'gris';
  const c = db.config;
  return pct >= c.umbralVerde ? 'verde' : pct >= c.umbralNaranja ? 'naranja' : 'rojo';
}
export const etiquetaColor = { verde: 'Bien', naranja: 'Regular', rojo: 'Mal', gris: 'Sin dato' };

export const asignatura = (id) => db.get('asignaturas', id);
export const tema = (id) => db.get('temas', id);
export const nombreTema = (t) => (t ? `${t.titulo}` : '(tema borrado)');
export function nombreTemaLargo(t) {
  if (!t) return '(tema borrado)';
  const a = asignatura(t.asignaturaId);
  return `${a ? a.nombre + ' · ' : ''}${t.bloque ? t.bloque + ' · ' : ''}${t.titulo}`;
}
export function tipoExamenTema(t) { return asignatura(t?.asignaturaId)?.tipoExamen || 'desarrollo'; }

export function temasOrdenados(asigId) {
  const asigs = db.all('asignaturas');
  const ord = new Map(asigs.map((a, i) => [a.id, i]));
  return db.where('temas', (t) => !asigId || t.asignaturaId === asigId)
    .sort((a, b) => (ord.get(a.asignaturaId) ?? 99) - (ord.get(b.asignaturaId) ?? 99) || (a.orden ?? 0) - (b.orden ?? 0));
}

export const sesionesTema = (id) => db.where('sesiones', (s) => s.temaId === id).sort((a, b) => (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')));

// Estado derivado de un tema según sus sesiones.
export function estadoTema(t) {
  const ses = sesionesTema(t.id);
  const nuevas = ses.filter((s) => s.tipo === 'nuevo');
  const repasos = ses.filter((s) => s.tipo === 'repaso' && s.pct != null);
  const paginasHechas = sum(nuevas.map((s) => s.paginas));
  const primera = t.primeraFecha || null;
  const ultimoRep = repasos[repasos.length - 1];
  const ultimaFecha = ultimoRep?.fecha || primera;
  const ultimoPct = ultimoRep ? ultimoRep.pct : (primera ? t.comprension ?? null : null);
  const ints = INTERVALOS_TEORIA;
  const nRep = repasos.length;
  const intervalo = ints[Math.min(nRep, ints.length - 1)];
  const proximo = ultimaFecha ? sumaDias(ultimaFecha, intervalo) : null;
  const dias = ultimaFecha ? diasEntre(ultimaFecha, hoy()) : null;
  const estado = primera ? 'estudiado' : nuevas.length ? 'en curso' : 'pendiente';
  const minutos = sum(ses.map((s) => s.minutos));
  return { ses, nuevas, repasos, paginasHechas, primera, ultimaFecha, ultimoPct, nRep, intervalo, proximo, dias, estado, minutos };
}

// Temas que ya puedes combinar en un problema intercalado: los estudiados (o en curso) de la misma asignatura.
// Sin tema de referencia, los de todas las asignaturas STEM.
export function temasIntercalables(temaId) {
  const ref = tema(temaId);
  const ts = ref ? temasOrdenados(ref.asignaturaId) : temasOrdenados().filter((t) => tipoExamenTema(t) === 'stem');
  return ts.filter((t) => t.id === temaId || estadoTema(t).estado !== 'pendiente');
}

// Problemas de un tema, incluidos los intercalados en los que participó.
export const problemasDeTema = (id) => db.where('problemas', (p) => !id || p.temaId === id || (p.temas || []).includes(id));

// Repetición espaciada adaptativa: tres ingredientes, la decisión final es del estudiante.
export function candidatosRepaso(asigId) {
  const est = temasOrdenados(asigId).map((t) => ({ t, e: estadoTema(t) })).filter(({ e }) => e.primera);
  const maxRep = Math.max(1, ...est.map(({ e }) => e.nRep));
  return est.map(({ t, e }) => {
    const teoria = e.dias / e.intervalo; // ≥1 = toca por teoría
    const peor = e.ultimoPct == null ? 50 : 100 - e.ultimoPct;
    const menos = 1 - e.nRep / maxRep;
    const score = round(Math.min(teoria, 3) * 1.0 + (peor / 100) * 1.5 + menos * 0.8, 2);
    const razones = [];
    if (teoria >= 1) razones.push(`${e.dias} d sin repasar`);
    if (e.ultimoPct != null && e.ultimoPct < db.config.umbralVerde) razones.push(`último ${e.ultimoPct}%`);
    if (menos > 0.5) razones.push(`${e.nRep} repaso${e.nRep === 1 ? '' : 's'}`);
    return { t, e, teoria: round(teoria, 2), peor, menos: round(menos, 2), score, razones };
  }).sort((a, b) => b.score - a.score);
}

// Hacer números: semanas, temas y capacidad semanal.
// Semanas = hasta la fecha «terminar temario» de cada asignatura o, si no hay, hasta su examen.
export function numerosPlan(asigId) {
  const c = db.config;
  const asigs = asigId ? [asignatura(asigId)].filter(Boolean) : db.all('asignaturas');
  const porAsig = asigs.map((a) => {
    const limite = a.fechaTemario || a.fechaExamen || null;
    const dias = limite ? diasEntre(hoy(), limite) : null;
    const sem = dias != null ? Math.max(0, Math.ceil(dias / 7)) : null;
    const pend = temasOrdenados(a.id).filter((t) => !estadoTema(t).primera);
    return { a, limite, porTemario: !!a.fechaTemario, semanas: sem, pendientes: pend.length, ritmo: sem ? pend.length / sem : null };
  });
  const fechas = asigs.map((a) => a.fechaExamen).filter(Boolean).sort();
  const examen = fechas[0] || null;
  const diasExamen = examen ? diasEntre(hoy(), examen) : null;
  const conSemanas = porAsig.filter((x) => x.semanas != null);
  const semanas = conSemanas.length ? Math.min(...conSemanas.map((x) => x.semanas)) : null;
  const temas = temasOrdenados(asigId);
  const est = temas.map((t) => ({ t, e: estadoTema(t) }));
  const pendientes = est.filter((x) => !x.e.primera);
  const ritmoTemas = porAsig.some((x) => x.ritmo != null) ? sum(porAsig.map((x) => x.ritmo || 0)) : null;
  const minBloque = c.bloqueMin;
  const bloquesSemana = Math.floor((c.horasSemana * 60) / (c.bloqueMin + c.descansoMin));
  const pagsMedia = avg(temas.map((t) => +t.paginas).filter(Boolean)) || 20;
  const bloquesPorTema = (p) => Math.max(1, Math.ceil(((+p || pagsMedia) - 0) / c.ritmo / (minBloque / 60)));
  return { examen, diasExamen, semanas, porAsig, total: temas.length, estudiados: est.length - pendientes.length, pendientes, ritmoTemas, bloquesSemana, bloquesPorTema, pagsMedia };
}

export function capacidadSemana(sem) {
  const c = db.config; const n = numerosPlan();
  const disp = sem?.bloquesDisponibles || n.bloquesSemana;
  const bNuevos = sum((sem?.nuevos || []).map((id) => { const t = tema(id); if (!t) return 0; const e = estadoTema(t); return n.bloquesPorTema(Math.max(1, (+t.paginas || n.pagsMedia) - e.paginasHechas)); }));
  const bSim = sem?.simulacro ? c.bloquesSimulacro : 0;
  const bRep = (sem?.repasos || []).length * c.bloquesPorRepaso;
  const libres = disp - bNuevos - bSim - bRep;
  return { disp, bNuevos, bSim, bRep, libres, repasosQueCaben: Math.max(0, Math.floor((disp - bNuevos - bSim) / c.bloquesPorRepaso)) };
}

export const semana = (id = semanaId()) => db.get('semanas', id);

// Tarjetas: cajas de Leitner para la lluvia fina.
const CAJAS = [1, 2, 4, 8, 16, 32];
export const tarjetasPendientes = () => db.where('tarjetas', (k) => !k.proxima || k.proxima <= hoy());
export function calificarTarjeta(k, bien) {
  const caja = bien ? Math.min((k.caja || 1) + 1, CAJAS.length) : 1;
  return db.put('tarjetas', { ...k, caja, proxima: sumaDias(hoy(), CAJAS[caja - 1]), aciertos: (k.aciertos || 0) + (bien ? 1 : 0), fallos: (k.fallos || 0) + (bien ? 0 : 1), ultima: hoy() });
}

// Documento de errores: doble frecuencia para lo que se repite.
export const erroresActivos = (temaId) => db.where('errores', (x) => x.estado !== 'superado' && (!temaId || x.temaId === temaId));
export function revisarError(x, bien) {
  const seguidos = bien ? (x.aciertosSeguidos || 0) + 1 : 0;
  return db.put('errores', { ...x, aciertosSeguidos: seguidos, veces: (x.veces || 1) + (bien ? 0 : 1), ultimaRevision: hoy(), estado: seguidos >= 2 ? 'superado' : 'activo' });
}
// «Un día a la semana», el que tú elijas: basta saber si ya hiciste la revisión esta semana.
export const revisionErroresHecha = () => db.all('sesiones').some((s) => s.tipo === 'errores' && s.fecha >= lunes());
export const erroresPorRevisarSemana = () => erroresActivos().filter((x) => !x.ultimaRevision || x.ultimaRevision < lunes());

// Pilares de la motivación (progreso, adherencia, claridad).
export function pilares() {
  const c = db.config; const sid = semanaId(); const sem = semana(sid); const lun = lunes();
  const sesSem = db.where('sesiones', (s) => s.fecha >= lun);
  const nuevosHechos = (sem?.nuevos || []).filter((id) => tema(id)?.primeraFecha >= lun).length;
  const repHechos = (sem?.repasos || []).filter((id) => sesSem.some((s) => s.temaId === id && s.tipo === 'repaso')).length;
  const plan = (sem?.nuevos?.length || 0) + (sem?.repasos?.length || 0);
  const hecho = nuevosHechos + repHechos;
  const diasSemana = Math.max(1, diasEntre(lun, hoy()) + 1);
  const progreso = { nivel: !plan ? 'gris' : hecho / plan >= Math.min(1, diasSemana / 6) * 0.8 ? 'verde' : hecho > 0 ? 'naranja' : 'rojo', txt: plan ? `${hecho}/${plan} objetivos de la semana (${nuevosHechos} temas nuevos, ${repHechos} repasos)` : 'Sin plan semanal: define temas nuevos y repasos.' };
  const ck = db.where('checkins', (x) => x.id >= sumaDias(hoy(), -6));
  const sueno = avg(ck.map((x) => +x.sueno).filter(Boolean));
  const minDia = avg([...new Set(sesSem.map((s) => s.fecha))].map((f) => sum(sesSem.filter((s) => s.fecha === f).map((s) => s.minutos))));
  const excesivo = minDia != null && minDia > 9 * 60;
  const suenoMal = sueno != null && sueno <= 6;
  const adherencia = { nivel: suenoMal || excesivo ? 'rojo' : sueno == null ? 'gris' : sueno < c.suenoMin ? 'naranja' : 'verde', txt: `${sueno != null ? 'Sueño medio ' + round(sueno, 1) + ' h' : 'Registra tu sueño'}${minDia != null ? ' · ' + round(minDia / 60, 1) + ' h estudio/día activo' : ''}${excesivo ? ' · demasiado, no es sostenible' : ''}` };
  const n = numerosPlan();
  const faltan = [];
  if (!n.examen) faltan.push('fecha de examen');
  if (!sem) faltan.push('plan de la semana');
  if (!n.total) faltan.push('temario');
  const claridad = { nivel: faltan.length === 0 ? 'verde' : faltan.length === 1 ? 'naranja' : 'rojo', txt: faltan.length ? 'Falta: ' + faltan.join(', ') : `${n.semanas} semanas · ${n.pendientes.length} temas nuevos · ritmo ${round(n.ritmoTemas, 1)} temas/semana` };
  return { progreso, adherencia, claridad };
}

// Resumen legible para IA (se escribe en resumen.md del gist y se usa en los prompts).
export function resumenMarkdown({ corto = false } = {}) {
  const c = db.config; const n = numerosPlan(); const sid = semanaId(); const sem = semana(sid);
  const L = [];
  L.push(`# Estado de mi sistema de estudio (${hoy()})`, '');
  if (c.perfil) L.push(`Perfil: ${c.perfil}`, '');
  L.push(`Config: bloques ${c.bloqueMin}+${c.descansoMin} min · ritmo objetivo ${c.ritmo} caras/h · ${c.horasSemana} h/semana (${n.bloquesSemana} bloques) · umbrales naranja ${c.umbralNaranja}% / verde ${c.umbralVerde}%`, '');
  L.push('## Números', `- Examen más próximo: ${n.examen || 'sin fecha'}${n.semanas != null ? ` (${n.semanas} semanas)` : ''}`, `- Temas: ${n.estudiados}/${n.total} estudiados (primera pasada). Pendientes: ${n.pendientes.length}. Ritmo necesario: ${n.ritmoTemas != null ? round(n.ritmoTemas, 2) + ' temas/semana' : '?'}`, '');
  for (const a of db.all('asignaturas')) {
    L.push(`## ${a.nombre} — examen: ${TIPOS_EXAMEN[a.tipoExamen] || a.tipoExamen}${a.fechaExamen ? ' el ' + a.fechaExamen : ''}${a.fechaTemario ? ' · terminar temario antes de ' + a.fechaTemario : ''}`);
    L.push('| Tema | Págs | Estado | 1ª pasada | Repasos (fecha:%) | Próximo | Dudas abiertas | Errores activos |', '|---|---|---|---|---|---|---|---|');
    for (const t of temasOrdenados(a.id)) {
      const e = estadoTema(t);
      const dudas = db.where('dudas', (d) => d.temaId === t.id && d.estado !== 'resuelta').length;
      const errs = erroresActivos(t.id).length;
      L.push(`| ${t.bloque ? t.bloque + ' / ' : ''}${t.titulo} [id:${t.id}] | ${t.paginas || '?'}${e.paginasHechas && !e.primera ? ` (${e.paginasHechas} hechas)` : ''} | ${e.estado}${a.tipoExamen === 'desarrollo' && t.fase != null ? ' · fase ' + FASES_DES[t.fase] : ''} | ${e.primera ? e.primera + (t.comprension != null ? ' (' + t.comprension + '%)' : '') : '—'} | ${e.repasos.map((r) => r.fecha.slice(5) + ':' + r.pct + '%').join(' ') || '—'} | ${e.proximo || '—'} | ${dudas} | ${errs} |`);
    }
    L.push('');
  }
  if (sem) {
    L.push(`## Plan semana ${sid}`, `- Nuevos: ${(sem.nuevos || []).map((id) => nombreTema(tema(id))).join('; ') || '—'}`, `- Repasos: ${(sem.repasos || []).map((id) => nombreTema(tema(id))).join('; ') || '—'}`, `- Simulacro: ${sem.simulacro ? 'sí' : 'no'}${sem.nota ? '\n- Nota: ' + sem.nota : ''}`, '');
  }
  if (!corto) {
    const dudas = db.where('dudas', (d) => d.estado !== 'resuelta');
    if (dudas.length) { L.push('## Dudas abiertas (brújula de la confusión)'); for (const d of dudas) L.push(`- [${CAT_DUDA[d.categoria] || d.categoria}${d.limitante ? ', LIMITANTE' : ''}] ${nombreTema(tema(d.temaId))}: ${d.texto} [id:${d.id}]`); L.push(''); }
    const errs = erroresActivos();
    if (errs.length) { L.push('## Documento de errores (activos)'); for (const x of errs) L.push(`- [${TIPO_FALLO[x.tipo] || x.tipo || '?'} · ${x.veces || 1}×] ${nombreTema(tema(x.temaId))}: ${x.texto}${x.correccion ? ' → corrección: ' + x.correccion : ''}`); L.push(''); }
    const probs = db.all('problemas');
    if (probs.length) {
      const porTipo = {}; probs.filter((p) => p.resultado !== 'resuelto').forEach((p) => { porTipo[p.tipoFallo || '?'] = (porTipo[p.tipoFallo || '?'] || 0) + 1; });
      L.push('## Problemas (fracaso productivo)', `- Intentos: ${probs.length}; resueltos sin ayuda: ${probs.filter((p) => p.resultado === 'resuelto').length}`, `- Fallos por tipo: ${Object.entries(porTipo).map(([k, v]) => (TIPO_FALLO[k] || k) + ' ' + v).join(', ') || '—'}`, '');
    }
    const ult = db.all('sesiones').sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 15);
    if (ult.length) { L.push('## Últimas sesiones'); for (const s of ult) L.push(`- ${s.fecha} ${s.tipo} ${s.minutos || 0} min · ${nombreTema(tema(s.temaId)) || ''}${s.paginas ? ' · ' + s.paginas + ' caras' : ''}${s.pct != null ? ' · ' + s.pct + '%' : ''}${s.notas ? ' · ' + s.notas : ''}`); L.push(''); }
    const ck = db.all('checkins').sort((a, b) => b.id.localeCompare(a.id)).slice(0, 7);
    if (ck.length) L.push('## Sueño últimos días', ck.map((x) => `${x.id}: ${x.sueno ?? '?'} h`).join(' · '), '');
  }
  return L.join('\n');
}

export const fechaRel = (f) => { if (!f) return '—'; const d = diasEntre(hoy(), f); return d === 0 ? 'hoy' : d === 1 ? 'mañana' : d === -1 ? 'ayer' : d > 0 ? `en ${d} d` : `hace ${-d} d`; };
export { fCorta };

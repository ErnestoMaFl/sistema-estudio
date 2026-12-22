// Biblioteca de prompts: la app prepara el contexto, tú lo pegas en Claude / Claude Code / Gemini / NotebookLM.
import { db, gistCfg, ARCH, semanaId } from './core.js';
import { tema, asignatura, nombreTemaLargo, estadoTema, temasIntercalables, problemasDeTema, candidatosRepaso, numerosPlan, capacidadSemana, semana, resumenMarkdown, erroresActivos, CAT_DUDA, TIPO_FALLO, TIPOS_EXAMEN, FASES_DES } from './dominio.js';

export const IMPORT_SPEC = `Si procede, termina con UN solo bloque \`\`\`json que yo pegaré en mi app (IA → Importar), con este formato (incluye solo las claves que uses y usa los ids que aparecen como [id:...]):
{"tipo":"estudio-import",
 "tarjetas":[{"temaId":"...","frente":"pregunta","reverso":"respuesta","pista":"mnemotecnia/codificación opcional","clase":"pregunta|dato|literal"}],
 "respuestasDudas":[{"id":"<id duda>","respuesta":"..."}],
 "errores":[{"temaId":"...","texto":"...","tipo":"comprension|formula|planteamiento|calculo|olvido|confusion|literalidad"}],
 "secciones":[{"temaId":"...","lista":["Apartado 1","Apartado 2"]}],
 "plan":{"semana":"AAAA-Www","nuevos":["<temaId>"],"repasos":["<temaId>"],"simulacro":false,"nota":"..."},
 "nota":"mensaje breve que quieras que vea en la app"}`;

function contexto(modo, { corto = true } = {}) {
  const g = gistCfg();
  if (modo === 'gist' && g.id) {
    return `Contexto: mi sistema de estudio vive en un GitHub Gist (id ${g.id}). Léelo tú mismo:
- \`gh gist view ${g.id} -f ${ARCH.resumen}\` (resumen legible: tracker, plan, dudas, errores)
- \`gh gist view ${g.id} -f ${ARCH.datos}\` (JSON completo si necesitas detalle; NO lo edites)
Si quieres dejarme recomendaciones persistentes, escríbelas en ${ARCH.notas} del gist; si quieres que importe elementos, escribe el JSON de importación en ${ARCH.inbox}. Ejemplo:
\`gh api --method PATCH /gists/${g.id} --input cuerpo.json\` con cuerpo.json = {"files":{"${ARCH.notas}":{"content":"..."}}}`;
  }
  return `Contexto (exportado de mi app de estudio):\n\n${resumenMarkdown({ corto })}`;
}

const metodo = () => {
  const u = db.config.urlApp;
  return `Sigo este método: estudio activo (lectura + autoexplicación en voz alta + mapa de palabras evocadoras), ritmo 5-10 caras/h aceptando ~60% de comprensión en la primera pasada, repasos con recuerdo en frío adaptado al tipo de examen + corrección activa solo de áreas débiles, repetición espaciada adaptativa, brújula de la confusión, captura de datos para NotebookLM y lluvia fina con tarjetas.${u ? ` Método completo: ${u.replace(/\/$/, '')}/metodo.md` : ''}`;
};
const perfil = () => (db.config.perfil ? `Mi perfil: ${db.config.perfil}.` : '');
const t = (ctx) => tema(ctx.temaId);
const nomT = (ctx) => (t(ctx) ? `${nombreTemaLargo(t(ctx))} [id:${t(ctx).id}]` : '(elige un tema)');
const tipoEx = (ctx) => TIPOS_EXAMEN[asignatura(t(ctx)?.asignaturaId)?.tipoExamen] || 'no indicado';

export const PROMPTS = [
  {
    id: 'plan', grupo: 'Planificación', titulo: 'Plan semanal (repetición espaciada adaptativa)', para: 'Claude / Claude Code',
    cuando: 'Cada semana, al abrir el tracker. Te propone repasos y temas nuevos; tú decides.',
    campos: [{ k: 'extra', l: 'Restricciones de esta semana (opcional)', ph: 'p. ej. el jueves no puedo estudiar' }],
    gen: (ctx) => {
      const n = numerosPlan(); const cap = capacidadSemana(semana());
      const cand = candidatosRepaso().slice(0, 15).map((c) => `- ${nombreTemaLargo(c.t)} [id:${c.t.id}] · último ${c.e.ultimoPct ?? '?'}% · ${c.e.nRep} repasos · ${c.razones.join(', ')}`).join('\n');
      return `${metodo()}\n${perfil()}\n\n${contexto(ctx.modo, { corto: false })}\n\nCapacidad: ${cap.disp} bloques de ${db.config.bloqueMin} min esta semana; cada repaso ≈ ${db.config.bloquesPorRepaso} bloque(s); simulacro ≈ ${db.config.bloquesSimulacro}. Ritmo necesario: ${n.ritmoTemas != null ? n.ritmoTemas.toFixed(2) : '?'} temas nuevos/semana (${n.pendientes.length} pendientes, ${n.semanas ?? '?'} semanas hasta la fecha límite más próxima).\n\nCandidatos a repaso según mi app (tiempo sin repasar + qué va peor + qué está menos trabajado):\n${cand || '(aún no hay temas estudiados)'}\n\n${ctx.extra ? 'Restricciones: ' + ctx.extra + '\n\n' : ''}Tarea: propón el plan de la semana ${semanaId()}: qué temas nuevos estudiar (en orden) y qué repasos priorizar, si cabe un simulacro, y si hay que sacrificar temas para llegar. Justifica en 1 línea cada elección con los tres ingredientes. Sé concreto y breve.\n\n${IMPORT_SPEC}`;
    },
  },
  {
    id: 'dudas3', grupo: 'Dudas', titulo: 'Resolver dudas: explicación en 3 niveles', para: 'Claude / Gemini',
    cuando: 'Al final de la sesión (20-30 min) para la brújula de la confusión. Con tiempo límite.',
    tema: true,
    gen: (ctx) => {
      const ds = db.where('dudas', (d) => d.estado !== 'resuelta' && (!ctx.temaId || d.temaId === ctx.temaId));
      return `${perfil()}\nEstoy estudiando ${ctx.temaId ? nomT(ctx) : 'varios temas'}. Te adjunto/pego el material del tema si lo necesitas.\n\nResponde cada duda en TRES niveles progresivos de profundidad: (1) idea intuitiva en 1-2 frases con un ejemplo cotidiano, (2) explicación correcta con el vocabulario del tema, (3) matices, conexiones con otros conceptos y la trampa típica de examen. Sé breve en cada nivel. No me des más de lo que pregunto.\n\nDudas (categoría según la brújula de la confusión):\n${ds.map((d) => `- [id:${d.id}] (${CAT_DUDA[d.categoria] || d.categoria}${d.limitante ? ', me bloquea' : ''}) ${d.texto}${d.temaId && !ctx.temaId ? ' — tema: ' + nombreTemaLargo(tema(d.temaId)) : ''}`).join('\n') || '(no hay dudas abiertas)'}\n\n${IMPORT_SPEC}`;
    },
  },
  {
    id: 'priming', grupo: 'Temas difíciles', titulo: 'Priming asistido (texto denso / legislativo)', para: 'Claude / Gemini / NotebookLM',
    cuando: 'Antes de estudiar un artículo o sección densa si vienes de otro campo.',
    tema: true, campos: [{ k: 'seccion', l: 'Sección / artículo (o pega el texto)', area: true }],
    gen: (ctx) => `${perfil()}\nVoy a estudiar ${nomT(ctx)} (examen: ${tipoEx(ctx)}). Antes de leerlo quiero hacer priming.\n\nDe la siguiente sección dame: 1) una explicación en 3 frases en lenguaje sencillo (qué dice, por qué es importante, para qué sirve); 2) una frase sencilla por cada apartado/subapartado. Nada más: no resumas en detalle, quiero anticipar la estructura, no sustituir la lectura.\n\nSección:\n${ctx.seccion || '(adjunto el documento)'}`,
  },
  {
    id: 'frases', grupo: 'Temas difíciles', titulo: 'Desmontar frases densas', para: 'Cualquiera',
    cuando: 'Cuando una frase te frena: separa el núcleo de las subordinadas.',
    campos: [{ k: 'texto', l: 'Frase(s) densa(s)', area: true }],
    gen: (ctx) => `${perfil()}\nDesmonta estas frases: para cada una, (a) el elemento central (sujeto + verbo + idea principal) en una línea, (b) las subordinadas/condiciones como viñetas cortas, (c) 1-3 palabras evocadoras con las que yo pueda reconstruirla. No las parafrasees enteras.\n\n${ctx.texto || ''}`,
  },
  {
    id: 'sinoptica', grupo: 'Temas difíciles', titulo: 'Tabla sinóptica (elementos parecidos)', para: 'Cualquiera',
    cuando: 'Cuando se te confunden elementos parecidos (organismos, procedimientos, teoremas…).',
    tema: true, campos: [{ k: 'elementos', l: 'Elementos a comparar', ph: 'Consejo Europeo, Consejo de la UE, Consejo de Europa' }],
    gen: (ctx) => `${perfil()}\nTema: ${nomT(ctx)}.\nHaz una tabla sinóptica de: ${ctx.elementos || '…'}.\nFilas = elementos; columnas = los criterios que mejor los distinguen (qué es, composición, funciones, ámbito, ejemplo…). Después: 3 viñetas con lo que tienen en común y 3 con las diferencias clave que suelen preguntar o confundir. Breve.`,
  },
  {
    id: 'hueco', grupo: 'Temas difíciles', titulo: 'Cubrir un hueco previo (estructura mínima viable)', para: 'Claude / Gemini',
    cuando: 'Solo si el hueco te impide seguir el tema. Pon temporizador.',
    tema: true, campos: [{ k: 'concepto', l: 'Qué me falta saber' }, { k: 'min', l: 'Minutos máximos', ph: '10' }],
    gen: (ctx) => `${perfil()}\nEstoy estudiando ${nomT(ctx)} y me bloquea no saber: ${ctx.concepto || '…'}.\nTengo ${ctx.min || 10} minutos. Dame la estructura MÍNIMA VIABLE: solo lo imprescindible para entender el tema, no un curso completo. Máximo 10 líneas, un ejemplo y una pregunta de autocomprobación al final.`,
  },
  {
    id: 'diagnostico', grupo: 'Temas difíciles', titulo: 'Diagnóstico de la dificultad de un tema', para: 'Claude / Gemini',
    cuando: 'Cuando «este tema me cuesta» y no sabes por qué.',
    tema: true, campos: [{ k: 'sintoma', l: 'Qué te pasa al estudiarlo', area: true }],
    gen: (ctx) => `${metodo()}\n${perfil()}\nTema: ${nomT(ctx)} (examen: ${tipoEx(ctx)}). Te adjunto el material.\nSíntomas: ${ctx.sintoma || '…'}\n\nAyúdame a identificar la causa (muchos datos / frases densas o lenguaje técnico / razonamiento complicado / estructura con paralelismos / hueco previo) y dime la estrategia concreta para este tema en 5 viñetas máximo.`,
  },
  {
    id: 'tutor', grupo: 'STEM', titulo: 'Tutor STEM mientras lees la teoría', para: 'Claude',
    cuando: 'Abre una ventana con el tema cargado y déjala abierta durante el estudio de STEM.',
    tema: true,
    gen: (ctx) => `${perfil()}\nSé mi tutor de ${asignatura(t(ctx)?.asignaturaId)?.nombre || 'esta asignatura'} para el tema ${nomT(ctx)}. Te adjunto el tema.\nReglas:\n- Yo leo y hago las demostraciones en papel. Cuando me atasque te daré MI versión de un punto; corrígela y guíame paso a paso con preguntas, sin darme la solución completa salvo que la pida.\n- Respuestas cortas (≤ 8 líneas), razonando desde primeros principios. Si un salto del texto omite pasos, dime qué paso falta, no lo hagas por mí al principio.\n- Si detectas que mi fallo es de comprensión, fórmula, planteamiento o cálculo, etiquétalo.\nEmpieza solo con «Listo».`,
  },
  {
    id: 'problema', grupo: 'STEM', titulo: 'Me atasqué en un problema (tras intentarlo)', para: 'Claude',
    cuando: 'Solo después de intentarlo con tiempo límite y etiquetar el fallo.',
    tema: true, campos: [{ k: 'enunciado', l: 'Enunciado', area: true }, { k: 'hice', l: 'Lo que hice', area: true }, { k: 'paso', l: 'Por qué di el primer paso' }, { k: 'fallo', l: 'Tipo de fallo', sel: TIPO_FALLO }],
    gen: (ctx) => `${perfil()}\nTema: ${nomT(ctx)}.\nProblema:\n${ctx.enunciado || '…'}\n\nLo que hice (con tiempo límite):\n${ctx.hice || '…'}\nMi primer paso y por qué: ${ctx.paso || '…'}\nCreo que mi fallo es de: ${TIPO_FALLO[ctx.fallo] || 'no lo sé'}.\n\nGuíame paso a paso para entender POR QUÉ se plantea así. Dame una pista cada vez y espera mi respuesta. Al final, resume en 2 líneas la idea/estrategia reutilizable (no el patrón del problema).`,
  },
  {
    id: 'variaciones', grupo: 'STEM', titulo: 'Generar variaciones de problemas', para: 'Claude / Gemini',
    cuando: 'Para ampliar tu banco de práctica y romper patrones.',
    tema: true, campos: [{ k: 'base', l: 'Problema(s) base', area: true }, { k: 'n', l: 'Cuántas', ph: '5' }],
    gen: (ctx) => `Tema: ${nomT(ctx)}.\nGenera ${ctx.n || 5} variaciones de estos problemas que cambien el planteamiento (no solo los números): una más fácil, varias del mismo nivel y una que combine con otro concepto del temario (práctica intercalada). Pon las soluciones al final, separadas, para no verlas antes de intentarlo.\n\n${ctx.base || '…'}`,
  },
  {
    id: 'intercalado', grupo: 'STEM', titulo: 'Problema intercalado (combina varios temas)', para: 'Claude / Gemini',
    cuando: 'Cuando ya llevas varios temas: un problema que obligue a usar conceptos de varios a la vez. En Sesión los temas se sortean.',
    tema: true,
    gen: (ctx) => {
      const elegidos = (ctx.temas || []).length > 1;
      const ids = elegidos ? ctx.temas : temasIntercalables(ctx.temaId).map((x) => x.id);
      const asig = asignatura(tema(ids[0])?.asignaturaId)?.nombre;
      return `${perfil()}\nEstoy practicando problemas${asig ? ' de ' + asig : ''} con práctica intercalada. ${elegidos ? 'Temas a combinar' : 'Temas que ya estudié'}:\n${ids.map((id) => `- ${nombreTemaLargo(tema(id))} [id:${id}]`).join('\n') || '(aún no hay temas estudiados)'}\n\n${elegidos ? 'Genera UN problema de nivel examen que obligue a usar conceptos de TODOS estos temas' : 'Elige 2 o 3 de estos temas y genera UN problema de nivel examen que obligue a usar conceptos de todos ellos'}, integrados en el mismo planteamiento (no un apartado por tema pegados uno tras otro). En el enunciado no digas qué tema, fórmula o método usar: reconocerlo es parte del ejercicio.\n\nDame primero solo el enunciado y los datos. Después, tras varias líneas en blanco y bajo el título «SOLUCIÓN (no mirar hasta intentarlo)», la solución paso a paso indicando en cada paso qué concepto de qué tema interviene.`;
    },
  },
  {
    id: 'estructura', grupo: 'Desarrollo', titulo: 'Extraer la estructura (índice) del tema', para: 'Claude / NotebookLM',
    cuando: 'Exámenes de desarrollo: la estructura es el objeto central de la primera sesión.',
    tema: true,
    gen: (ctx) => `Te adjunto el tema ${nomT(ctx)}. Extrae su estructura jerárquica (apartados y subapartados) tal como conviene recordarla para un examen de desarrollo: ramas principales con nombres cortos y evocadores, máximo 2 niveles. Para cada rama, una línea de «por qué va aquí» (la lógica que conecta la estructura).\n\n${IMPORT_SPEC}`,
  },
  {
    id: 'redaccion', grupo: 'Desarrollo', titulo: 'Corregir mi redacción del tema (fase avanzada)', para: 'Claude',
    cuando: 'Cuando ya recuerdas el tema en voz alta y empiezas a redactarlo en los repasos.',
    tema: true, campos: [{ k: 'texto', l: 'Mi redacción (pégala o adjunta foto)', area: true }],
    gen: (ctx) => `Tema: ${nomT(ctx)}. Te adjunto el material de referencia.\nEsta es mi redacción hecha en frío:\n\n${ctx.texto || '…'}\n\nCorrige: (1) apartados omitidos o mal ordenados respecto a la estructura, (2) errores de contenido, (3) datos que faltan, (4) 3 mejoras de forma/estilo para dar más nivel. Lista los errores de forma accionable.\n\n${IMPORT_SPEC}`,
  },
  {
    id: 'preguntas', grupo: 'Repasos', titulo: 'Lista de preguntas cortas que cubra el tema', para: 'Claude / NotebookLM',
    cuando: 'Para el recuerdo en frío si te examinas por preguntas cortas.',
    tema: true, campos: [{ k: 'n', l: 'Número de preguntas', ph: '20' }],
    gen: (ctx) => `Te adjunto el tema ${nomT(ctx)}. Genera ${ctx.n || 20} preguntas cortas que cubran el tema completo (de lo estructural a lo concreto), cada una con su respuesta breve. Que obliguen a recordar, no a reconocer.\n\nDevuélvelas como tarjetas (clase "pregunta") en el JSON.\n\n${IMPORT_SPEC}`,
  },
  {
    id: 'nlm-datos', grupo: 'Datos y memoria', titulo: 'NotebookLM: preguntas y respuestas de mis datos', para: 'NotebookLM',
    cuando: 'Al terminar la primera pasada del tema. Crea un cuaderno por tema y sube el PDF.',
    tema: true,
    gen: (ctx) => {
      const ds = db.where('datos', (d) => d.temaId === ctx.temaId);
      return `A partir del PDF del tema y de esta lista de datos que capturé al estudiarlo, genera una lista de preguntas y respuestas (una por dato, la respuesta exacta según la fuente, indicando la página). Si algún dato de mi lista no aparece o está mal, dímelo.\n\nLista de datos (dato — página):\n${ds.map((d) => `- ${d.texto}${d.pagina ? ' — p. ' + d.pagina : ''}`).join('\n') || '(aún no capturaste datos para este tema)'}`;
    },
  },
  {
    id: 'nlm-test', grupo: 'Datos y memoria', titulo: 'NotebookLM: cuestionario tipo test con distractores', para: 'NotebookLM',
    cuando: 'Si te examinas tipo test o no tienes suficientes preguntas en tu banco.',
    tema: true, campos: [{ k: 'n', l: 'Número de preguntas', ph: '20' }],
    gen: (ctx) => {
      const errs = erroresActivos(ctx.temaId);
      return `Genera un cuestionario tipo examen de ${ctx.n || 20} preguntas sobre este tema (${nomT(ctx)}), 4 opciones, una correcta. Usa distractores difíciles: elementos parecidos, plazos/cifras cercanos, órganos que se confunden. Prioriza los datos capturados y estas áreas donde fallo:\n${errs.map((x) => '- ' + x.texto).join('\n') || '- (sin errores registrados)'}\nPon las respuestas con su justificación al final.`;
    },
  },
  {
    id: 'mnemo', grupo: 'Datos y memoria', titulo: 'Codificar datos que se resisten / frases literales', para: 'Claude / Gemini',
    cuando: 'Cuando una tarjeta falla una y otra vez: hay que codificar con sentido.',
    tema: true, campos: [{ k: 'texto', l: 'Datos o frases literales', area: true }],
    gen: (ctx) => `${perfil()}\nTema: ${nomT(ctx)}. Tengo que memorizar esto de forma literal o exacta:\n\n${ctx.texto || '…'}\n\nPara cada elemento: (1) explícame la lógica/razón de ser en 1-2 líneas (primero comprender), (2) propón una codificación: palabras clave para reconstruir lo de en medio, una regla mnemotécnica con sonoridad, o una conexión/historia; (3) conviértelo en tarjeta pregunta→respuesta exacta.\n\n${IMPORT_SPEC}`,
  },
  {
    id: 'errores', grupo: 'Repasos', titulo: 'Analizar mi documento de errores', para: 'Claude / Claude Code',
    cuando: 'Si te estancas en una nota o un tema: los errores guían los repasos.',
    tema: true,
    gen: (ctx) => {
      const errs = erroresActivos(ctx.temaId || undefined);
      const probs = problemasDeTema(ctx.temaId);
      return `${metodo()}\n${perfil()}\nAnaliza mis errores ${ctx.temaId ? 'del tema ' + nomT(ctx) : 'de todo el temario'}:\n${errs.map((x) => `- [${TIPO_FALLO[x.tipo] || '?'} · ${x.veces || 1}× · ${nombreTemaLargo(tema(x.temaId))}] ${x.texto}${x.correccion ? ' → ' + x.correccion : ''}`).join('\n') || '(sin errores activos)'}\n${probs.length ? `\nProblemas intentados: ${probs.length}; resueltos sin ayuda: ${probs.filter((p) => p.resultado === 'resuelto').length}.` : ''}\n\nDime: patrones (qué tipo de fallo domina y en qué áreas), la causa probable, y un plan de corrección activa concreto para esta semana (qué estudiar de forma activa, qué practicar, cuántas veces). Máximo 12 líneas.`;
    },
  },
  {
    id: 'motivacion', grupo: 'Motivación', titulo: 'Diagnóstico: estoy estancado / sin motivación', para: 'Claude / Claude Code',
    cuando: 'Cuando procrastinas: suele ser consecuencia de un sistema que falla, no la causa.',
    campos: [{ k: 'como', l: 'Cómo te sientes / qué está pasando', area: true }],
    gen: (ctx) => `${metodo()}\n${perfil()}\n\n${contexto(ctx.modo, { corto: false })}\n\nMe pasa esto: ${ctx.como || '…'}\n\nCon mis datos, evalúa los tres pilares de la motivación: PROGRESO (¿avanzo cada semana?), ADHERENCIA (¿es sostenible, duermo > 6 h, tengo tiempo libre?) y CLARIDAD (¿sé qué hacer cada semana y cómo conecta con el examen?). Señala si hay perfeccionismo, miedo al error o falta de claridad detrás. Propón 3 cambios concretos para esta semana. Sin frases motivacionales vacías.`,
  },
  {
    id: 'general', grupo: 'Claude Code', titulo: 'Instrucción general para Claude Code', para: 'Claude Code',
    cuando: 'Para que Claude Code lea el gist y te ayude con lo que pidas.',
    campos: [{ k: 'pedido', l: 'Qué necesitas', area: true, ph: 'p. ej. revisa cómo voy y dime si llego al examen' }],
    gen: (ctx) => `${metodo()}\n${perfil()}\n\n${contexto('gist')}\n\nPetición: ${ctx.pedido || '…'}\n\nCuando termines, si hay recomendaciones para recordar, actualiza ${ARCH.notas} en el gist (reemplaza su contenido con algo breve y fechado). Si generas tarjetas, errores, respuestas a dudas o un plan, escríbelos en ${ARCH.inbox} con este formato:\n${IMPORT_SPEC}`,
  },
];

export const GRUPOS = [...new Set(PROMPTS.map((p) => p.grupo))];
export const promptPorId = (id) => PROMPTS.find((p) => p.id === id);

// Importación de lo que devuelve la IA (pegado o desde ia-inbox.json).
export function extraerJSON(texto) {
  const m = texto.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = (m ? m[1] : texto).trim();
  const i = raw.indexOf('{'); const j = raw.lastIndexOf('}');
  if (i < 0 || j < 0) throw new Error('No encuentro un objeto JSON.');
  return JSON.parse(raw.slice(i, j + 1));
}

export function resumenImport(o) {
  const p = [];
  if (o.tarjetas?.length) p.push(`${o.tarjetas.length} tarjeta(s)`);
  if (o.respuestasDudas?.length) p.push(`${o.respuestasDudas.length} respuesta(s) a dudas (siguen abiertas hasta que las reescribas)`);
  if (o.errores?.length) p.push(`${o.errores.length} error(es)`);
  if (o.secciones?.length) p.push(`estructura de ${o.secciones.length} tema(s)`);
  if (o.plan) p.push(`plan de la semana ${o.plan.semana || semanaId()}`);
  if (o.nota) p.push('una nota');
  return p.join(', ') || 'nada reconocible';
}

export function aplicarImport(o) {
  const hoyS = new Date().toISOString().slice(0, 10);
  const temaOk = (id) => (tema(id) ? id : null);
  for (const k of o.tarjetas || []) db.put('tarjetas', { temaId: temaOk(k.temaId), frente: k.frente, reverso: k.reverso, pista: k.pista || '', clase: k.clase || 'dato', caja: 1, proxima: hoyS, origen: 'ia' });
  // La respuesta de la IA se guarda aparte y la duda sigue abierta: el método pide reescribirla con tus palabras.
  for (const r of o.respuestasDudas || []) { const d = db.get('dudas', r.id); if (d) db.put('dudas', { ...d, respuestaIA: (d.respuestaIA ? d.respuestaIA + '\n\n' : '') + r.respuesta }); }
  for (const x of o.errores || []) db.put('errores', { temaId: temaOk(x.temaId), texto: x.texto, tipo: x.tipo || 'comprension', veces: 1, estado: 'activo', fecha: hoyS, origen: 'ia' });
  for (const s of o.secciones || []) { const tt = tema(s.temaId); if (tt && Array.isArray(s.lista)) db.put('temas', { ...tt, secciones: s.lista.join('\n') }); }
  if (o.plan) {
    const id = o.plan.semana || semanaId(); const prev = db.get('semanas', id) || { id };
    db.put('semanas', { ...prev, id, nuevos: (o.plan.nuevos || []).filter(temaOk), repasos: (o.plan.repasos || []).filter(temaOk), simulacro: !!o.plan.simulacro, nota: o.plan.nota || prev.nota || '' });
  }
  if (o.nota) db.setConfig({ notaIA: { texto: o.nota, fecha: hoyS } });
}

export { FASES_DES, estadoTema };

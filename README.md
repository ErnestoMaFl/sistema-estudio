# Sistema de estudio

App web estática (GitHub Pages) para aplicar el método de estudio activo descrito en [`metodo.md`](metodo.md). No llama a ninguna IA: gestiona tus datos, te guía durante las sesiones y te prepara los prompts para Claude, Claude Code, Gemini o NotebookLM. Tú estudias del libro.

## Qué cubre

| Parte del método | Dónde |
|---|---|
| Bloques 50+10 / 90+15, objetivo por bloque, descansos de recuperación | **Sesión** (temporizador por fases, avisos, pantalla siempre encendida) |
| Técnica LAM: priming → lectura + autoexplicación → mapa → reconstrucción | **Sesión → Estudio nuevo** (contador de caras, ritmo min/cara, mini pausa de recorrido cada X caras, botón «me atasqué» de 5 min) |
| Ritmo 5-10 caras/h, 60 % de comprensión válido | Cierre de la sesión y **Analítica** |
| Desarrollo: estructura → comprensión oral → redacción → datos | Fase por tema + apartados para puntuar el recuerdo en frío |
| STEM: fracaso productivo, tiempo límite, 4 tipos de fallo, práctica intercalada, tutor IA | **Sesión → Problemas** y **Repaso STEM** (problema intercalado: sorteo de temas estudiados + prompt para la IA), **Errores → Problemas STEM**, prompts |
| Causa de la dificultad, lectura en dos pasos, tabla sinóptica, estructura mínima viable | Ficha del **Tema** («¿Por qué cuesta?») + prompts |
| Brújula de la confusión (4 direcciones, 5 min, resolver al final) | **Dudas** + sesión «Resolver dudas» |
| Repaso: recuerdo en frío adaptado al examen → tarjetas → corrección activa → registrar | **Sesión → Repaso** (por apartados, preguntas cortas, test o problemas) |
| Tracker con colores rojo/naranja/verde | **Tracker** |
| Repetición espaciada adaptativa (teoría + va peor + menos trabajado) y hacer números | **Plan** semanal |
| Datos → NotebookLM, tarjetas, lluvia fina | **Datos** (capturas, tarjetas tipo Leitner, sesión cronometrada) |
| Documento de errores con doble frecuencia semanal | **Errores** |
| Pilares de la motivación, sueño, rendir cuentas | **Hoy** (check-in, pilares), botón «Copiar para compañero» en Tracker |

## Puesta en marcha

1. Abre la app publicada en GitHub Pages.
2. *(Recomendado)* **Ajustes → Base de datos en GitHub Gist**: crea un [token clásico solo con el permiso `gist`](https://github.com/settings/tokens/new?scopes=gist&description=Sistema%20de%20estudio), pégalo y pulsa «Crear gist nuevo». En otros dispositivos pega el mismo token y el ID del gist.
3. **Temario**: crea la asignatura (tipo de examen y fecha) y pega el índice.
4. **Plan**: haz números y elige la semana. Después, **Hoy** te dice qué toca.

Sin gist, todo funciona igual, pero solo en ese navegador.

## Intercambio con la IA (sin APIs)

- **IA → prompt → Copiar**: cada prompt incluye tus datos o, en modo «Claude Code lee el gist», los comandos `gh gist view` para que los lea.
- **Respuesta → app**: los prompts piden un bloque ```` ```json ```` con tarjetas, respuestas a dudas, errores, estructura del tema o plan. Pégalo en **IA → Importar**.
- **Claude Code** puede escribir:
  - `ia-notas.md`: recomendaciones que se muestran en **Hoy**.
  - `ia-inbox.json`: elementos importables (mismo formato); la app avisa y los importas con un clic.

Archivos del gist: `estudio.json` (datos; no editar a mano), `resumen.md` (estado legible, se regenera al sincronizar), `ia-notas.md`, `ia-inbox.json`.

## Detalles técnicos

- HTML + JS (módulos ES) + CSS, sin dependencias ni build.
- Los datos se guardan siempre en `localStorage` y se sincronizan con el gist unos segundos después de cada cambio. La fusión es registro a registro: gana la edición más reciente y los borrados se conservan como lápidas durante 120 días.
- El token se guarda solo en el navegador. En GitHub Pages, `localStorage` se comparte entre todos los repos de tu `usuario.github.io`.
- El gist es «secreto»: no aparece listado, pero lo puede ver cualquiera que tenga la URL.
- Para probarlo en local: `python3 -m http.server` y abre `http://localhost:8000`.

Atajos de teclado: `d` duda · `c` dato · `e` error · `+` suma una cara durante el estudio · `Esc` cierra el modal.

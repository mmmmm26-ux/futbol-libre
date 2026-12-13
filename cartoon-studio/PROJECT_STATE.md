# PROJECT_STATE — Cartoon Studio

> Memoria del proyecto: léela primero y actualízala al cerrar cada bloque.
> Última actualización: 2026-12-13 (sesión 14: **archivo de series** — archivar y restaurar desde el panel o la CLI, sin borrar nada y sin gasto posible; rama `claude/archivo-series`, PR hacia `claude/charming-dirac-itwr74`). Sesión 13 (PR #5, fusionado: **modalidades narrativas** — interactiva, lineal, antología e independiente — y **series interactivas con votos reales** a partir del parche del usuario: un capítulo a la vez, encuesta por plataforma, empate = detenido, borradores anteriores al voto invalidados; rama `claude/modalidades-narrativas`, PR hacia `claude/charming-dirac-itwr74`). Sesión 12 (PR #4, fusionado): **V1.0 final — estructura narrativa antes del guion audiovisual**, crítico con tipos de hallazgo, corrector por causas de fondo, modelos por etapa y evaluación de la versión actual en el panel; rama `claude/estructura-narrativa`, PR hacia `claude/charming-dirac-itwr74`). Sesión 11: **V1.0**, correcciones tras la prueba real en Hetzner — seguimiento de hallazgos, comprobaciones gratuitas antes de pagar al crítico, guardia del corrector, mejor versión recuperable, votos y consecuencias de las decisiones, identidad de la serie en la repetición, botón del director en Safari y prueba integral `cs prueba`; rama `claude/correcciones-v1`, PR hacia `claude/charming-dirac-itwr74`). Sesiones 9–10: estudio narrativo etapas A y B (PR #2, fusionado). Sesión 8: despliegue en la nube. Rama base: `claude/charming-dirac-itwr74`.

## 1. Objetivo

Una fábrica audiovisual que, a partir de una orden como «Genera dos episodios originales de terror psicológico de 60 s, prepara TikTok, Facebook, Instagram y YouTube y déjalos pendientes de aprobación», coordine todas las etapas: investigación → guion → storyboard → costos → aprobación → audio → animación → render → QC → portada → paquetes → aprobación → distribución → métricas → aprendizaje.

Producido hasta hoy (no se toca):

| Serie | Episodio | Archivo | Estado |
|---|---|---|---|
| Doña Tere y los pedidos de medianoche (`dona-tere`) | ep01 «Dos de queso», 67,7 s | `entregas/dona-tere-ep01-dos-de-queso.mp4` | Entregado; producción `dona-tere-ep01` en espera de **aprobación final** |
| Historias prohibidas de Lovecraft (`voz-tumba`) | ep01 «La voz debajo de la tumba», 61,7 s | `entregas/voz-tumba-ep01-la-voz-debajo-de-la-tumba.mp4` | Entregado; producción `voz-tumba-ep01` en espera de **aprobación final** |
| 3:17 — terror psicológico (`tres-diecisiete`, canal `el-publico-decide`) | ep01 «La mirilla» (piloto), 64,5 s | `entregas/tres-diecisiete-ep01-la-mirilla.mp4` (**Git LFS**, igual que sus 30 WAV) | **Aprobado por el usuario** (2026-12-13). Kit de publicación manual en `productions/tres-diecisiete-ep01/publish/LISTO-PARA-PUBLICAR.md`. No publicado: falta que el usuario suba y registre las URL |

## 2. Arquitectura

```
cartoon-studio/
├─ src/                    Remotion (React + SVG)
│  ├─ characters/          rig FK (rig, parts, actions, props), DonaTere, Gentleman (carter, warren),
│  │                       Modern (makeModernPerson: lucia, lucia_otra; cualquier personaje actual)
│  ├─ sets/                SetModule por capas + marks, cameras, stateKeys, eventKeys, depthScale
│  ├─ engine/              Episode, Cover (portadas), Subtitles, overlays, fonts, registry, types
│  └─ Root.tsx             composiciones Episode, Cover, RigTest
├─ pipeline/               audio (ElevenLabs + FFmpeg), timeline, render, still, produce
│  └─ lib/                 elevenlabs (FACTORY_OFFLINE), audio-plan (caché por hash y reutilización entre episodios),
│                          ledger (data/ledger.jsonl), pricing (config/pricing.json), build-timeline, ffmpeg
├─ factory/                fábrica (CLI: npm run -s factory -- <cmd>)
│  ├─ cli.ts, commands.ts  comandos (ver docs/fabrica-interfaces.md)
│  └─ lib/                 catalog, validate, script (guion→episodio), preview, proposal, channels,
│                          production (máquina de 20 etapas), qc, publish, analytics, db (node:sqlite),
│                          writer (guionista automático), characters (personajes por datos),
│                          continuity (memoria de la serie y votos), batch (ideas, lotes, calendario), subtitles,
│                          control (pausa global), doctor (diagnóstico de la instalación),
│                          agents (agentes de pago, presupuesto compartido, callClaude), memory (memoria narrativa),
│                          repetition (repetición entre episodios), critic (crítico independiente), review (ciclo de corrección)
├─ dashboard/server/       API del panel (http nativo, token, cola de trabajos, medios con Range, programador opcional)
├─ dashboard/public/       interfaz móvil sin dependencias (index.html, styles.css, app.js)
├─ config/                 pricing.json, channels/*.json (8 canales: 3 activos, 5 plantillas),
│                          writer.json (guionista), schedule.json (lotes), voices.json (voces permitidas),
│                          agents.json (director, crítico, correcciones: desactivados, presupuesto compartido 0)
├─ deploy/                 Linux/macOS: panel desde el iPhone y cron del lote diario
├─ windows/                asistente INSTALAR.cmd + scripts PowerShell (servicio, claves DPAPI, respaldo, actualizar, verificar)
├─ series/<serie>/         series.json (reparto, voces, estilo), episodes/*.json, scripts/*.script.json,
│                          scripts/historial/ (versiones archivadas), memoria/ (aportes por episodio y manual.json), votos.json
├─ productions/<id>/       brief, state.json, log.jsonl, qc.md/json, publish/<plataforma>/, work/ (ignorado)
├─ data/                   ledger.jsonl (versionado), factory.db, backups y criticas/ (ignorados)
├─ docs/                   fabrica-interfaces, guia-produccion, skills-y-herramientas, research/plataformas-y-apis
└─ tests/fixtures/         mini.script.json
```

**Flujo de datos:**

1. `ScriptDef` (guion) → `compile` → `EpisodeDef`.
2. `audio`: plan con caché y créditos → manifest.
3. `buildTimeline`: duraciones reales y anclas por palabra → `timeline.json`.
4. Remotion → MP4.
5. FFmpeg → master a −14 LUFS.

**Tiempos:** se anclan al audio real. Por ejemplo, `"v1[mamá].start"` es el instante exacto en que se dice esa palabra. Si cambia una voz, todo se reacomoda solo.

**Encuadres:** el compilador los calcula desde la posición real del personaje (`CHARACTER_META`, `depthScale`). Los tamaños son extreme 0,26·H, closeup 0,46, medium 0,8, wide 1,6 y establishing 3,2, o un encuadre con nombre del set.

**Revisión narrativa:** etapa `review` entre `script` y `storyboard` (ver `docs/estudio-narrativo.md`). El audio no corre sin ella. Sin crítico activo, espera la aprobación editorial de una persona.

**Producción:** `productions/<id>/state.json` se escribe de forma atómica y tiene un bloqueo por pid. `run` reanuda desde la primera etapa que no esté terminada. Las etapas humanas se detienen en `waiting_input` o `waiting_approval`.

## 3. Funcionalidades terminadas y verificadas

| Área | Qué hay | Cómo se probó (resultado real) |
|---|---|---|
| Catálogo | `factory catalog`: 5 personajes, 31 acciones, 15 expresiones, 7 objetos, 6 sets, 3 looks (cartoon, noir1920, cinematic), 10 efectos de voz, 6 íconos de decisión | Ejecutado |
| Piloto 3:17 | Personaje paramétrico `makeModernPerson` (+ doble `uncanny`), sets `apartment_night` y `peephole_view` (lente ojo de pez), acciones peephole/handOverMouth/backAgainstDoor/leanIn/hugSelf, fx de voz intimate_narrator/through_door/whisper_close, look `cinematic`, íconos door/room, biblia `series/tres-diecisiete/biblia.md` | Producido por `factory run` completo: QC atrapó una pantalla negra de 0,7 s y un falso positivo de ortografía; ambos corregidos y re-render a 0 créditos |
| Pruebas | `npm test` (node:test, sin red): estudio narrativo (9), etapa B (7) y panel móvil (1), compilador, referencias rotas, validador, `actor@marca`, 3 episodios válidos, caché a 0 créditos, propuestas, canales sin secretos, CSV, subtítulos, guionista con respuestas grabadas, valores por defecto sin gasto | 29/29 pasan |
| Validador | Referencias, anclas de palabra, tiempos, ritmo, solapes de voz y duración real | Los 2 episodios: OK, 0 errores |
| Estimación | `factory estimate`: créditos por generar, en caché o reutilizables | voz-tumba: 37 en caché, 0 créditos; dona-tere: 29 en caché, 0 créditos (tras el arreglo 5.1) |
| Presupuesto | `FACTORY_MAX_CREDITS` frena antes de pagar; `FACTORY_OFFLINE=1` bloquea toda llamada | Producción de prueba bloqueada correctamente |
| Ledger | `data/ledger.jsonl` registra cada generación o reutilización, con cabeceras de la API | Se importa a la base de datos con `db import-ledger` |
| Compilador | `factory compile` (ScriptDef → EpisodeDef + validación + chequeo editorial). Encuadre `"subject": "actor@marca"` para planos tras un desplazamiento (avisa si falta); `freezeAt` en planos; `choice.like: false` oculta el botón de like | `tests/fixtures/mini.script.json` y el guion del piloto: 0 errores, 0 avisos |
| Previsualización | `storyboard` (1 cuadro por plano, PNG y HTML) y `preview` (animatic 540×960 sin voces), 0 créditos | Storyboard de 5 cuadros en 11 s; animatic en 18 s |
| Propuestas | `proposal check`: campos obligatorios, fuentes y derechos | Typecheck |
| Canales | 8 en `config/channels/`. Activos: historias-prohibidas-lovecraft, dona-tere, el-publico-decide (serie 3:17). Plantillas sin episodios: historias-desconocidas-el-salvador, leyendas-salvadorenas, misterios-historicos, curiosidades-cientificas, filosofia-psicologia-animada | `factory channels`. Producir en una plantilla da error |
| Orquestador | `produce` (individual o por lote), `run --from/--until/--force`, `status`, `approve`, `attach` | Lote `produce` con los 2 briefs de `productions/briefs/`: ambos llegaron a `approval_publish` con 0 créditos (QC sin fallos bloqueantes; masters de 61,70 s y 67,70 s). Una aprobación menor que la estimación se rechaza |
| QC | `qc.json` y `qc.md`: resolución, fps, códec, duración, LUFS, pico real, negros, congelados, validación, gancho, ritmo, subtítulos, costo, derechos y 6 puntos de revisión humana | Sobre el master de voz-tumba: sin fallos bloqueantes; −14,39 LUFS y −1,25 dBTP |
| Portada | Composición `Cover`: fotograma real sin subtítulos + título; tipografía sobria (Oswald) en looks oscuros. **Arreglado:** la composición duraba 1 fotograma y siempre salía el inicio del episodio; ahora dura lo mismo que el episodio | Regeneradas las 3 portadas (voz-tumba, dona-tere, tres-diecisiete) y revisadas a ojo |
| Paquetes | `publish/{tiktok,facebook,instagram,youtube}/package.json` y `caption.txt`, `copy.json`, `PUBLICAR.md`, validados con los límites verificados | Generados para voz-tumba-ep01, con textos en **borrador automático** |
| Distribución | Solo con aprobación registrada. Sin adaptadores de API habilitados, queda en exportación manual. Hash del video contra duplicados. `factory published` registra el enlace | Código con typecheck; no ejecutado (falta aprobación) |
| Analítica | `metrics import` (CSV a campos normalizados, la fila cruda se guarda), `analyze` (compara dentro de cada plataforma, muestra mínima de 5), `finance`, `revenue add` | Typecheck; sin datos reales todavía |
| Base de datos | `data/factory.db`: productions, stage_runs, costs, publications, metrics, retention, revenue, experiments, audit_log; `db backup` | Se crea y sincroniza en cada etapa |
| Panel web | `npm run dashboard`. Interfaz móvil (iPhone) y de escritorio: Inicio, Revisar, Producción (video, QC, paquetes con «copiar», aprobar, reintentar, rehacer desde etapa, corregir, rechazar, registrar URL), Producir (ideas, guion inmediato, lotes 3/5/10, calendario, límites), Series (continuidad, votos, reparto, biblia), Biblioteca, Distribución, Analítica, Finanzas, Configuración. Lo inexistente se marca «NO DISPONIBLE TODAVÍA» | Playwright a 390×844 (iPhone 13) y 1280 px: las 12 vistas cargan sin errores de consola ni `undefined`/`NaN`; el video del piloto reproduce (readyState 4); cambiar límites sin «AUTORIZO GASTO» se rechaza; 10 logins fallidos → HTTP 429 durante 15 min; copiar funciona también en http:// (método clásico); icono para la pantalla de inicio del iPhone |
| Guionista automático | Modelo predeterminado **claude-sonnet-5-5** (Opus 5.5 y Haiku 5.5 seleccionables en el panel). `factory write <serie> --idea "…"`: idea → `ScriptDef` validado. Contexto: reglas de retención y verdad, tipos reales, catálogo, voces permitidas, memoria de la serie, biblioteca de sonidos y el guion del piloto como ejemplo. Bucle de reparación (hasta 3) con los errores del compilador; puede crear personajes nuevos por datos. Límites `maxUsdPerScript`, `maxUsdPerDay` y `maxUsdPerMonth` (por defecto **0 = no gasta**) | Prueba con respuestas grabadas (`FACTORY_WRITER_FIXTURE`): 2 intentos, personaje nuevo, guion compilado. **Nunca probado contra la API real** (falta clave y autorización de gasto) |
| Personajes por datos | `series/<s>/characters.json` → `src/characters/custom.generated.ts` (`factory characters sync`) con `makeModernPerson` | Prueba automática |
| Continuidad | `factory continuity <serie>`: episodios, decisiones, votos (`series/<s>/votos.json`, `factory vote`), personajes, sets y qué debe continuar el próximo | Las 3 series: próximo = ep 2 con decisión pendiente sin voto |
| Lotes y calendario | Cola de ideas (`factory idea add`), `factory daily [--count 3|5|10] [--if-due]`, rotación por pesos entre series, `config/schedule.json` (desactivado, presupuesto 0 por episodio, día y mes). Programador interno (`FACTORY_SCHEDULER=1`) o cron (`deploy/README.md`) | Lote real sin red con guion grabado: creó `tres-diecisiete-ep02`, escribió, storyboard, se detuvo; luego se rechazó y se limpió |
| Windows | `windows\INSTALAR.cmd`: winget (Node LTS, FFmpeg, Git), `git lfs pull`, `npm ci`, navegador de Remotion, claves cifradas con DPAPI en `%LOCALAPPDATA%\CartoonStudio\secretos.xml`, token legible (6×4), firewall solo red privada + subred, tarea programada al iniciar sesión (o carpeta Inicio), respaldo diario aditivo con robocopy, accesos directos, `verificar.ps1`. Guía: `docs/instalacion-windows.md` | Sintaxis de los 10 scripts verificada con el analizador de PowerShell 7; funciones de token/ajustes/claves ejecutadas en pwsh Linux. **No ejecutado en un Windows real** |
| Control de la fábrica | Pausa global (`data/control.json`, `factory pause/resume`, botones del panel): la producción termina la etapa y se detiene, el lote no empieza otra, la cola y el programador esperan. «Iniciar» encola las producciones detenidas. «Detener» mata el árbol de procesos del trabajo (taskkill /T en Windows) | Pausa probada con `factory run` y `daily --if-due`; Detener probado con un storyboard real: estado `stopped`, 0 procesos de Chrome restantes; botones probados con Playwright |
| Diagnóstico | `factory doctor [--online] [--panel URL]`: Node ≥22.13, FFmpeg, Git/LFS, dependencias, navegador, video del piloto, caché de audio, claves (solo presencia), límites, pausa, base de datos, disco; `--online` prueba las claves con endpoints gratuitos | Ejecutado aquí: ElevenLabs HTTP 200 (listar modelos), sin problemas bloqueantes |
| Servidor en la nube | `deploy/nube/`: Dockerfile (Ubuntu 24.04, Node 22.24 de nodejs.org con SHA-256, FFmpeg, librerías de Chrome; x86-64 y ARM64), `docker-compose.yml` (repo montado en /app, panel solo en 127.0.0.1:4310, `restart: unless-stopped`, healthcheck, shm 1 GB, logs rotados, perfil `publico` con Caddy), `entrypoint.sh` (`npm ci` si cambió el lock, navegador de Remotion o `REMOTION_BROWSER`), `instalar.sh` (Docker, swap 4 GB, clon, `panel.env` 600, ufw, Tailscale + `tailscale serve`, cron de vigilancia cada 5 min y respaldo 03:30), `cloud-init.yaml` y `cs` (estado, url, token, nuevo-token, logs, verificar, actualizar, respaldo, factory…). Claves de API desde el panel (`PUT /api/secrets`, confirmación «GUARDAR CLAVE», `data/secrets/claves.env` 600, nunca se devuelven, excluidas del respaldo). `DASHBOARD_TRUST_PROXY=1`: bloqueo de intentos por IP real detrás del proxy y cookie `Secure`. Guía: `docs/despliegue-nube.md` | Probado aquí con Docker 29 en Ubuntu 24.04 x86-64: imagen construida (1,17 GB), panel healthy, `npm test` 12/12 y `doctor --panel` dentro del contenedor, render real de 10 s 1080×1920 (31 s con 4 núcleos), claves guardadas y borradas desde el panel (Playwright iPhone 13, y la CLI las ve), respaldo (321 MB, sin `data/secrets`), panel muerto con kill -9 → Docker lo reinicia en ~6 s, 10 fallos desde una IP → 429 solo para esa IP; `cs actualizar` contra la rama publicada: conflicto en código resuelto con la versión nueva, datos locales conservados; con la imagen sin construir, el panel anterior siguió en marcha. **No probado en un servidor real:** `instalar.sh` completo, cloud-init, Tailscale, Caddy, ARM64 |
| Memoria narrativa | `factory memory <serie>`; canon solo de episodios aprobados/publicados o de una persona; borrador, hipótesis y descartado (rechazados nunca pasan a canon); cronología, personajes, relaciones, conocimiento, incógnitas, objetos, reglas, pistas, misterios, conflictos, presencias y decisiones. Comprobaciones automáticas: identidad ambigua, decisión sin votos, personaje muerto, revelación sin pistas | `tests/narrativa.test.ts` (canon/borrador/descartado/hipótesis con producciones falsas); sobre 3:17 ep01 detecta `identidad_ambigua` en s3, s4 y s7 y la decisión sin votos |
| Repetición | `factory repetition <guion>`: palabras, motivos visuales, lugares de las voces y forma de la decisión frente a cada episodio anterior | Un ep02 sintético que repite mirilla, voces y decisión: `alta` (1,0); una variante distinta: < 0,35 |
| Crítico independiente | `factory critique <guion>`: llamada separada, rúbrica 100 (20/20/15/15/10/10/5/5) con evidencias, escenas, contradicciones y correcciones; guiones anteriores completos en el contexto; veredicto por código (un bloqueante impide aprobar con nota alta); caché por hash en `data/criticas/` | Con respuestas grabadas: veredictos, tope por criterio, caché sin segunda llamada; sin presupuesto no llama ni escribe en el ledger. **Nunca probado contra la API real** |
| Corrección automática | `factory review <guion>`: crítico → corrector → crítico, máx. 2 ciclos (`config/agents.json`), luego intervención humana; versiones en `scripts/historial/` | Con respuestas grabadas: 3 evaluaciones bajas → 2 correcciones → intervención humana; una segunda ejecución no corrige más; bloqueante → corrección → 91 → aprobado |
| Etapa `review` y aprobación editorial | Migración automática de estados antiguos (audio hecho → omitida). `factory approve <id> editorial [--note]`; anular una intervención humana exige motivo. El audio exige `review` hecha | Prueba de producción: sin crítico → espera aprobación editorial → aprobada → hecha; gasto 0 |
| «Producir video» | `factory produce-script <guion>` y botón del panel: crea o reutiliza la producción del guion sin llamar al guionista | Prueba: crea una, no duplica; ledger sin cambios |
| Agentes y costos | `config/agents.json`: director, crítico y correcciones desactivados; presupuesto compartido 0 USD/día y /mes (incluye lo del guionista); tope por llamada; modelo por agente (Sonnet 5.5). Ledger con `agent` y `series`; `factory agents` y panel agregan por agente/día/mes/serie/episodio | Pruebas de valores por defecto y de los motivos de bloqueo |
| Votos | Voto del público exige recuento real; decisión editorial explícita exige motivo y queda marcada | Pruebas: sin recuento o sin motivo, error |
| Panel (estudio narrativo) | Series → Guiones (puntuación, estado, «Producir video»), ficha del guion (guion completo, comprobaciones automáticas, repetición, evaluación con evidencias, contradicciones, historial de correcciones y versiones, botones Evaluar / Revisar y corregir), Memoria narrativa (con alta de hechos firmados), Agentes (activación, modelos, presupuesto compartido con «AUTORIZO GASTO», gasto real), aprobación editorial y storyboard antes de autorizar audio, voto público o decisión editorial | `tests/panel-movil.test.ts` (Playwright, iPhone 13, se omite si no hay Playwright): vistas sin errores ni desborde horizontal, el cambio de agentes sin confirmación se rechaza y `config/agents.json` no cambia |
| Revisión | `factory reject` (archiva, no borra) y `factory revise --notes` (el guionista corrige y se reabren las etapas desde el guion) | Rechazo probado en el lote de prueba; `revise` solo con typecheck (necesita al guionista) |
| Director creativo | `factory plan`: planes de temporada en `series/<s>/temporadas/` (conflictos, arcos, reglas, misterios con pistas y revelación, información nueva por episodio); `checkSeasonPlan` (revelación sin pistas = bloqueante, contradicción con el canon, decisión sin votos dada por resuelta…); aprobación solo humana; borrador con la API solo si el agente está activado. Directrices por episodio al guionista y al crítico. Ideas repetidas (`idea-check`, ≥ 55 % → `waiting_input`, `allow-repeat`) | `tests/estudio-b.test.ts`: plan con fixture del director (borrador, no se aprueba solo, ledger sin cambios), idea repetida → producción detenida → autorizada; continuación de la decisión = «nueva». **Borrador del director nunca probado contra la API real** |
| Género y retención | `config/generos.json` (9 perfiles, reglas editoriales, no estadísticas) y `retentionCheck`: gancho tardío, revelación fuera de ventana, pistas mínimas, silencio previo, CTA excesivas/tempranas/repetidas, decisión sin dilema, ficción presentada como real (bloqueante) | Prueba automática; el piloto 3:17 no da avisos |
| Revisión factual | `claims` y `sources` en el guion para hecho histórico, divulgación y leyenda; sin fuente o sin verificación humana = bloqueante; `claims verify`. No consulta internet | Prueba automática |
| Director audiovisual | `factory av-review` y etapa storyboard: recursos inexistentes (bloqueante), ritmo, variedad, movimiento, expresiones, marcas, narración sin imagen, silencios, música, ambiente, subtítulos, estética y patrones repetidos frente al episodio anterior; `productions/<id>/direccion-audiovisual.json` | Prueba automática; piloto: 29 planos, plano medio 1,77 s, sin hallazgos |
| Audiencia | `factory audience <serie>` y panel: solo métricas importadas; «sin datos» / «muestra insuficiente» (<5); sin causalidad | Prueba con filas falsas que se borran |
| Panel (etapa B) | Crear serie y editar identidad (no sobrescribe), Director creativo por serie (directrices del próximo episodio, planes con comprobaciones, aprobar, editar JSON como borrador, empezar a mano, pedir borrador si el director está activo, misterios, decisiones, audiencia), ficha del guion con director audiovisual y revisión factual (verificar afirmaciones), «¿Se repite?» en Producir, autorizar variación de una idea repetida, resumen audiovisual al aprobar el audio | Playwright iPhone 13: vistas de temporada, guion, series y producir sin errores ni desborde; crear una serie con id existente se rechaza; con el director desactivado el botón de pago está deshabilitado |
| **V1.0 — seguimiento de hallazgos** | `revision-narrativa.json → issues`: id, origen (crítico/automático), gravedad, escenas, problema, propuesta, corrección aplicada (`fixes` del corrector), evidencia, pendiente/resuelto, reapariciones, historial. «Resuelto» solo con evidencia; un bloqueante no confirmado sigue bloqueando. `factory issues <guion>` y ficha del guion | `tests/narrativa.test.ts` y `tests/v1.test.ts` (respuestas grabadas) |
| **V1.0 — gratis antes de pagar** | `freeChecks`: memoria, decisiones, repetición, director audiovisual, validador y compilación. Con un bloqueante gratuito no se llama al crítico | `tests/v1.test.ts`: el crítico no se llama; ledger sin cambios |
| **V1.0 — guardia del corrector** | Rechaza correcciones con bloqueantes, problemas nuevos, problemas ya resueltos o más repetición; motivos por intento en `attemptErrors`; el corrector ve los episodios anteriores completos; ep01 ya no es «modelo a imitar» | `tests/v1.test.ts` |
| **V1.0 — mejor versión** | Cada versión archivada guarda su nota; si una corrección empeora, se corrige desde la mejor y al final queda la mejor. `factory restore-version` y «Recuperar» en el panel (gratis, desde la caché; en producción reabre desde la revisión y anula aprobaciones; con audio hecho, no) | `tests/v1.test.ts` (3 pruebas) |
| **V1.0 — votos y consecuencias** | `voto_inventado` (bloqueante), `decisionConsequences` obligatoria con decisión, `decision_sin_consecuencias`, `consecuencias_equivalentes`, `opciones_equivalentes`, `consecuencia_ignorada`; los episodios a mano conservan el origen del voto | `tests/v1.test.ts` |
| **V1.0 — identidad de la serie** | `series/<s>/identidad.json` (sets y palabras propios): reutilizar reparto, título, set base y formato A/B no cuenta como repetición; el crítico recibe la identidad | `tests/v1.test.ts`: copia completa sigue en «alta», mismo formato con otra situación en «baja» |
| **V1.0 — panel en Safari** | Sin `window.confirm` (diálogo propio) ni `SubmitEvent.submitter`; botón del director con estado visible (enviando, en cola, **en pausa**, trabajos delante, ejecutándose, terminado, falló con log), sin duplicados y retoma al recargar; lo mismo en Evaluar y Revisar; seguimiento, versiones e intentos rechazados en la ficha | `tests/panel-movil.test.ts` con Chromium emulando iPhone 13 y red interceptada. **WebKit/Safari real no probado aquí** |
| **V1.0 final — estructura narrativa** | Antes del guion audiovisual: estructura (premisa, conflicto, motivaciones, reglas, acontecimientos con causas, pistas, revelaciones, conocimiento por personaje, consecuencias, resolución) → comprobaciones causales gratis → crítico de estructura (mínimo 80, 1 corrección, luego persona) → guion con `story` por escena que debe cumplirla. Caché en `data/estructuras/`; `factory structure`; tarjeta en el panel | `tests/estructura.test.ts` (9 pruebas): contradicciones detectadas antes de escribir, se corrige la estructura y no el guion, reutilización sin pagar, aprobación humana, el piloto sin estructura sigue igual |
| **V1.0 final — crítico y corrector** | Crítico: `kind` (contradicción / debilidad / misterio intencional / pista deliberada / preferencia); solo las contradicciones bloquean; arreglos con reglas nuevas descartados; ±5 % en la ventana de revelación. Corrector: `rootCauses` primero, estructura corregida con las mismas comprobaciones, sin reglas nuevas; `modelComplex` opcional para ciclos con fallos lógicos. Mínimo final 85 sin cambios | `tests/estructura.test.ts` |
| **Modalidades narrativas** | `series.json → narrativeMode` (interactiva, lineal, antología, independiente); sin campo: canal «el-publico-decide» = interactiva, resto = lineal. Cambia la memoria que recibe el guionista y el crítico, los planes del director y los controles. Panel: modalidad y estado por serie; `factory mode` | `tests/interactive-audience.test.ts` (antología, independiente, valores por defecto) |
| **Series interactivas** | Un capítulo a la vez: el N solo con 1..N-1 publicados y su encuesta real cerrada con ganador (antes de cualquier gasto). Recuento por plataforma con fuente (`factory poll`, panel). Empate o cero votos: detenido. Sin decisiones editoriales. La consecuencia ganadora entra en la memoria; la perdedora, nunca. Huella `audienceBasis`: borradores anteriores al voto no se producen, evalúan ni corrigen. Director: solo el universo (reglas, verdades ocultas, misterios abiertos). Fuera de los lotes | `tests/interactive-audience.test.ts` (15: compuerta, 3:17 real cap. 2 y 3 bloqueados, recorrido completo con empate, reapertura e invalidación) y `tests/panel-movil.test.ts` (encuesta desde el iPhone) |
| **V1.0 final — panel** | La evaluación principal es la de la versión actual del guion (`contentHash`, con respaldo por versión archivada); otras en historial; «versión sin evaluar»; tira de etapas; modelos por etapa en Guionista y Agentes | `tests/estructura.test.ts` y `tests/panel-movil.test.ts` (Chromium emulando iPhone 13; Safari real no probado aquí) |
| **Archivo de series** | `data/series-archivadas.json` (no versionado). Archivar oculta la serie de producción, revisión, lotes, cola de ideas, distribución, inicio y selección; sus producciones e ideas pendientes quedan intactas y vuelven al restaurar. Sin gasto: `requireActiveSeries` en `callClaude` (antes de la API y de las respuestas grabadas), guionista, director, audio (`generateAudio`), crear/ejecutar/aprobar producciones e ideas; una producción en marcha se detiene antes de la etapa siguiente. El panel rechaza con 409 cualquier cambio en una serie archivada. Panel: Series → «Archivar todas» (escribir ARCHIVAR TODAS), «Archivar esta serie», «Series archivadas» con Restaurar. CLI: `factory archive`, `factory restore`. Se conservan motor, voces, escenarios, sonidos reutilizables, claves, presupuestos e historial de gastos | 5 pruebas sin red (archivar no cambia ni un byte de la serie; bloqueo de cada punto de gasto; lotes; archivar todas/restaurar; panel iPhone 13: archivar todas → panel vacío, 409 al escribir o cambiar la modalidad, restaurar desde el panel). `npm test` 69/69. **No probado en el servidor** |
| **V1.0 — prueba integral** | `factory prueba-integral [--panel URL] [--tests]` / `sudo cs prueba`: doctor, episodios, 0 créditos sin red, comprobaciones gratuitas y estado de revisión de cada guion, rutas del panel, `npm test` opcional; informe en `data/logs/`; comprueba que el ledger no cambió | Ejecutada aquí contra un panel local: TODO CORRECTO |
| Skills | 25 propias completas + 3 oficiales de Anthropic (versionadas) + 14 oficiales de Remotion (instaladas en local, no versionadas). Ver docs/skills-y-herramientas.md | Revisadas: sin URLs ajenas ni comandos peligrosos |

## 4. Pendiente (en orden de prioridad)

00. **Revisar y fusionar el PR del archivo de series** (`claude/archivo-series`). En el servidor: `sudo cs respaldo` → `sudo cs actualizar` → en el panel, Series → «Archivar todas las series activas» (escribe ARCHIVAR TODAS) → `sudo cs prueba`. Las series dona-tere, la-llamada, mi-serie, tres-diecisiete y voz-tumba quedan archivadas (la-llamada y mi-serie solo existen en el servidor).
0. (Hecho, PR #5 fusionado) **Revisar y fusionar el PR de modalidades narrativas** (`claude/modalidades-narrativas` → `claude/charming-dirac-itwr74`, decisión del usuario). En el servidor: `cs respaldo` → `cs actualizar` → `cs prueba`. Leer «Modalidades narrativas → Riesgos» en `docs/estudio-narrativo.md`: el ep02 de 3:17 del servidor quedará invalidado (se escribió sin resultado real).
0 a1. **3:17, en orden:** publicar el ep01 y registrar su URL → abrir la encuesta en Instagram y Facebook → registrar el recuento de cada plataforma y cerrarla (panel o `factory poll`) → rehacer el ep02 desde el resultado. Sin ganador claro, la serie queda detenida.
0 a2. Revisar la modalidad de Doña Tere y de voz-tumba (hoy lineales por defecto; las dos terminan con A/B).
0 a0. (Hecho en sesión 12) PR #4 de la estructura narrativa, fusionado.
0 a. **Primera prueba real de la estructura** con presupuesto pequeño: un guion nuevo de 3:17 o de «La lápida de mañana» desde la idea (no desde el guion viejo). Medir costo real por etapa y comprobar si la evaluación final llega a 85. Hasta entonces, **sin datos** de mejora real.
0 bis. ~~Decisión editorial del ep01 de 3:17~~ **Sustituido (sesión 13):** 3:17 es interactiva; solo vale la encuesta real (ver 0 a1).
0 ter. **Re-evaluar el ep02 en el servidor** con la V1.0 (`cs factory issues <ep02>` gratis; después `review`, con presupuesto pequeño). La caché del crítico no sirve para 3:17 porque cambió el contexto: una evaluación más se paga.
0 quater. Probar el botón del director **en Safari del iPhone** tras actualizar.
1. **Desplegar en un servidor** (el usuario no tiene computadora, solo iPhone): seguir `docs/despliegue-nube.md` (recomendado Hetzner CX33 + Tailscale). Contratar el servidor es decisión y gasto del usuario. Primera ejecución real de `instalar.sh`: corregir lo que falle con `/var/log/cartoon-studio-instalacion.log` y `cs logs`. La instalación en Windows (`docs/instalacion-windows.md`) queda para cuando tenga computadora.
2. **Primera prueba real del guionista** (decisión del usuario): clave de Anthropic + límites pequeños (p. ej. 1 USD/día, 5 USD/mes) con Sonnet 5.5. El audio automático sigue en 0 por orden del usuario: aprobar el audio de cada episodio a mano hasta comprobar el funcionamiento real.
3. **Registrar el voto del piloto** (`factory vote tres-diecisiete tres-diecisiete-ep01 A|B`) y producir el capítulo 2.
4. **Escenarios nuevos por código** (skill environment-designer): el guionista solo usa los 6 sets del catálogo.
5. **Aprobaciones pendientes** de dona-tere-ep01 y voz-tumba-ep01 (textos de voz-tumba en borrador).
6. **Skills que faltan**: series-creator, episode-creator, sound-designer, video-editor, thumbnail-designer, monetization-manager, copyright-review, security-review, performance-optimizer.
7. **Estimador con consumo observado** (`config/pricing.json → elevenlabs.observed`).
8. Subagentes en `.claude/agents/`; biblias de dona-tere y voz-tumba; `docs/integraciones.md`; portada automática mejor; velocidad de render; README.

## 4 bis. Costo por video (medido en el piloto)

| Concepto | Cota superior (`estimate`) | Real (cabecera `character-cost`) |
|---|---|---|
| Voces `eleven_v3`, 16 líneas, 750 caracteres | 750 | **300** (≈0,4/carácter) |
| 8 efectos nuevos, 29,5 s (+4 reutilizados gratis) | 1180 | **295** (≈10/s) |
| 2 músicas, 53 s | 798 | sin cabecera: ~800 (estimado) |
| **Total** | 2728 | **≈1400 créditos ≈ 0,25 USD** (Creator: 22 USD/121 000) · 0,28 USD (Starter) |

Informe completo por servicio (ElevenLabs real/estimado, Claude «sin datos», Remotion, GitHub LFS): `productions/tres-diecisiete-ep01/costos.md`.

Render y QC: locales, sin costo de API. Un re-render, un cambio de encuadre o de guion sin texto nuevo cuesta 0 créditos (caché por hash).

## 5. Errores y limitaciones conocidas

0. **3:17 ep01 (análisis de desarrollo, no del crítico):** una misma voz `otra` suena detrás de la puerta y susurrando dentro de la casa; la revelación habla de «dos» con tres presencias; «lleva días viviendo en su casa» no tiene pistas previas; la decisión A/B no tiene votos. Detalle en `docs/estudio-narrativo.md`. El ep02 «Esta vez, tú estás afuera» se generó en el servidor y **no está en GitHub**: no se ha visto ni evaluado.
1. **Arreglado:** la caché de voces de dona-tere quedó invalidada por el campo `tempo` añadido al hash en la sesión 2, lo que habría costado 356 créditos. Ahora se aceptan los hashes anteriores (`legacyHashes` en `audio-plan.ts`).
2. **Formato de píxel:** los MP4 salen en `yuvj420p` (rango completo) por los fotogramas JPEG de Remotion. QC lo marca como aviso. Arreglo posible: renderizar con `imageFormat: 'png'` (más lento) o recodificar en el masterizado.
3. **Saldo de ElevenLabs:** la clave no tiene el permiso `user_read`, así que `/v1/user/subscription` devuelve 401. Los costos son estimaciones de `config/pricing.json` (verificación parcial) más las cabeceras de la API.
4. **Licencia de Remotion:** gratis para personas y empresas de hasta 3 personas. Más allá hace falta una licencia de empresa; para automatización, la opción «Automators». Ver remotion.dev/docs/license.
5. **Monetización y plataformas:**
   - TikTok Creator Rewards exige videos de más de 1 minuto y no incluye a El Salvador.
   - La API de TikTok sin auditoría solo publica en privado.
   - Ver `docs/research/plataformas-y-apis.md`, en especial la sección NO VERIFICADO.
6. **Zona segura:** el subtítulo inferior queda a y≈1430–1620 px. Es una guía práctica, no oficial, y QC lo deja para revisión humana.
7. Remotion imprime avisos de memoria (`Detected differing memory amounts`) y líneas `[Tab 1 …react-dom…]` durante el render. Son ruido y no afectan al resultado.
8. Los textos de publicación de voz-tumba-ep01 son un **borrador automático**. Hay que revisarlos con las skills de estrategia antes de aprobar. Los de tres-diecisiete-ep01 ya están redactados (`publish/copy.json`, `draft: false`).
9. **Arreglado:** el chequeo de «palabra repetida» de QC usaba `\w` y marcaba «subía a» como «a a»; ahora usa `\p{L}`.
10. **Encuadres tras desplazamientos:** un plano `closeup` de un actor que camina dentro de la escena encuadraba su posición inicial. Ahora el compilador avisa y se resuelve con `"subject": "actor@marca"`.
12. **Resuelto (sesión 5):** el MP4 y los 30 WAV del piloto están en **Git LFS** por decisión del usuario (`cartoon-studio/.gitattributes`, solo rutas del piloto; excepciones en `.gitignore`). 51,8 MB de los 10 GB gratis de GitHub; cada descarga completa del MP4 gasta ~24 MB de los 10 GB/mes de ancho de banda del dueño. **El repositorio es público**: cualquiera con el enlace puede descargar esos archivos, y borrar objetos LFS de GitHub exige contactar a soporte o borrar el repositorio. Para un episodio nuevo: añadir sus rutas a `.gitattributes` y `.gitignore` solo si el usuario lo pide.
13. **Permisos de la clave de ElevenLabs:** sin `user_read` ni `speech_history_read` (401). No se puede leer saldo ni historial; el costo de música queda estimado.
14. **Caption de TikTok duplicaba los hashtags** cuando el texto ya los traía. Arreglado en `buildPackages` (`withTags`).
11. **Voces del piloto elegidas por descripción** (Nicole y Amelia, voice library).
15. **Estado «published» de una producción** significa «exportación manual preparada», no que esté en una red. El panel lo muestra como «kit de publicación listo»; lo publicado de verdad es lo que tiene URL registrada.
16. **Créditos del mes** en el panel usan el costo informado por la API cuando existe (antes sumaba la estimación y daba 2728 en vez de ≈1400).
25. **Archivo de series sin probar en el servidor** (sesión 14): probado sin red y con el panel en Chromium (iPhone 13), no en Safari real ni en Hetzner. El registro de archivo es estado del servidor: no viaja con Git ni con `cs actualizar`, sí con `cs respaldo` (carpeta data/). Una prueba (`estructura.test.ts`, «estructura insuficiente…») falló una vez de forma intermitente con toda la batería en paralelo y pasó sola y en las dos corridas completas siguientes; no se encontró relación con este cambio.
24. **Modalidades e interactividad sin probar en el servidor** (sesión 13): todo probado sin red, con una serie y una publicación temporales en la base de datos local. Las instrucciones nuevas del generador de estructura no tienen todavía datos de efecto real.
23. **Estructura narrativa sin probar con la API real** (sesión 12): el formato, las comprobaciones causales, la corrección de la estructura y la reutilización están probados con respuestas grabadas. Que la nota final suba hasta 85 está por comprobar en el servidor. Los guiones del ep02 de 3:17 y de «La lápida de mañana» no están en GitHub: no se usaron ni se reprodujeron.
17. **Guionista sin probar con la API real.** El formato de respuesta, el bucle de reparación y el registro de costos están probados con respuestas grabadas; la calidad de los guiones generados está por validar.
18. **Arreglado para Windows:** la CLI y los scripts del pipeline comparaban `import.meta.url` con `file://${argv[1]}`, que en Windows nunca coincide (no se habría ejecutado ningún comando). Ahora usan `pathToFileURL`. Las rutas guardadas en `state.json` y en el ledger usan siempre `/`.
19. **Panel en HTTP:** en la wifi de casa el panel va sin cifrar (el token viaja en claro por la red local). Aceptable en una red privada de confianza; fuera de casa usar una VPN (Tailscale) y nunca abrir el puerto en el router.
21. **Navegador de Remotion en este entorno de Claude:** `remotion.media` (descarga de Chrome headless) no está permitido por la red del contenedor de Claude Code; aquí se usa el de Playwright vía `REMOTION_BROWSER`. En un servidor normal `entrypoint.sh` lo descarga.
22. **Respaldo en el mismo disco del servidor:** `cs respaldo` protege de errores, no de perder el servidor. Activar las copias del proveedor.
20. **Servicio de Windows ligado a la sesión:** arranca al iniciar sesión (no al encender) porque las claves están cifradas con DPAPI para el usuario. Si el equipo se suspende, el render se corta: el asistente ofrece desactivar la suspensión con el equipo enchufado.

## 6. Cómo continuar sin repetir trabajo

```bash
cd cartoon-studio
npm run -s factory -- status                 # producciones y su etapa
npm run -s factory -- help                   # todos los comandos
npm run -s factory -- run <id>               # reanudar
DASHBOARD_TOKEN=<16+ caracteres> npm run dashboard   # panel: http://127.0.0.1:4310 (ver deploy/README.md para el iPhone)
```

- **Producir sin gastar:** `FACTORY_OFFLINE=1 ELEVENLABS_API_KEY=x npm run -s factory -- produce <brief.json>`. Se detiene en `approval_budget` si hace falta generar algo.
- **Producir de verdad:** `factory approve <id> presupuesto --credits N` (decisión del usuario) y luego `ELEVENLABS_API_KEY=proxy-injected npm run -s factory -- run <id>`.
- **Briefs** de los episodios existentes: `productions/briefs/*.json`.
- **Medios en Git LFS:** tras clonar, `git lfs install && git lfs pull` (o `git lfs pull --include "cartoon-studio/entregas/*"` para solo el MP4). Sin eso, los WAV/MP4 del piloto son punteros de texto.
- **Ver el piloto en el iPhone:** Safari → `https://github.com/mmmmm26-ux/futbol-libre/blob/claude/charming-dirac-itwr74/cartoon-studio/entregas/tres-diecisiete-ep01-la-mirilla.mp4` → «View raw»/descargar, o directo: `https://media.githubusercontent.com/media/mmmmm26-ux/futbol-libre/claude/charming-dirac-itwr74/cartoon-studio/entregas/tres-diecisiete-ep01-la-mirilla.mp4` (verificado: 31 objetos LFS en el servidor, MP4 de 24 302 817 bytes).
- **Red del entorno en la nube:** se añadió `lfs.github.com` a los hosts permitidos (aprobado por el usuario) para poder subir LFS.
- **Servidor en la nube:** `docs/despliegue-nube.md` (`deploy/nube/`, administración con `sudo cs <orden>`). Para probar la imagen en el contenedor de Claude: `docker build --network host --build-arg https_proxy=$HTTPS_PROXY --secret id=ca,src=/root/.ccr/ca-bundle.crt` (hay que arrancar `dockerd` a mano) y montar `/opt/pw-browsers` con `REMOTION_BROWSER`.
- **Windows:** `docs/instalacion-windows.md` (clonar en `C:\CartoonStudio`, `windows\INSTALAR.cmd`). Diagnóstico en cualquier sistema: `npm run -s factory -- doctor --online`.
- **Pausa:** `factory pause` / `factory resume` (o botones del panel).
- **Estudio narrativo:** `factory memory|repetition|critique|review|produce-script|agents`, `approve <id> editorial`, `vote … --editorial --note`. Guía: `docs/estudio-narrativo.md`. Pruebas sin red del crítico/corrector: `FACTORY_CRITIC_FIXTURE` y `FACTORY_CORRECTOR_FIXTURE` (archivos JSON con respuestas sucesivas).
- **Fábrica autónoma (sin gasto por defecto):**
  - `factory idea add <serie> "idea"` → `factory daily --dry-run` (plan) → `factory daily --count 3` (lote).
  - `factory write <serie> --idea "…"` escribe un guion suelto.
  - `factory reject <id> --reason "…"`, `factory revise <id> --notes "…"`, `factory vote <serie> <ep> A`.
  - Límites: `config/writer.json` (`maxUsdPerDay`, 0 = apagado) y `config/schedule.json` (`budget` + `setBy`). Solo una persona los sube.
  - Pruebas sin red del guionista: `FACTORY_OFFLINE=1 FACTORY_WRITER_FIXTURE=<respuestas.json>`.
- **Subtítulos:** `factory subtitles <episodio.json> [--out carpeta]` (también los escribe la etapa `packages` en `publish/subtitulos.srt|vtt`).

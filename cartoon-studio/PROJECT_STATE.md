# PROJECT_STATE — Cartoon Studio

> Memoria del proyecto: léela primero y actualízala al cerrar cada bloque.
> Última actualización: 2026-12-13. Rama: `claude/charming-dirac-itwr74`.

## 1. Objetivo

Una fábrica audiovisual que, a partir de una orden como «Genera dos episodios originales de terror psicológico de 60 s, prepara TikTok, Facebook, Instagram y YouTube y déjalos pendientes de aprobación», coordine todas las etapas: investigación → guion → storyboard → costos → aprobación → audio → animación → render → QC → portada → paquetes → aprobación → distribución → métricas → aprendizaje.

Producido hasta hoy (no se toca):

| Serie | Episodio | Archivo | Estado |
|---|---|---|---|
| Doña Tere y los pedidos de medianoche (`dona-tere`) | ep01 «Dos de queso», 67,7 s | `entregas/dona-tere-ep01-dos-de-queso.mp4` | Entregado; producción `dona-tere-ep01` en espera de **aprobación final** |
| Historias prohibidas de Lovecraft (`voz-tumba`) | ep01 «La voz debajo de la tumba», 61,7 s | `entregas/voz-tumba-ep01-la-voz-debajo-de-la-tumba.mp4` | Entregado; producción `voz-tumba-ep01` en espera de **aprobación final** |

## 2. Arquitectura

```
cartoon-studio/
├─ src/                    Remotion (React + SVG)
│  ├─ characters/          rig FK (rig, parts, actions, props), DonaTere, Gentleman (carter, warren)
│  ├─ sets/                SetModule por capas + marks, cameras, stateKeys, eventKeys, depthScale
│  ├─ engine/              Episode, Cover (portadas), Subtitles, overlays, fonts, registry, types
│  └─ Root.tsx             composiciones Episode, Cover, RigTest
├─ pipeline/               audio (ElevenLabs + FFmpeg), timeline, render, still, produce
│  └─ lib/                 elevenlabs (FACTORY_OFFLINE), audio-plan (caché por hash y reutilización entre episodios),
│                          ledger (data/ledger.jsonl), pricing (config/pricing.json), build-timeline, ffmpeg
├─ factory/                fábrica (CLI: npm run -s factory -- <cmd>)
│  ├─ cli.ts, commands.ts  comandos (ver docs/fabrica-interfaces.md)
│  └─ lib/                 catalog, validate, script (guion→episodio), preview, proposal, channels,
│                          production (máquina de 20 etapas), qc, publish, analytics, db (node:sqlite)
├─ dashboard/server/       API del panel (http nativo, token, cola de trabajos, medios con Range)
├─ config/                 pricing.json, channels/*.json (8 canales: 2 activos, 6 plantillas)
├─ series/<serie>/         series.json (reparto, voces, estilo), episodes/*.json, scripts/*.script.json
├─ productions/<id>/       brief, state.json, log.jsonl, qc.md/json, publish/<plataforma>/, work/ (ignorado)
├─ data/                   ledger.jsonl (versionado), factory.db y backups (ignorados)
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

**Producción:** `productions/<id>/state.json` se escribe de forma atómica y tiene un bloqueo por pid. `run` reanuda desde la primera etapa que no esté terminada. Las etapas humanas se detienen en `waiting_input` o `waiting_approval`.

## 3. Funcionalidades terminadas y verificadas

| Área | Qué hay | Cómo se probó (resultado real) |
|---|---|---|
| Catálogo | `factory catalog`: 3 personajes, 26 acciones, 15 expresiones, 7 objetos, 4 sets con marcas, encuadres y estados | Ejecutado |
| Validador | Referencias, anclas de palabra, tiempos, ritmo, solapes de voz y duración real | Los 2 episodios: OK, 0 errores |
| Estimación | `factory estimate`: créditos por generar, en caché o reutilizables | voz-tumba: 37 en caché, 0 créditos; dona-tere: 29 en caché, 0 créditos (tras el arreglo 5.1) |
| Presupuesto | `FACTORY_MAX_CREDITS` frena antes de pagar; `FACTORY_OFFLINE=1` bloquea toda llamada | Producción de prueba bloqueada correctamente |
| Ledger | `data/ledger.jsonl` registra cada generación o reutilización, con cabeceras de la API | Se importa a la base de datos con `db import-ledger` |
| Compilador | `factory compile` (ScriptDef → EpisodeDef + validación + chequeo editorial) | `tests/fixtures/mini.script.json`: 0 errores |
| Previsualización | `storyboard` (1 cuadro por plano, PNG y HTML) y `preview` (animatic 540×960 sin voces), 0 créditos | Storyboard de 5 cuadros en 11 s; animatic en 18 s |
| Propuestas | `proposal check`: campos obligatorios, fuentes y derechos | Typecheck |
| Canales | 8 en `config/channels/`. Activos: historias-prohibidas-lovecraft, dona-tere. Plantillas sin episodios: historias-desconocidas-el-salvador, leyendas-salvadorenas, el-publico-decide, misterios-historicos, curiosidades-cientificas, filosofia-psicologia-animada | `factory channels`. Producir en una plantilla da error |
| Orquestador | `produce` (individual o por lote), `run --from/--until/--force`, `status`, `approve`, `attach` | Lote `produce` con los 2 briefs de `productions/briefs/`: ambos llegaron a `approval_publish` con 0 créditos (QC sin fallos bloqueantes; masters de 61,70 s y 67,70 s). Una aprobación menor que la estimación se rechaza |
| QC | `qc.json` y `qc.md`: resolución, fps, códec, duración, LUFS, pico real, negros, congelados, validación, gancho, ritmo, subtítulos, costo, derechos y 6 puntos de revisión humana | Sobre el master de voz-tumba: sin fallos bloqueantes; −14,39 LUFS y −1,25 dBTP |
| Portada | Composición `Cover`: fotograma real sin subtítulos + título de la serie; `cover.jpg` y recorte de grilla 3:4 | Generada para voz-tumba-ep01 |
| Paquetes | `publish/{tiktok,facebook,instagram,youtube}/package.json` y `caption.txt`, `copy.json`, `PUBLICAR.md`, validados con los límites verificados | Generados para voz-tumba-ep01, con textos en **borrador automático** |
| Distribución | Solo con aprobación registrada. Sin adaptadores de API habilitados, queda en exportación manual. Hash del video contra duplicados. `factory published` registra el enlace | Código con typecheck; no ejecutado (falta aprobación) |
| Analítica | `metrics import` (CSV a campos normalizados, la fila cruda se guarda), `analyze` (compara dentro de cada plataforma, muestra mínima de 5), `finance`, `revenue add` | Typecheck; sin datos reales todavía |
| Base de datos | `data/factory.db`: productions, stage_runs, costs, publications, metrics, retention, revenue, experiments, audit_log; `db backup` | Se crea y sincroniza en cada etapa |
| API del panel | `npm run dashboard`: overview, canales (editar), series, producciones (crear, ejecutar en cola, aprobar con confirmación, adjuntar), guion (guardar y compilar), biblioteca, distribución, analítica, finanzas, configuración, `/media` con Range | Typecheck; **sin interfaz todavía** |
| Skills | 25 propias completas + 3 oficiales de Anthropic (versionadas) + 14 oficiales de Remotion (instaladas en local, no versionadas). Ver docs/skills-y-herramientas.md | Revisadas: sin URLs ajenas ni comandos peligrosos |

## 4. Pendiente (en orden de prioridad)

1. **Interfaz del panel** (`dashboard/public/index.html`, `app.js`, `styles.css`). La API ya existe. Diseño decidido: estilo «mesa de luz» de animación, Oswald para títulos y cifras, y una tira de 20 celdas por producción como hoja de exposición. Cada función no disponible se marca como tal.
2. **Skills que faltan** (los subagentes se cortaron por el límite de uso):
   - series-creator, episode-creator
   - sound-designer, video-editor, thumbnail-designer
   - monetization-manager
   - copyright-review, security-review, performance-optimizer

   Sus carpetas existen vacías. Escríbelas con el mismo formato que las demás: responsabilidad, «No hace», entradas, proceso, salidas, ejemplo, criterios y errores.
3. **Subagentes** en `.claude/agents/`: investigador, guionista, director, QC y publicador, con la tabla de coordinación de etapas.
4. **Biblias visuales** en `series/<serie>/biblia.md` para dona-tere y voz-tumba (plantilla en la skill art-director).
5. **docs/integraciones.md**: alta de apps, permisos, auditoría y renovación de tokens para TikTok, Meta, Instagram y YouTube. El código ya lo cita.
6. **Pruebas automáticas** con node:test (`tests/*.test.ts`): compilador, validador, propuesta, canales, CSV y máquina de etapas en modo offline.
7. **Objetivo final:** dos episodios originales de terror psicológico de 60 s.
   - Hacen falta sets y personajes nuevos para que no sean casi idénticos: originalidad (YouTube «contenido inauténtico») y variedad.
   - Flujo: propuesta → guion → `produce` → aprobación de presupuesto (los créditos los aprueba el usuario) → … → `approval_publish`.
8. **Portada:** elegir un fotograma con personaje en primer plano. Hoy toma el plano más cercano al 40 % de la duración.
9. Actualizar el README con la fábrica.

## 5. Errores y limitaciones conocidas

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
8. Los textos de publicación de voz-tumba-ep01 son un **borrador automático**. Hay que revisarlos con las skills de estrategia antes de aprobar.

## 6. Cómo continuar sin repetir trabajo

```bash
cd cartoon-studio
npm run -s factory -- status                 # producciones y su etapa
npm run -s factory -- help                   # todos los comandos
npm run -s factory -- run <id>               # reanudar
DASHBOARD_TOKEN=<16+ caracteres> npm run dashboard   # API del panel (la interfaz está pendiente)
```

- **Producir sin gastar:** `FACTORY_OFFLINE=1 ELEVENLABS_API_KEY=x npm run -s factory -- produce <brief.json>`. Se detiene en `approval_budget` si hace falta generar algo.
- **Producir de verdad:** `factory approve <id> presupuesto --credits N` (decisión del usuario) y luego `ELEVENLABS_API_KEY=proxy-injected npm run -s factory -- run <id>`.
- **Briefs** de los episodios existentes: `productions/briefs/*.json`.

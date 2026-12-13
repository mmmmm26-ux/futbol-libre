# Estudio narrativo — memoria, crítico, correcciones y aprobación editorial

Rama de desarrollo: `claude/estudio-inteligente` (PR hacia `claude/charming-dirac-itwr74`). No se despliega solo: el servidor sigue en la rama anterior hasta que una persona lo actualice.

## Qué resuelve

Un guion puede compilar y renderizar bien y aun así ser incoherente: una presencia que habla desde dos sitios, una revelación sin pistas, un capítulo 2 que repite el 1. Esta capa revisa la **historia** antes de gastar en audio.

```
guion (writer o persona)
   │
   ▼
etapa «review» (nueva, entre script y storyboard; ninguna etapa de pago la precede)
   ├─ comprobaciones automáticas (gratis): memoria narrativa + repetición
   ├─ crítico independiente (API, solo si está activado y hay presupuesto)  ── caché por hash
   │     total < 85 o bloqueante → corrector (API) → crítico … máx. 2 ciclos
   └─ resultado:
        aprobado                → sigue la producción
        sin crítico             → espera aprobación editorial de una persona
        intervención humana     → espera: corregir con notas, rechazar o anular con motivo
        bloqueado (automático)  → igual que intervención humana
```

El audio (`audio`) se niega a correr si `review` no está hecha u omitida. La aprobación de presupuesto sigue siendo humana y aparte.

## Memoria narrativa (`factory/lib/memory.ts`)

Por serie. Se reconstruye en cada consulta a partir de:

| Fuente | Dónde | Quién la escribe |
|---|---|---|
| Guiones | `series/<s>/scripts/*.script.json` | guionista / persona |
| Estado de cada episodio | `productions/*/state.json` y la tabla `publications` | la fábrica |
| Votos y decisiones editoriales | `series/<s>/votos.json` | persona (`factory vote`) |
| Aportes por episodio | `series/<s>/memoria/<episodio>.json` | guionista y corrector (campo `memory` de su respuesta) |
| Hechos manuales | `series/<s>/memoria/manual.json` | persona (`factory memory add`, panel) |

Contenido: cronología, estado físico y psicológico de personajes, relaciones, qué sabe cada personaje, lo que el espectador aún no sabe, objetos y su ubicación, reglas del universo, pistas, misterios (abiertos/resueltos), conflictos, presencias (quién habla o aparece y **desde dónde**), decisiones del público y problemas registrados.

**Estados de un hecho:**

| Estado | Cuándo |
|---|---|
| `canon` | El episodio está **aprobado** (`approvals.publicacion` o `editorial`) o **publicado** (URL registrada), o lo fijó una persona |
| `draft` | El episodio no está aprobado |
| `hypothesis` | Propuesta de un agente (director, crítico) que nadie confirmó |
| `discarded` | El episodio fue **rechazado**. Nunca pasa a canon automáticamente |

Los agentes no pueden declarar canon: `normalizeDelta` lo baja a `draft` y `upsertManual` desde un agente lo baja a `hypothesis`.

**Comprobaciones automáticas** (`checkScriptAgainstMemory`, gratis):

| Código | Gravedad | Qué detecta |
|---|---|---|
| `identidad_ambigua` | grave | Un mismo hablante suena desde lugares distintos (p. ej. detrás de la puerta y susurrando al oído) sin que el guion lo justifique |
| `decision_sin_votos` | grave | El episodio anterior terminó en una decisión que **no tiene votos registrados**: el guion no puede darla por resuelta |
| `decision_registrada` | menor | Recuerda qué opción ganó (público o editorial) para continuarla |
| `personaje_muerto` | bloqueante | Aparece un personaje que la memoria canon da por muerto |
| `revelacion_sin_pistas` | grave | El guionista declaró una revelación sin pistas previas |
| `pistas_no_registradas` | menor | El episodio no registró sus pistas en la memoria |
| `repeticion_alta` | grave | Repetición alta con un episodio anterior (ver abajo) |

## Repetición entre episodios (`factory/lib/repetition.ts`)

Sin llamadas de pago. Compara con cada episodio anterior: palabras de contenido (sin las «firmas» de la serie, como «3:17»), motivos visuales (sets, estados del set, objetos en mano), lugares de las voces y forma de la decisión final. Puntuación 0–1: `alta` ≥ 0,5, `media` ≥ 0,35.

```bash
npm run -s factory -- repetition series/tres-diecisiete/scripts/<ep02>.script.json   # sale con código 2 si es «alta»
```

## Crítico independiente (`factory/lib/critic.ts`)

Llamada separada a la API (no es el guionista evaluándose). Rúbrica sobre 100: lógica y causalidad 20, continuidad 20, originalidad 15, retención y suspenso 15, evolución 10, psicología de personajes 10, diálogos 5, impacto emocional 5. Cada criterio trae evidencias; cada problema, gravedad, escenas, contradicción y corrección propuesta.

- **Contexto:** biblia, memoria (con borradores marcados), **guiones completos** de los episodios anteriores no rechazados (hasta ~120 000 caracteres; si no caben, los más antiguos van resumidos y se indica), comprobaciones automáticas y el guion.
- **Veredicto calculado por código**, no por el modelo: un hallazgo bloqueante (del crítico o automático) bloquea **aunque la nota sea alta**; < mínimo → corregir; si no, aprobado. Los criterios que el crítico no puntúa cuentan 0.
- **Caché:** `data/criticas/<serie>/<guion>/<hash>.json`. El hash incluye guion, contexto, modelo y rúbrica: la misma evaluación no se paga dos veces.

## Corrección automática (`factory/lib/review.ts`)

`reviewAndCorrect`: crítico → si no aprueba, corrector (el guionista con las observaciones, agente `corrector`) → crítico… hasta `review.maxCorrectionCycles` (2 por defecto, contando todas las ejecuciones del mismo guion). Después, **intervención humana**. Cada versión se archiva en `series/<s>/scripts/historial/<id>.vN.script.json` (+ `.meta.json`); nunca se pisa una versión anterior. Historial en `productions/<id>/revision-narrativa.json` (o `data/criticas/.../revision.json` si el guion no tiene producción).

Si el corrector cambia el guion dentro de una producción, las etapas posteriores vuelven a `pending` y se borran las aprobaciones de presupuesto y editorial.

## «Producir video» con un guion existente

```bash
npm run -s factory -- produce-script series/<s>/scripts/<id>.script.json [--run]
```

Crea la producción (o reutiliza la que ya tiene ese guion) **sin llamar al guionista**. En el panel: botón «Producir video» en cada guion sin producción (Series → serie → Guiones, o la ficha del guion).

## Agentes y costos (`config/agents.json`, `factory/lib/agents.ts`)

| Agente | Por defecto | Uso |
|---|---|---|
| Guionista | límites propios en `config/writer.json` (0) | escribir guiones |
| Director creativo | desactivado | proponer planes de temporada (borrador; lo aprueba una persona) |
| Crítico | desactivado | evaluar |
| Correcciones | desactivado | reescribir con las observaciones |

- **Presupuesto compartido** (USD por día y por mes, ambos 0): suma lo gastado por **todos** los agentes, guionista incluido. Un agente solo llama si está activado, el presupuesto compartido es mayor que 0 y lo gastado + su tope por llamada cabe.
- **Tope por llamada** (`maxUsdPerCall`): si el contexto estimado lo supera, no se llama.
- Modelo por agente: Sonnet 5.5 por defecto; cualquier modelo con tarifa en `config/writer.json → pricesUsdPerMTok`.
- Cambiar cualquier cosa desde el panel exige nombre y «AUTORIZO GASTO» (queda en `audit_log`).
- Cada llamada queda en `data/ledger.jsonl` con `agent`, `series`, episodio y USD reales (precio por token de la respuesta). `factory agents` y el panel (Más → Agentes) lo agregan por agente, día, mes, serie y episodio.

## Votos del público y decisiones editoriales

`factory vote <serie> <episodio> <A|B> --tally "A 120 · B 80"` registra votos **reales** (el recuento es obligatorio). Si no hubo votos, la alternativa explícita es `--editorial --note "motivo"`: queda marcada como DECISIÓN EDITORIAL y el guionista lo sabe. Sin ninguna de las dos, el siguiente guion recibe el aviso `decision_sin_votos` y no puede inventar un resultado.

## Aprobación editorial

`factory approve <id> editorial [--note "…"]` o el panel (ficha de la producción). Sin crítico basta la aprobación. Si el crítico pidió intervención humana o hay un bloqueante automático, la nota es obligatoria y se guarda como «ANULA REVISIÓN: …».

## Comandos

| Comando | Gasta |
|---|---|
| `memory <serie> [--json]` · `memory add <serie> <tipo> '{json}' --by nombre` | No |
| `repetition <guion>` | No |
| `critique <guion> [--force] [--json]` | Solo si el crítico está activado (si no, muestra las comprobaciones gratuitas) |
| `review <guion> [--production id] [--no-correct]` | Crítico y corrector, dentro del presupuesto |
| `produce-script <guion> [--by nombre] [--run]` | No (el audio sigue pidiendo aprobación) |
| `agents [--json]` | No |
| `approve <id> editorial [--note "…"]` | No |
| `vote <serie> <ep> <A\|B> --tally "…"` · `--editorial --note "…"` | No |

## Caso de prueba: 3:17, capítulo 1 «La mirilla»

Análisis hecho **durante el desarrollo** (lectura del guion + comprobaciones automáticas). **No es una evaluación del crítico**: el crítico no se ha ejecutado contra la API.

| Hallazgo | Evidencia | Detectado por |
|---|---|---|
| Dos presencias comparten una identidad | El hablante `otra` suena **detrás de la puerta** (s3, s4, s7 «¡Lucía, ábreme!») y **en susurro cercano** dentro de la casa (s7 «No le abras», fx `whisper_close`). La biblia permite además ver a `lucia_otra` como ojos en la oscuridad del cuarto. El espectador no puede saber si es la misma entidad en dos sitios o dos entidades | `identidad_ambigua` (s3, s4, s7) |
| La revelación cuenta dos cuando hay tres | s8: «Una de las dos es Lucía. La otra lleva días viviendo en su casa». En escena hay tres presencias: Lucía, la de afuera y la voz del dormitorio | Lectura (lo confirmaría el crítico) |
| «Lleva días» sin pistas | Nada antes de s8 sugiere que alguien vive en la casa desde hace días. La única pista es la nota de la refrigeradora; la narración dice «Era su letra» pero no lee su contenido (la estructura dice «No le abras. Ya está adentro», el espectador no lo oye) | Lectura; `pistas_no_registradas` |
| Decisión sin votos | A «Abrir la puerta» / B «Entrar al cuarto». No existe `series/tres-diecisiete/votos.json` | `decision_sin_votos` en el ep02 |

Estado del episodio en la memoria: **aprobado** (canon). Sus hechos son canon aunque tengan estos problemas: el capítulo 2 debe resolverlos con pistas, no contradecirlos. Una corrección del ep01 ya publicado no se hace en automático.

**Capítulo 2 «Esta vez, tú estás afuera».** Se generó directamente en el servidor y no está en GitHub; no se inventa ni se sobrescribe. Al actualizar el servidor, ejecutar allí:

```bash
sudo cs factory repetition series/tres-diecisiete/scripts/<archivo-del-ep02>.script.json
sudo cs factory critique   series/tres-diecisiete/scripts/<archivo-del-ep02>.script.json   # gratis sin crítico: muestra las comprobaciones automáticas
```

La repetición marca explícitamente los motivos compartidos con el ep01: la nota (por palabras: «nota», «letra», «refrigeradora»; en el ep01 no es un objeto del set), la mirilla (`set:peephole_view`), los estados del set (`estado:knock`, `estado:bedroom`, `estado:eyes`…), los lugares de las voces (detrás de una puerta, susurro cercano) y la misma forma de decisión (mismo número de opciones y al menos la mitad de las palabras de las etiquetas o de los íconos en común, p. ej. puerta/cuarto). Si el ep02 continúa la decisión A o B sin votos registrados, aparece `decision_sin_votos`: hay que registrar los votos reales o una decisión editorial con motivo.

## Etapa B: director creativo, género, veracidad, director audiovisual y audiencia

### Director creativo (`factory/lib/director.ts`)
- **Plan de temporada** en `series/<s>/temporadas/t<N>.json` (historial en `temporadas/historial/`): conflicto central y secundarios, arcos de personajes, reglas del universo, misterios con los episodios donde se siembran pistas y donde se revelan, y por episodio su función, la **información nueva** que aporta, pistas, revelaciones y consecuencias.
- `checkSeasonPlan` (gratis) detecta: episodios sin información nueva, revelaciones sin pistas previas (bloqueante), repeticiones dentro del plan, contradicciones con el canon de la memoria, decisiones sin votos que el plan da por resueltas y personajes que no existen.
- Un plan **nunca** se aprueba solo: lo aprueba una persona (`plan approve` o el panel) y no puede tener bloqueantes. El borrador del director (`plan draft`) es una llamada de pago que solo ocurre si el agente está activado y hay presupuesto; también se puede escribir a mano (gratis) con `plan import` o desde el panel.
- **Directrices por episodio** (`episodeDirectives`): lo que el plan aprobado pide al episodio N, más los misterios abiertos, la decisión pendiente y el perfil del canal. Las reciben el guionista y el crítico.
- **Ideas repetidas** (`ideaSimilarity`): antes de escribir, compara la idea con los guiones (logline, gancho y premisa), la cola de ideas y los episodios ya planificados, sin contar nombres del reparto. «Repetida» (≥ 55 %) detiene la producción en `waiting_input`; una persona puede rechazarla o autorizar la variación (`allow-repeat`). El panel tiene el botón «¿Se repite?» en Producir.

### Género y retención (`config/generos.json`, `factory/lib/genres.ts`)
Cada serie tiene un género (series.json → `genre`, o el mapa del archivo, o el del canal). El perfil fija: segundo máximo del gancho, ventana de la revelación, pistas mínimas antes de revelar, silencio previo, número y posición de las llamadas a la acción, si exige decisión y si exige revisión factual. Son **reglas editoriales**, no estadísticas. `retentionCheck` las aplica con tiempos estimados por el texto: gancho tardío, revelación fuera de ventana, pocas pistas, falta de silencio previo, CTA excesivas, tempranas o repetidas, decisión sin dilema y `promesa_enganosa` (bloqueante: ficción presentada como hecho real).

### Revisión factual (`factory/lib/factual.ts`)
Para `hecho_historico`, `divulgacion` y `leyenda`, separada de la revisión de ficción. El guion debe declarar `sources` (con URL) y `claims` (`hecho`, `hipotesis`, `leyenda`, `ficcion`, `opinion`, con sus fuentes). Son bloqueantes: sin fuentes, sin afirmaciones registradas, afirmación sin fuente y afirmación de hecho **sin verificar por una persona** (`claims verify <guion> <id> --by` o el panel). La fábrica **no consulta internet**: si falta una fuente, se detiene y la pide; no inventa referencias. Una leyenda contada como hecho y un narrador con afirmaciones de hecho no registradas son avisos.

### Director audiovisual (`factory/lib/av-director.ts`)
Revisión gratuita antes del render, en la etapa storyboard y en la ficha del guion: recursos inexistentes (bloqueante, con la lista de lo que falta programar), planos largos o ritmo lento, encuadres y movimientos monótonos o sin justificación, expresiones incoherentes con la emoción, personajes inmóviles, marcas inexistentes, narración que nombra un lugar que no se ve, ausencia de silencios, música o ambiente, subtítulos largos o rápidos, estética mezclada y **patrones repetidos respecto del episodio anterior** (mismo cierre, mismos planos). El informe va a `productions/<id>/direccion-audiovisual.json`. Un bloqueante detiene la producción antes del audio.

### Audiencia (`audienceInsights`)
Lee solo métricas importadas en la base de datos (última ventana por publicación): vistas, finalización, % visto y compartidos por 1000, por plataforma, y la mayor caída de retención si hay curva. Con menos de 5 publicaciones dice «muestra insuficiente»; sin métricas, «sin datos». Nunca atribuye causalidad: lo que pasa al director es una observación, no una regla.

### Series desde el panel (`factory/lib/series-admin.ts`)
Crear serie (id, título, género, look, canal y narrador del catálogo de voces con derechos) escribe `series.json`, un esqueleto de biblia y añade la serie al canal. **No sobrescribe** una serie existente. Editar identidad cambia solo título, subtítulo, género y look; el reparto no se toca.

### Comandos nuevos

| Comando | Gasta |
|---|---|
| `plan <serie>` · `plan check <serie> <T>` · `plan import <serie> <archivo> --season N --by` · `plan approve <serie> <T> --by` | No |
| `plan draft <serie> --season N --episodes 6 [--idea "…"] --by` | Solo con el director activado y presupuesto |
| `idea-check <serie> "idea"` · `allow-repeat <id> --by` | No |
| `av-review <guion>` · `genre [check] <guion>` · `claims check\|verify …` · `audience <serie>` | No |

## Riesgos al actualizar el servidor

1. **Producciones a medias.** La nueva etapa `review` se añade al cargar cada `state.json`: si el audio ya está hecho, queda omitida; si no, queda **pendiente**, y la producción se detiene en ella pidiendo aprobación editorial (el crítico viene desactivado). Es intencional: ningún guion sin revisar llega al audio. Afecta al ep02 si aún no tiene audio.
2. **Votos:** `vote` y el formulario del panel exigen ahora el recuento (público) o un motivo (editorial). Un voto antiguo sin recuento sigue siendo válido.
3. **Archivos nuevos:** `config/agents.json` (versionado, todo en 0), `series/<s>/memoria/` y `series/<s>/scripts/historial/` (versionables), `data/criticas/` (ignorado). No se toca `config/writer.json` ni `config/schedule.json`, así que `cs actualizar` no choca con los límites que haya puesto el usuario en el servidor.
4. **Ledger:** las entradas nuevas llevan `agent` y `series`; las antiguas sin `agent` se cuentan como guionista.
5. **Sin migración de base de datos:** las tablas no cambian.
6. Compatibilidad con 2 vCPU / 4 GB: la revisión no renderiza nada; el crítico es una llamada HTTP.
7. **Etapa B — storyboard puede detenerse:** si un guion del servidor usa un recurso que no existe o tiene otro bloqueante audiovisual, la producción queda en `waiting_input` en la etapa storyboard (antes no lo detectaba y fallaba en el render). Se ve el motivo en la ficha.
8. **Ideas repetidas:** una producción automática cuya idea se parezca ≥ 55 % a un guion existente se detiene antes de escribir (no gasta). El lote sigue con las demás.
9. **Archivos nuevos (etapa B):** `config/generos.json` (versionado), `series/<s>/temporadas/` (versionable) y `productions/<id>/direccion-audiovisual.json`. `cs actualizar` primero guarda en un commit local todo lo del servidor (series creadas allí, guiones como el ep02, memoria) y, si hay conflicto, ahora conserva la versión del servidor también en `series/*/series.json`, `series/*/scripts/`, `series/*/memoria/` y `series/*/temporadas/` (antes solo en productions, data, config y votos). Aun así, haz `cs respaldo` antes de actualizar.
10. **Base de datos:** se añade `PRAGMA busy_timeout = 5000` (espera en vez de fallar con «database is locked» cuando el panel y la CLI escriben a la vez). No cambia el esquema.

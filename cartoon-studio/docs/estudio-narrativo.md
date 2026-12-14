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

**Series interactivas:** se usa la encuesta por plataforma (`factory poll`, ver «Modalidades narrativas» al final); `factory vote` no se acepta y una decisión editorial no sustituye al público.

En las demás series, `factory vote <serie> <episodio> <A|B> --tally "A 120 · B 80"` registra votos **reales** (el recuento es obligatorio). Si no hubo votos, la alternativa explícita es `--editorial --note "motivo"`: queda marcada como DECISIÓN EDITORIAL y el guionista lo sabe. Sin ninguna de las dos, el siguiente guion recibe el aviso `decision_sin_votos` y no puede inventar un resultado.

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

## V1.0: correcciones tras la prueba real en Hetzner

Prueba real del usuario: el crítico puso al ep02 de 3:17 un 48/100. Con dos ciclos de corrección llegó a 57 (3 intentos, 0,422 USD) y a 59 (2 intentos, 0,233 USD). El botón «Pedir borrador al director» no respondía en Safari del iPhone. No tenemos el ep02 ni sus versiones (están solo en el servidor), así que el análisis sale del código y no de ese guion.

### Por qué el corrector no resolvía lo que señalaba el crítico (análisis del código)
1. **Modelo equivocado:** el ep01 de la misma serie se daba como referencia de formato «a imitar», lo que empujaba a repetir su situación. Ahora se marca como «solo formato, no repitas su situación».
2. **Contexto desigual:** el corrector no veía los episodios anteriores completos y el crítico sí. Ahora los recibe completos.
3. **Sin rendición de cuentas por hallazgo:** cada evaluación empezaba de cero y nadie comprobaba si lo señalado se había arreglado.
4. **Correcciones que rompían otra cosa:** nada impedía añadir contradicciones, recursos inexistentes o volver a meter problemas ya resueltos, y cada una de esas versiones se pagaba al crítico.
5. **Intentos perdidos por formato:** bloques ```json, comas finales, acciones con nombres que no existen. El error no decía cuáles eran válidos.
6. **Posible causa de fondo, NO VERIFICADA:** si el ep02 resuelve la decisión del ep01, que no tiene votos, ninguna reescritura arregla eso. Hace falta registrar una decisión editorial humana (`factory vote <serie> <episodio> A|B --editorial --note "motivo"`) o un recuento real.

### Qué cambió
- **Seguimiento de hallazgos.** Cada hallazgo se registra en `revision-narrativa.json → issues` con: id (`c1…` del crítico, `a1…` automático), gravedad, escenas, problema, propuesta, corrección aplicada (lo que declara el corrector en `fixes`), evidencia, estado pendiente o resuelto, reapariciones e historial. Se consulta con `factory issues <guion>` y en la ficha del guion.
  - Un hallazgo solo pasa a «resuelto» con evidencia: la del crítico (`previous: [{id, status, evidence}]`) o que la comprobación automática ya no lo detecte.
  - Un bloqueante anterior que el crítico no confirme como resuelto **sigue bloqueando**: callar no equivale a aprobar.
- **Comprobaciones gratuitas antes de pagar.** Con cualquier bloqueante gratuito no se llama al crítico; si el corrector está activo, corrige directamente. Esas comprobaciones son:
  - memoria y canon;
  - decisiones y consecuencias;
  - repetición;
  - director audiovisual;
  - validador del episodio;
  - compilación.
- **Guardia del corrector.** Una corrección se rechaza, y no se paga al crítico por ella, si:
  - deja algún bloqueante;
  - añade un problema de un tipo que antes no tenía («NUEVO»);
  - reintroduce uno ya resuelto;
  - repite más que la versión anterior.
  
  Los motivos de cada intento rechazado quedan en `correction.attemptErrors`.
- **Mejor versión.** Cada versión archivada guarda su evaluación. Si una corrección empeora la nota, la siguiente parte de la mejor versión, y al terminar queda la mejor. También se recupera a mano con `factory restore-version <guion> vN --by nombre` o con «Recuperar» en el panel. Es gratis: la evaluación sale de la caché. En una producción, reabre desde la revisión y anula las aprobaciones de presupuesto y editorial. Con el audio hecho, se rechaza.
- **Menos intentos fallidos:** `parseDraft` repara los bloques ```json y las comas finales, y los errores de acción, expresión, efecto de voz, transición y overlay indican las opciones válidas.
- **Votos:**
  - Si un personaje o un texto habla de votos («votaron», «la mayoría eligió», «ganó la opción»…) sin un recuento real del público, se marca `voto_inventado` (bloqueante). Una decisión editorial no es un voto.
  - Los episodios hechos a mano ya no pierden el origen del voto.
- **Consecuencias de las decisiones:**
  - `decisionConsequences` (una consecuencia por opción) es obligatoria cuando hay decisión. Se marcan `decision_sin_consecuencias`, `consecuencias_equivalentes` y `opciones_equivalentes`.
  - El episodio siguiente debe reflejar la consecuencia de la opción elegida; si no, `consecuencia_ignorada`.
- **Identidad de la serie:** reutilizar el reparto, el título, el set base y el formato A/B ya no cuenta como repetición. Se declara en `series/<s>/identidad.json` (3:17: `apartment_night`, «3:17», «madrugada»). El crítico la recibe con la indicación de no penalizarla. Repetir la situación (mirilla, voces, la misma decisión) sí sigue contando.
- **No cambia:** el mínimo de 85 puntos, la rúbrica, el prompt de sistema del crítico, la regla de que un bloqueante impide aprobar, el máximo de 2 ciclos y las aprobaciones humanas.

### Panel
- **Sin `window.confirm`:** se sustituyó por un diálogo dentro de la página, porque en Safari del iPhone, sobre todo en la app añadida a la pantalla de inicio, puede no mostrarse. Tampoco depende de `SubmitEvent.submitter`, que no existe antes de iOS 15.4.
- **«Pedir borrador al director»:**
  - es un botón explícito, valida el nombre y pide confirmación;
  - muestra un recuadro de estado: enviando; en cola (avisa si la fábrica está **en pausa**, que deja el trabajo esperando, o cuántos trabajos hay delante); ejecutándose con la última línea del log; terminado; o falló con el log;
  - se bloquea mientras hay un trabajo y, al recargar, retoma el estado de un borrador en marcha;
  - un 409 del servidor muestra el trabajo existente en vez de duplicarlo.
- **Lo mismo en la ficha del guion** para «Evaluar con el crítico» (que ahora pide confirmación si el crítico está activo) y «Revisar y corregir».
- **Ficha del guion:** seguimiento de hallazgos, versiones con nota, «mejor evaluada» y «Recuperar», e historial de ciclos con las comprobaciones gratuitas, los intentos rechazados y las versiones recuperadas.
- `act()` ignora un segundo toque mientras la primera petición sigue en curso.
- **Límite:** WebKit no está instalado en el entorno de desarrollo. Se probó con Chromium emulando un iPhone 13 (`tests/panel-movil.test.ts`), con la red interceptada para que nada se ejecute ni cueste. La prueba real en Safari queda para el usuario.

### Prueba integral después de desplegar
`sudo cs prueba` (o `factory prueba-integral --panel http://127.0.0.1:4310 [--tests]`). No gasta nada: fuerza `FACTORY_OFFLINE=1` y comprueba que `data/ledger.jsonl` no cambió. Hace:
- doctor;
- valida todos los episodios;
- Doña Tere a 0 créditos;
- comprobaciones gratuitas, seguimiento, última evaluación (de la caché) y mejor versión de **cada guion del servidor**, incluido el ep02;
- rutas del panel, y que `app.js` no use `window.confirm`;
- con `--tests`, además `npm test`.

El informe queda en `data/logs/prueba-integral-*.md`. Un «aviso» en un guion significa que tiene problemas narrativos que la fábrica frenará antes del audio, no que la instalación falle.

### Riesgos al actualizar el servidor (V1.0)
1. **La caché del crítico de 3:17 deja de servir:** el contexto ahora incluye la identidad de la serie y los hallazgos anteriores. Volver a evaluar el ep02 cuesta una llamada más (≈ lo mismo que la evaluación inicial). En otras series sin `identidad.json`, el contexto cambia por el reparto y el título, así que también se paga una vez.
2. **El ep01 de 3:17 muestra ahora `decision_sin_consecuencias` (importante, no bloqueante).** Su audio está hecho, así que no se modifica. Las consecuencias de A y B son una decisión editorial: escríbelas en `decisionConsequences` del ep01 o, mejor, regístralas al decidir la continuación.
3. **El ep02 puede quedar bloqueado antes de pagar al crítico** por `voto_inventado` (si habla de votos que no hubo), `consecuencia_ignorada` o un recurso inexistente. Es intencional. Lo sabrás con `cs prueba` o `cs factory issues <ep02>`.
4. **Formato nuevo:** las revisiones antiguas sin `issues` se siguen leyendo; el seguimiento empieza con la siguiente revisión. Archivos nuevos: `historial/*.memoria.json` y `series/tres-diecisiete/identidad.json`. La base de datos no cambia.
5. **Presupuestos y claves:** no se tocan `config/agents.json`, `writer.json` ni `schedule.json`. `cs actualizar` conserva la versión del servidor si hay conflicto.
6. **Antes de actualizar:** `cs respaldo`. **Después:** `cs prueba`.

## V1.0 final: estructura narrativa antes del guion audiovisual

**Problema observado en Hetzner** (3:17 ep02: 48 → 57 → 59; «La lápida de mañana»: 57 → 54): el guionista escribía diálogos, planos, animación y sonido a la vez que la lógica. El crítico señalaba fallos causales y el corrector cambiaba frases sin arreglar la causa, porque cada corrección rehacía todo el guion audiovisual. El contenido de esos dos guiones solo está en el servidor: las pruebas usan el piloto de 3:17 (que sí está en el repositorio) y estructuras **sintéticas** con el mismo tipo de fallo; no reproducen ni inventan esos guiones.

### Flujo nuevo (`factory/lib/outline.ts`, `planStructure` en `writer.ts`)

1. **Estructura** (agente guionista, `config/writer.json → structureModel`, si falta usa `model`): JSON compacto con premisa, conflicto, motivaciones, reglas del universo (de la serie o del episodio), acontecimientos en orden con sus causas (`causes`), pistas (`plantedIn`/`paysOffIn`), revelaciones (`at` y `clues`), qué sabe cada personaje y cuándo (`knowledge`), misterios abiertos a propósito, consecuencias de cada opción y resolución con sus causas.
2. **Comprobaciones gratuitas** (`checkOutline`), antes de pagar al crítico. Bloquean: efecto anterior a su causa (`causa_posterior`), causa inexistente, revelación antes de su pista o sin momento, personaje que usa algo antes de saberlo (`conocimiento_imposible`), decisión incompleta, voto inventado. Avisan: acontecimiento sin causa, personaje sin motivación, revelación sin pistas, regla sin uso, resolución sin causa, consecuencias ausentes o equivalentes. Si fallan, se devuelven al modelo (bucle de reparación de formato y lógica, `maxRepairs`).
3. **Crítico sobre la estructura** (mismo agente crítico, otra rúbrica: lógica 35, continuidad 20, pistas 15, psicología 10, originalidad 10, decisión 10). Mínimo `config/agents.json → review.structureMinScore` (por defecto 80). Si no llega, se corrige **solo la estructura** (`review.maxStructureCycles`, por defecto 1); si sigue sin llegar, se detiene y pide a una persona: «Aprobar estructura» en el panel o `factory structure approve <archivo> --by nombre`. Sin crítico activo, basta con las comprobaciones gratuitas.
4. **Guion audiovisual**: recibe la estructura aprobada como obligatoria. Cada escena declara `story: ["b1", …]`; `scriptFollowsOutline` bloquea si falta un acontecimiento, se altera el orden, aparece uno inventado o la decisión es distinta. La estructura queda dentro del guion (`ScriptDef.outline`) y las consecuencias de la decisión salen de ella.
5. **Evaluación final**: el crítico de siempre, **mínimo 85 sin cambios**, ahora con la estructura aprobada en su contexto.

### Crítico: tipos de hallazgo

Cada hallazgo lleva `kind`: `contradiccion` (la única que puede bloquear), `debilidad`, `misterio_intencional` y `pista_deliberada` (lo que la estructura deja abierto o siembra a propósito; quedan en «menor») y `preferencia` (estilo; siempre «menor»). Una propuesta de arreglo marcada `newRule` (inventa una regla sobrenatural nueva) se descarta y queda en `discardedFixes`. Diferencias mínimas de duración o de posición de una revelación (±5 %) ya no se marcan. Una respuesta sin `kind` conserva su gravedad (compatibilidad). El código, no el modelo, decide el veredicto.

### Corrector: causas de fondo

Antes de reescribir, el corrector debe devolver `rootCauses` (causa, nivel estructura/escena/frase, hallazgos que explica, arreglo). Si la causa es lógica, propone una estructura corregida: pasa por las mismas comprobaciones gratuitas, no puede añadir reglas del universo (`newRules`) y el guion debe seguir cumpliéndola. Con `config/agents.json → agents.corrector.modelComplex` (opcional, vacío por defecto) los ciclos con contradicciones o fallos lógicos usan ese modelo (p. ej. Opus); los demás usan el normal.

### Modelos por etapa (nada cambia solo)

| Etapa | Dónde | Por defecto |
|---|---|---|
| Estructura | `writer.json → structureModel` (panel: Producir → Guionista) | el mismo del guion |
| Guion audiovisual | `writer.json → model` | el actual del servidor |
| Crítico (estructura y final) | `agents.json → agents.critic.model` | el actual |
| Corrector normal / complejo | `agents.json → agents.corrector.model` / `modelComplex` | el actual / sin modelo complejo |

Solo se aceptan modelos de la tabla de precios. Cambiar un modelo desde el panel pide nombre y «AUTORIZO GASTO». Los presupuestos no cambian.

### Costo y caché

- La estructura aprobada se guarda en `data/estructuras/<serie>/<ep>-<hash>.json` (el hash cubre idea, notas, tipo y duración). Si la producción se reanuda, se reutiliza sin volver a pagarla; una estructura que agotó sus correcciones no se vuelve a pagar sola.
- La evaluación de la estructura se guarda en `data/criticas/<serie>/<id>/estructura-<hash>.json`.
- Las llamadas cuentan contra el presupuesto compartido de agentes y el del guionista de siempre; el tope por guion (`maxUsdPerScript`) cubre estructura y guion.
- Llamadas típicas con el crítico activo: estructura (1) + crítico de estructura (1) [+ 1 corrección y 1 crítica si no llega] + guion (1, más reparaciones de formato) + crítico final (1) [+ ciclos de corrección, máx. 2]. El costo real se medirá en el servidor: **sin datos** todavía.

### Panel

- Ficha del guion: tira de etapas (1 Estructura · 2 Guion audiovisual · 3 Evaluación final · 4 Producción) y sección «Estructura narrativa» con el texto, las comprobaciones gratuitas, la nota del crítico por criterio y las propuestas descartadas.
- **La evaluación principal es la de la versión actual del guion** (por huella del contenido). Tras «Recuperar» una versión, se muestra la de esa versión; las demás pasan a «Evaluaciones de otras versiones». Una versión que nunca se evaluó aparece como «versión sin evaluar».
- Producción detenida en la estructura: tarjeta «Estructura narrativa pendiente» con aprobación manual (nombre + confirmación propia, sin `window.confirm`).

### Comandos

```bash
factory structure list <serie>                     # estructuras guardadas y su estado
factory structure show <archivo>                   # texto, comprobaciones y crítica
factory structure approve <archivo> --by nombre    # aprobación humana (no si tiene contradicciones)
factory structure check <guion.script.json>        # comprobaciones gratuitas de un guion con estructura
```

### Riesgos al actualizar el servidor (estructura)

1. **La caché del crítico deja de servir** para todos los guiones: cambió su instrucción de sistema (tipos de hallazgo). Volver a evaluar el ep02 de 3:17 o «La lápida de mañana» se paga una vez más.
2. **Los guiones existentes no tienen estructura.** Siguen funcionando igual (corrección y producción incluidas); la etapa de estructura solo se aplica a guiones nuevos. Para que un guion viejo pase por ella, hay que escribirlo de nuevo («Rehacer»/nuevo guion), lo que cuesta.
3. **Producciones nuevas pueden detenerse en la etapa `script`** con «estructura pendiente» (`waiting_input`) cuando la estructura no alcanza el mínimo tras su corrección. Es intencional.
4. **Configuración:** los campos nuevos (`structureModel`, `structureMinScore`, `maxStructureCycles`, `modelComplex`) son opcionales y tienen valor por defecto en el código; los archivos de configuración del servidor no se tocan. Guardar el formulario de agentes sin tocar esos campos no los escribe.
5. **Base de datos:** sin cambios de esquema. Carpeta nueva `data/estructuras/`.
6. Después de `cs actualizar`, `sudo cs prueba` comprueba también que el detector de causas funciona y revisa las estructuras guardadas.


## Modalidades narrativas y series interactivas (sesión 13)

Cada serie tiene una **modalidad** (`series.json → narrativeMode`; la cambia una persona en el panel o con `factory mode <serie> <modalidad> --by nombre`). Si falta: las series del canal «el-publico-decide» son **interactivas** (3:17) y el resto **lineales**, que es el comportamiento anterior. `series.json` de las series existentes no se tocó.

| Modalidad | Qué recibe el guionista | Planes del director | Decisión A/B |
|---|---|---|---|
| **Interactiva** | Solo los capítulos **publicados** anteriores y los hechos canon; nunca borradores futuros ni la rama que perdió | Solo el **universo**: reglas, verdades ocultas (`hiddenTruths`), misterios con `revealIn: null`; como mucho el capítulo siguiente si su voto previo está cerrado | Obligatoria: A y B distintas con consecuencias distintas (bloqueante) |
| **Lineal** | Memoria completa (como antes) | Temporadas completas aprobadas por una persona | Votos reales o decisión editorial con motivo |
| **Antología** | Ninguna continuidad: los otros episodios solo para no repetirlos; sin reglas ni hechos compartidos | Temporadas de historias independientes | No puede prometer «el próximo capítulo» |
| **Video independiente** | Igual que antología | No hay temporadas (bloqueado) | No puede prometer continuación |

### Reglas de la serie interactiva (`factory/lib/interactive.ts`)

1. **Un capítulo a la vez.** Para escribir el capítulo N, del 1 al N-1 deben estar **publicados** (URL registrada) y cada decisión debe tener su **encuesta cerrada con ganador**. La comprobación ocurre al principio de `writeEpisode`, **antes de cualquier llamada de pago**, y también al ejecutar o aprobar una producción, al pedir el crítico y en las correcciones.
2. **Encuesta real** (`series/<serie>/encuestas.json`): una persona registra el recuento de cada plataforma (Instagram, Facebook, TikTok, YouTube) con su fuente (URL o dónde se contó) y luego la **cierra**. Panel: Series → serie → Encuestas del público.
3. **Empate o cero votos:** la encuesta se cierra sin ganador, no se registra ningún voto y la serie sigue detenida. Para corregir un recuento se **reabre con motivo** (se anula el voto derivado). No se puede reabrir si ya se publicó un capítulo posterior.
4. **Nunca se inventa ni se sustituye:** `factory vote` sin recuento por plataforma y las decisiones editoriales se rechazan en una serie interactiva. Para decidir editorialmente hay que cambiar antes la modalidad (queda auditado).
5. **Memoria:** al cerrarse la encuesta, la opción ganadora y su consecuencia entran en la cronología (canon si el capítulo es canon). La opción perdedora no entra nunca.
6. **Huella del resultado** (`ScriptDef.audienceBasis`): cada guion interactivo guarda la huella de los resultados reales de los que partió. Si se escribió antes del voto o el resultado cambió, queda **invalidado para producción** («Borrador anterior al voto»): no se evalúa ni se corrige pagando, y solo una persona lo reconstruye («Rehacer» / `factory revise`), que vuelve a pasar por la estructura narrativa.
7. **Lotes:** las series interactivas no entran en los lotes automáticos.

Estados en el panel: **Esperando publicación** → **Esperando votos** (con el recuento parcial) → **Empate / Sin votos: producción detenida** o **Decisión registrada · Listo para generar el capítulo N** → **Capítulo N en producción** → (**Borrador anterior al voto** si el resultado cambia).

### Generador narrativo

La instrucción de la estructura sigue ahora un método antes de responder: verdad oculta y reglas → motivaciones → final primero y pistas hacia atrás → cadena causal hacia delante → qué sabe cada uno y cuándo → decisión con consecuencias persistentes distintas → lista de revisión. El objetivo es que la estructura llegue sólida al crítico y que el corrector sea la excepción. **Sin datos todavía** de su efecto real: se medirá en el servidor.

### Comandos

```bash
factory mode <serie> [interactiva|lineal|antologia|independiente --by nombre]
factory poll add <serie> <episodio> --platform instagram|facebook|tiktok|youtube --a N --b N --source "url" --by nombre
factory poll close <serie> <episodio> --by nombre
factory poll reopen <serie> <episodio> --by nombre --reason "motivo"
factory poll status <serie>
```

### Origen

Basado en el parche propuesto por el usuario (`cartoon_studio_interactivo.py`, sesión 13): sus anclas coincidían con el código y se aplicó tal cual. Después se adaptó así:
- **Modalidad configurable** en lugar de fijar `tres-diecisiete` en el código.
- **Recuento por plataforma** con empate y cero votos.
- **Director:** ya no se bloquea por completo; puede fijar el universo.
- **Antología y video independiente.**
- **Correcciones:** el corrector no reconstruye un borrador anterior al voto, y el crítico no se paga para él.
- **Error corregido:** el parche contaba dos consecuencias vacías como «iguales».

### Riesgos al actualizar el servidor

1. **El capítulo 2 de 3:17 que está en el servidor quedará invalidado**, porque se escribió antes de que hubiera un resultado real:
   - No se podrá producir, evaluar ni corregir pagando.
   - Primero hay que publicar el capítulo 1, registrar su URL, registrar la encuesta real y cerrarla. Después, se rehace el capítulo 2.
2. **Si en el servidor hay una decisión editorial para el capítulo 1 de 3:17**, no desbloquea nada. El panel lo mostrará como «Esperando votos».
3. **Las series lineales no cambian**: Doña Tere, voz-tumba y las nuevas sin modalidad. La caché del crítico de esas series sigue sirviendo.
4. **Archivos nuevos:** `series/<s>/encuestas.json` y campos opcionales en `series.json` y en los guiones. El esquema de la base de datos no cambia.

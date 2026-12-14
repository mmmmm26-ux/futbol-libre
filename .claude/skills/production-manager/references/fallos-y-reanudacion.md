# Fallos, reanudación, lotes y modo manual

## 1. Clasificación de fallos

| Síntoma (log o error) | Causa probable | Acción | Reintento automático | Deriva a |
|---|---|---|---|---|
| `validate` con `✖` | Referencias rotas, tiempos mal escritos | Detener la etapa | No | `scriptwriter` / `animation-director` |
| `Presupuesto excedido: se necesitan ~N créditos…` | `FACTORY_MAX_CREDITS` menor que lo pendiente | Detener; **no** subir el límite por tu cuenta | No | `cost-manager` → persona |
| `Modo sin gasto (FACTORY_OFFLINE=1)…` | Se ejecutó una etapa de gasto en modo ensayo | Quitar `FACTORY_OFFLINE` solo con aprobación | No | — |
| `Falta ELEVENLABS_API_KEY` | Variable de entorno ausente | Pedirla a la persona (nunca en el chat ni en archivos) | No | `security-review` |
| `ElevenLabs … -> 401` | Clave inválida o sin permisos | Detener | No | persona |
| `ElevenLabs 429` / `5xx` | Límite de velocidad o caída | `elevenlabs.ts` ya reintenta 4 veces; luego esperar y `run` | 1 vez, tras 10 min | — |
| `No se pudo construir el timeline` | Audio incompleto o ancla de palabra inexistente | `factory validate` con audio | No | `animation-director` |
| Error de navegador al renderizar (`browserExecutable`, Chrome) | Falta Chrome headless | Definir `REMOTION_BROWSER` o dejar que Remotion lo descargue | 1 vez | `performance-optimizer` |
| Render muy lento o sin memoria | Concurrencia o escala | Bajar `CONCURRENCY` | 1 vez | `performance-optimizer` |
| `ffmpeg` falla en el master | Archivo `.raw.mp4` dañado | Repetir `render` | 1 vez | — |
| QC `no_apto` | Bloqueantes | Volver a la etapa dueña de cada bloqueante | No | según `qc.md` |
| Plataforma rechaza la subida | Formato, token, cuota | Exportación manual; no reintentar a ciegas (riesgo de duplicado) | No | `cross-platform-publisher`, `security-review` |

Regla: máximo 2 reintentos automáticos por etapa y solo para fallos transitorios (red, CPU).
Un fallo de datos (validación, presupuesto, derechos) nunca se reintenta: se deriva.

## 2. Reanudar sin repetir gastos

- `factory run <id>` sigue desde la primera etapa que no está `done`.
- Cada etapa guarda su salida; el audio además tiene caché por hash: rehacer `audio` sin
  cambios en el episodio no paga nada (el plan sale `cached`). Confírmalo antes con
  `factory estimate <ep>` → «Créditos a gastar: ~0».
- `--from <etapa>` invalida esa etapa y las siguientes. Úsalo cuando cambió una entrada
  (p. ej. `--from animation` tras retocar pistas, sin tocar `audio`).
- Si el episodio cambió y la estimación ya no es 0, vuelve a `estimate` y `approval_budget`.
- Lectura del log:
  ```bash
  jq -c 'select(.level=="error" or .status=="failed")' productions/<id>/log.jsonl | tail
  jq -r '[.at, .stage, .status, (.message // "")] | @tsv' productions/<id>/log.jsonl | tail -n 30
  ```
  (Los nombres de campo exactos los fija `factory/lib/production.ts`; ajusta el filtro si difieren.)

## 3. Lotes

1. `factory status` de todas; descarta canales `template`/`paused`.
2. `cost-manager` suma lo pendiente del lote contra el presupuesto del mes y del plan de la
   cuenta; la persona aprueba por producción (no «en bloque» sin cifras).
3. Etapas sin gasto (`research` … `estimate`, `qc`, `packages`) en paralelo, con un subagente por producción.
4. `audio`: de una en una (cada una con su `FACTORY_PRODUCTION` y su límite).
5. `render`: de una en una. Remotion ya usa todos los núcleos (`CONCURRENCY` por defecto =
   número de CPU); dos renders a la vez no terminan antes y pueden quedarse sin memoria.
6. Al final del lote: `factory db backup` y un parte con una línea por producción.

## 4. Modo manual (si los comandos de producción aún no existen)

```bash
EP=series/<serie>/episodes/<id>.json
npm run -s factory -- validate $EP                         # 0 errores
npm run -s factory -- storyboard $EP                       # revisión visual sin créditos
npm run -s factory -- estimate $EP                         # → cost-manager → aprobación humana
FACTORY_PRODUCTION=<id> FACTORY_MAX_CREDITS=<N> npm run audio -- $EP voices sfx
FACTORY_PRODUCTION=<id> FACTORY_MAX_CREDITS=<restante> npm run audio -- $EP music
npm run timeline -- $EP
npm run -s factory -- validate $EP                         # ahora con duraciones reales
npm run render -- $EP                                      # out/<id>.mp4 masterizado a -14 LUFS
# QC → quality-control (scripts/measure.py) · paquetes → cross-platform-publisher
```

Sin `state.json`, lleva el estado en el parte a la persona y no publiques: la aprobación
de publicación tiene que quedar registrada por la fábrica.

## 5. Formato del parte de estado

```
<id> (<canal>) — etapa <n>/20 <etapa> · <estado>
  Hecho: <etapas> · Siguiente: <acción concreta> · Quién: <skill o persona>
  Gasto: <créditos> de <aprobados> · Último error: <texto o "ninguno">
```

# Ledger, presupuestos, límite de gasto y aprobación

## 1. Formato del ledger (`data/ledger.jsonl`)

Una línea JSON por llamada de pago o por reutilización que la evitó (`pipeline/lib/ledger.ts`):

| Campo | Significado |
|---|---|
| `at` | Fecha ISO de la llamada |
| `provider` | `elevenlabs` (pago) o `local` (reutilización, sin costo) |
| `episode` / `production` | Episodio; producción si se ejecutó con `FACTORY_PRODUCTION=<id>` |
| `kind` | `lines`, `sfx`, `music` (`render` existe en el tipo pero hoy no se escribe) |
| `action` | `generate` (pagado), `reuse` (copiado de otro episodio) |
| `units`, `unitType` | Caracteres enviados (voz, incluidas etiquetas v3) o segundos |
| `model` | Modelo de TTS |
| `apiHeaders` | Cabeceras de consumo tal como las devolvió la API (`character-cost`, `request-id`…). **Es el costo real** cuando existe |
| `estimatedCredits` | Estimación con `config/pricing.json` en el momento de la llamada |

Si `data/ledger.jsonl` no existe, no se ha gastado nada desde que existe el ledger (los
episodios 1 de `dona-tere` y `voz-tumba` se generaron antes). Escribe «sin datos» para
periodos anteriores, no cero.

## 2. Consultas (jq)

```bash
L=data/ledger.jsonl
# Gasto por episodio: llamadas, estimado y reportado por la API
jq -s 'map(select(.action=="generate")) | group_by(.episode) | map({episode: .[0].episode, llamadas: length,
  estimados: (map(.estimatedCredits // 0)|add), reportados: (map(.apiHeaders["character-cost"] // empty | tonumber)|add)})' $L

# Gasto estimado del mes
jq -s --arg m "$(date +%Y-%m)" 'map(select(.action=="generate" and (.at|startswith($m)))) | map(.estimatedCredits//0) | add // 0' $L

# Gasto del mes de una serie (los ids de episodio empiezan por "<serie>-")
jq -s --arg s voz-tumba --arg m "$(date +%Y-%m)" \
  'map(select(.action=="generate" and (.at|startswith($m)) and (.episode|startswith($s+"-")))) | map(.estimatedCredits//0) | add // 0' $L

# Ahorro por reutilización (cuántos audios se copiaron en vez de pagarse)
jq -s 'map(select(.action=="reuse")) | length' $L

# Gasto de una producción concreta
jq -s --arg p voz-tumba-ep02 'map(select(.production==$p and .action=="generate")) | map(.estimatedCredits//0) | add // 0' $L
```

**Gasto por canal**: el ledger no guarda el canal. Lee `config/channels/<canal>.json` →
`series` y suma las series de ese canal con la consulta por serie. Probado contra un ledger
de ejemplo; las cabeceras reales pueden usar otro nombre (`db.ts` busca
`character-cost|credits?-used|cost`): revisa `apiHeaders` de una línea real antes de fiarte
de «reportados».

Con la base de datos (cuando exista `factory db` o tras `importLedger()`), la tabla `costs`
tiene `estimated_credits` y `reported_credits`; `usd` hoy queda en `null`.

## 3. Presupuestos

`config/channels/<canal>.json`:

```json
"budget": { "monthlyCredits": 0, "perEpisodeCredits": 0, "monthlyUsd": null }
```

- `0` = sin presupuesto preaprobado: **cada** gasto necesita `approve … presupuesto`.
- Hoy los 8 canales tienen 0 (2 activos, 6 plantilla). Los canales `template` no se producen.
- Orden de comprobación: aprobado en la producción → `perEpisodeCredits` → `monthlyCredits`
  (gasto del mes de todas las series del canal + pendiente) → `monthlyUsd` (solo si hay
  `usdPerCredit`). Gana el límite más bajo.
- Los créditos del plan de ElevenLabs son un tope de cuenta, compartido por todos los
  canales: súmalos todos contra el plan del mes.

## 4. `FACTORY_MAX_CREDITS` y `FACTORY_OFFLINE`

- `FACTORY_OFFLINE=1` → `pipeline/lib/elevenlabs.ts` lanza error antes de cualquier POST.
  Úsalo en ensayos, validaciones y en todo comando que no deba gastar.
- `FACTORY_MAX_CREDITS=N` → `pipeline/audio.ts` (`enforceBudget`) calcula lo pendiente y,
  si supera N, aborta **sin ninguna llamada de pago**.
- **Hueco conocido:** se comprueba primero voces+efectos y, después de generarlas, la música
  por separado contra el mismo N. El total puede llegar a 2×N. Mientras no se corrija:
  ```bash
  # 1) voces y efectos con el límite restante
  FACTORY_PRODUCTION=<id> FACTORY_MAX_CREDITS=<restante> npm run audio -- <episodio.json> voices sfx
  # 2) recalcula lo gastado (ledger) y vuelve a estimar la música, ya con duraciones reales
  npm run -s factory -- estimate <episodio.json>
  # 3) música con el NUEVO restante
  FACTORY_PRODUCTION=<id> FACTORY_MAX_CREDITS=<restante_actualizado> npm run audio -- <episodio.json> music
  ```
- Los reintentos automáticos ante 429/5xx (hasta 5) podrían cobrarse si la API llegó a
  procesar la petición: si ves reintentos en el log, concilia con el saldo de la cuenta.

## 5. Plantilla de solicitud de aprobación

```
Aprobación de presupuesto — <producción> (<canal>)
Estimación: ~<pendingCredits> créditos por generar (<n> voces, <n> efectos, <n> músicas)
  · en caché: <n> · reutilizables: <n> · música estimada sin voces: sí/no
Gasto del canal este mes: <x> de <monthlyCredits> · plan de la cuenta: <plan o "sin datos">
Tarifas: verified=<…> el <verifiedAt>
Propongo aprobar: <N> créditos (estimación + 15 % de margen para la música real)
Si se aprueba: npm run -s factory -- approve <producción> presupuesto --credits <N>
Alternativas más baratas: <recortes concretos: líneas, efectos reutilizables, duración de música>
```

El margen del 15 % cubre que la música se recalcula con las duraciones reales de las voces.
Nunca propongas aprobar «lo que haga falta»: siempre una cifra.

## 6. Conversión a USD (solo con datos)

`usdPerCredit = usdPerMonth / credits` del plan real de la cuenta. Ejemplos con
`config/pricing.json.plans` (cifras en conflicto según `docs/research`, sin verificar):
Starter 6/30 000 = 0,0002 USD/crédito; Creator 22/121 000 ≈ 0,00018. Mientras
`usdPerCredit` sea `null`, no conviertas: informa créditos.

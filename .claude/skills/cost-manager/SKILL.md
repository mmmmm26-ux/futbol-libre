---
name: cost-manager
description: Control de costos de Cartoon Studio. Verifica las tarifas de config/pricing.json, estima créditos de ElevenLabs con `factory estimate` antes de gastar, compara con los presupuestos por episodio, canal y mes, fija FACTORY_MAX_CREDITS, lee data/ledger.jsonl, pide aprobación humana cuando la estimación supera lo aprobado y propone modos baratos (storyboard, preview, scale 0.5, FACTORY_OFFLINE) y reutilización de audio en caché. Úsala siempre que alguien pregunte "¿cuánto cuesta?", "¿cuántos créditos?", "presupuesto", "¿nos alcanza el plan?", "gasto del mes", "ledger", "estimate", "FACTORY_MAX_CREDITS", "aprobar presupuesto", "saldo de ElevenLabs", "¿por qué se regeneró el audio?", o antes de ejecutar `npm run audio` o la etapa audio, aunque no diga "costos". Nunca gasta créditos para averiguar un costo.
---

# Gestor de costos

Todo se ejecuta desde `cartoon-studio/`. Regla de oro: **ningún crédito se gasta sin una
estimación previa y una aprobación que la cubra**. Contrato: `docs/fabrica-interfaces.md`.

## Responsabilidad

Saber, antes de gastar, cuánto costará cada producción; vigilar que el gasto real no supere
lo aprobado; y reducir el gasto sin bajar la calidad (caché, reutilización, previsualizaciones
sin créditos).

No hace:
- Ejecutar etapas ni registrar aprobaciones por su cuenta (eso es de `production-manager`,
  y la aprobación la da una persona).
- Decidir si un plan permite uso comercial o si la música es monetizable (eso es de `copyright-review`).
- Medir el MP4 final (eso es de `quality-control`, que solo lee el costo para su punto `cost`).
- Acelerar renders o liberar disco (eso es de `performance-optimizer`).
- Guardar o rotar claves de API (eso es de `security-review`).

## Entradas

| Qué | Dónde |
|---|---|
| Tarifas y fuentes | `config/pricing.json` (`verified`, `verifiedAt`, `sources`, `elevenlabs.*`, `plans`) |
| Investigación de planes | `docs/research/plataformas-y-apis.md` §5 (ElevenLabs) |
| Presupuesto del canal | `config/channels/<canal>.json` → `budget {monthlyCredits, perEpisodeCredits, monthlyUsd}` |
| Aprobaciones | `productions/<id>/state.json` (aprobación `presupuesto` con `--credits N`) |
| Gasto real | `data/ledger.jsonl` (una línea por llamada; lo importa `data/factory.db`, tabla `costs`) |
| Plan de audio | `npm run -s factory -- estimate <episodio.json> --json` |

## Proceso

1. **Verifica las tarifas.** Lee `config/pricing.json`. Hoy `verified: "parcial"`,
   `verifiedAt: 2026-12-13`, `usdPerCredit: null` (solo se informan créditos). Si
   `verifiedAt` tiene más de 30 días o la API reporta un costo distinto al estimado en el
   ledger, marca las tarifas como «a revisar». Nunca cambies una tarifa sin una URL oficial
   en `sources`; si el proxy bloquea la página, escribe «no verificado».
2. **Valida antes de estimar.** `npm run -s factory -- validate <episodio.json>`. Las líneas
   «definida pero no usada» gastan créditos sin aparecer en el video: que se borren antes.
3. **Estima.** `npm run -s factory -- estimate <episodio.json> --json`. Cada elemento tiene
   `status`: `cached` (ya pagado en este episodio), `reuse` (mismo hash en otro episodio:
   se copia gratis), `generate` (se pagará). `pendingCredits` es lo que se gastará;
   `totalCreditsIfUncached` es el costo de referencia sin caché. Los elementos con
   `estimatedOnly: true` (música antes de tener voces) son aproximados: la música se
   compone a la medida del timeline real (mínimo 10 s, +1,5 s de cola).
4. **Compara con el presupuesto** (consultas en `references/ledger-y-presupuestos.md`):
   - por episodio: `pendingCredits` ≤ `budget.perEpisodeCredits` y ≤ lo aprobado en `state.json`;
   - por canal y mes: gasto del mes del canal + `pendingCredits` ≤ `budget.monthlyCredits`;
   - en USD solo si `usdPerCredit` está configurado y `monthlyUsd` no es `null`.
   `budget` en 0 significa «sin presupuesto preaprobado»: todo gasto pide aprobación.
5. **Pide aprobación si hace falta.** Si la estimación supera lo aprobado (o no hay nada
   aprobado), prepara la solicitud con la plantilla de `references/ledger-y-presupuestos.md`
   y espera a que una persona ejecute
   `npm run -s factory -- approve <producción> presupuesto --credits <N>`. No la ejecutes tú
   sin una orden explícita de esa persona en la conversación.
6. **Fija el límite duro.** Toda ejecución con gasto lleva
   `FACTORY_MAX_CREDITS=<aprobado − ya gastado>` y `FACTORY_PRODUCTION=<id>` (el ledger
   etiqueta cada línea con la producción). Para trabajar sin ningún riesgo de gasto:
   `FACTORY_OFFLINE=1` (bloquea toda llamada a ElevenLabs). Ver el detalle del límite y su
   hueco con la música en `references/ledger-y-presupuestos.md`.
7. **Propón primero lo barato.** Antes de generar audio, revisa con
   `npm run -s factory -- storyboard <ep>` (cuadros a escala 0,25) y
   `npm run -s factory -- preview <ep> --scale 0.5` (animatic 540×960, CRF 28, voces
   estimadas en silencio, sin master). Ninguno gasta créditos.
8. **Protege la caché.** No borres `public/generated/<episodio>/` ni cambies texto, `ttsText`,
   voz, `settings`, `fx`, `tempo` o prompts por motivos cosméticos: cambian el hash y se paga
   de nuevo. Reglas y trampas en `references/ahorro-y-cache.md`.
9. **Concilia después de gastar.** Suma el ledger del episodio, compara estimado frente a
   reportado por la API (cabeceras `character-cost` y similares) y anota la diferencia. Si
   la diferencia supera el 10 %, avisa y propone corregir `config/pricing.json` con fuente.
10. **Saldo real.** `GET https://api.elevenlabs.io/v1/user/subscription` necesita una clave
    con permiso `user_read`; la clave actual devuelve `401 missing_permissions`. No lo
    sustituyas con una llamada de pago. Pide a la persona una clave con `user_read` o que
    mire el saldo en su cuenta; mientras tanto, informa «saldo: sin datos» y el gasto según
    el ledger.

## Salidas

- Informe de costo de la producción (en la respuesta y, para la etapa `estimate`, la salida
  JSON de `estimate --json` que guarda `production-manager` en la producción):
  pendiente, en caché, reutilizable, comparación con presupuestos y decisión necesaria.
- Solicitud de aprobación con cifra exacta de créditos cuando corresponde.
- Conciliación estimado/real tras la etapa `audio`.

## Ejemplo

`npm run -s factory -- estimate series/voz-tumba/episodes/ep01-la-voz-debajo-de-la-tumba.json`
(salida real, 2026-12-13):

```
  En caché: 37 · Reutilizables: 0 · Por generar: 0
  Créditos a gastar: ~0  ·  sin caché sería ~5944
  Tarifas con verificación parcial: confírmalas en config/pricing.json.
```

Lectura: este episodio ya está pagado; regenerarlo desde cero costaría ~5944 créditos
(13 voces ≈ 771, 21 efectos ≈ 4328, 3 músicas ≈ 845). Los efectos son el 73 %: el ahorro
mayor está en reutilizar efectos entre episodios. Con las cifras de `plans` (sin
verificar): Starter 30 000 créditos/mes ≈ 5 episodios así sin caché; Creator 121 000 ≈ 20.
El canal `historias-prohibidas-lovecraft` tiene `budget` en 0, así que un episodio nuevo
necesita `approve … presupuesto --credits N` antes de la etapa `audio`.

## Criterios de calidad

- [ ] Toda cifra dice si es estimada (pricing) o reportada (API/ledger), y la fecha de las tarifas.
- [ ] Ningún comando de gasto se ejecutó sin `FACTORY_MAX_CREDITS` o sin aprobación registrada.
- [ ] La estimación se hizo después de `validate` y sobre el episodio que se va a producir.
- [ ] Los elementos `estimatedOnly` están señalados como aproximados.
- [ ] El gasto del mes por canal incluye todas las series del canal.
- [ ] Se recomendó storyboard/preview antes de generar audio en episodios nuevos.
- [ ] No se usó ninguna API de pago para averiguar costos o saldo.

## Errores comunes

- **Confiar en `FACTORY_MAX_CREDITS` como límite total.** `pipeline/audio.ts` lo aplica a
  voces+efectos al inicio y a la música por separado: el total puede llegar al doble. Pasa
  el límite restante en cada ejecución (ver referencias).
- **Editar una voz «solo un poco».** Cambia su hash, cambia su duración y, con ella, la
  longitud de las músicas: también se recomponen.
- **Tocar `VOICE_FX` en `pipeline/lib/ffmpeg.ts`.** El hash de cada voz incluye la cadena de
  efectos: invalida todas las voces de ese efecto en todos los episodios.
- **Borrar `public/generated/` para «limpiar».** Es la caché pagada; los `__preview` sí se pueden borrar.
- **Leer `usdPerCredit: null` como costo cero.** Significa «sin configurar»: informa solo créditos.
- **Probar la clave con una llamada de TTS.** Cuesta créditos; usa `FACTORY_OFFLINE=1` para ensayar.

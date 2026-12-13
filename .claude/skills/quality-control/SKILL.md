---
name: quality-control
description: Control de calidad final (QC) de un episodio de Cartoon Studio antes de publicarlo. Mide el MP4 con ffprobe y ffmpeg (sonoridad -14 LUFS, true peak, 1080×1920, 30 fps, duración, negros, congelados, errores de render), revisa narrativa (gancho en 2 s, payoff), coherencia histórica o literaria, consistencia con la biblia de la serie, sincronía, ortografía de subtítulos, zonas seguras, derechos, políticas, originalidad y costo, y escribe productions/<id>/qc.json y qc.md con veredicto BLOQUEANTE/AVISO. Úsala siempre que alguien diga "pasa el QC", "control de calidad", "¿está listo para publicar?", "revisa el video final", "mide la sonoridad", "hay negros o congelados", "factory qc", "revisa el MP4", o antes de approve publicacion, aunque no diga "QC". No corrige el episodio: señala qué falla y a qué skill le toca.
---

# Control de calidad (QC)

Todo se ejecuta desde `cartoon-studio/`. El QC es la **puerta mínima antes de publicar**:
ningún episodio pasa a `approval_publish` con un BLOQUEANTE abierto. Contrato de archivos y
comandos: `docs/fabrica-interfaces.md`.

## Responsabilidad

Medir y revisar el MP4 final de una producción contra una lista fija, clasificar cada
hallazgo como **BLOQUEANTE** o **AVISO**, y dejar el informe en `productions/<id>/qc.json`
y `qc.md`. Cada dato sale de una medición o de un archivo; si no se puede medir, se escribe
«sin datos», nunca un valor inventado.

No hace:
- Corregir guion, cámara, audio o render (eso es de `scriptwriter`, `cinematic-director`,
  el responsable de audio y `production-manager`). El QC solo dice qué y dónde.
- Dictaminar derechos: lee la sección de derechos (eso es de `copyright-review`).
- Calcular o aprobar gastos (eso es de `cost-manager`).
- Revisar secretos o publicaciones duplicadas en el sistema (eso es de `security-review`).
- Acelerar el render (eso es de `performance-optimizer`).
- Publicar o registrar la aprobación de publicación (eso es de `production-manager` y de una persona).

## Entradas

| Qué | Dónde |
|---|---|
| MP4 final masterizado | `out/<episodio>.mp4` (o el que indique `state.json` de la producción) |
| Timeline real | `public/generated/<episodio>/timeline.json` |
| Episodio y serie | `series/<serie>/episodes/<id>.json`, `series/<serie>/series.json`, `series/<serie>/biblia.md` |
| Guion y propuesta | `series/<serie>/scripts/<id>.script.json`, `productions/<id>/proposal.json` |
| Derechos | sección de derechos de `copyright-review` (en `productions/<id>/`) |
| Costo | `data/ledger.jsonl`, `npm run -s factory -- estimate <episodio.json> --json`, presupuesto aprobado en `state.json` |
| Episodios anteriores de la serie | `series/<serie>/episodes/*.json` y sus MP4 (para originalidad) |

## Proceso

1. **Usa el comando oficial si existe.** Ejecuta `npm run -s factory -- help`. Si aparece
   `qc`, corre `npm run -s factory -- qc <producción|episodio.json>` y revisa su
   `qc.json`/`qc.md` con los pasos 3–8 (el comando mide; el juicio narrativo y de derechos
   lo completas tú). Si no aparece, sigue los pasos con los comandos manuales.
2. **Precondiciones.** `npm run -s factory -- validate <episodio.json>` debe dar `OK` con
   audio real (las estadísticas muestran `duration=`). Si da errores, el QC se detiene con
   BLOQUEANTE «episodio inválido».
3. **Mediciones técnicas** (sin red ni créditos, ~20 s para 60 s de video):
   ```bash
   python3 -I ../.claude/skills/quality-control/scripts/measure.py \
     out/<episodio>.mp4 public/generated/<episodio>/timeline.json > /tmp/qc-medidas.json
   python3 -I ../.claude/skills/quality-control/scripts/static_actors.py \
     public/generated/<episodio>/timeline.json 4
   ```
   `measure.py` corre ffprobe, `ebur128=peak=true`, `blackdetect`, `freezedetect` y una
   decodificación completa, y cruza negros/congelados con las transiciones del timeline.
   Los comandos sueltos y cómo leerlos están en `references/comandos-ffmpeg.md`.
4. **Hoja de contacto con zonas seguras** (una imagen, revísala tú mismo):
   ```bash
   ffmpeg -hide_banner -loglevel error -y -i out/<episodio>.mp4 -vf \
   "fps=1/3,drawbox=x=0:y=1536:w=iw:h=ih-1536:color=red@0.35:t=fill,drawbox=x=950:y=0:w=iw-950:h=1536:color=red@0.35:t=fill,drawbox=x=0:y=0:w=iw:h=220:color=yellow@0.25:t=fill,scale=270:-1,tile=7x3:padding=4" \
     -frames:v 1 productions/<id>/work/qc-safe.png
   ```
   Rojo = abajo 20 % (y > 1536) y derecha (x > 950), donde las apps ponen botones y
   descripción; amarillo = barra superior. Es una convención interna (las zonas seguras
   orgánicas son NO VERIFICADO en `docs/research/plataformas-y-apis.md`), alineada con
   `cinematic-director`.
5. **Revisión narrativa y de contenido.** Mira el MP4 completo (o los fotogramas del
   storyboard y la hoja de contacto) y lee el guion. Aplica la lista de
   `references/checklist.md`: gancho en los primeros 2 s, payoff, coherencia histórica o
   literaria contra las fuentes de la propuesta, consistencia de personajes contra
   `biblia.md` y `series.json`, ortografía de subtítulos (extrae el texto con el comando
   de `references/comandos-ffmpeg.md`).
6. **Derechos, políticas, originalidad y costo.** Lee la sección de `copyright-review`
   (si falta, BLOQUEANTE «derechos sin revisar»). Compara con episodios anteriores
   (originalidad). Suma el gasto del episodio en `data/ledger.jsonl` y compáralo con el
   presupuesto aprobado.
7. **Clasifica** cada punto como `pass`, `warn` (AVISO), `fail` (BLOQUEANTE) o
   `no_verificado` con la tabla de severidad de abajo. Un `no_verificado` en un punto
   bloqueante cuenta como BLOQUEANTE hasta que alguien lo verifique.
8. **Escribe** `productions/<id>/qc.json` y `qc.md` con el formato de
   `references/formato-qc.md`. Si el comando `qc` ya los generó, complétalos sin borrar
   las mediciones. Veredicto: `apto`, `apto_con_avisos` o `no_apto`.
9. **Deriva** cada fallo a la skill dueña (columna «Arregla» de la checklist) y avisa a
   `production-manager`. Tras la corrección, el QC se repite completo sobre el nuevo MP4.

## Severidad (resumen; detalle y umbrales en `references/checklist.md`)

| Punto | BLOQUEANTE si… | AVISO si… |
|---|---|---|
| Gancho | no hay voz ni acción clara antes de 2 s | la primera voz llega después de 1,2 s |
| Payoff | no hay revelación ni cierre | el cierre es débil o el CTA lo tapa |
| Coherencia histórica/literaria | se presenta como real un hecho inventado | hay licencias no señaladas en `factVsFiction` |
| Personajes vs biblia | voz, diseño o nombre cambian sin motivo | pequeñas variaciones de vestuario o paleta |
| Animación | `freezedetect` ≥ 4 s sin plano intencional | `static_actors.py` > 4 s sin intención |
| Sincronía A/V | streams desfasados > 0,2 s o labios fuera de tiempo | desfase visible ≤ 2 fotogramas |
| Subtítulos | falta de ortografía o nombre propio mal escrito | puntuación o cortes de línea mejorables |
| Sonoridad | integrada fuera de −14 ± 1 LUFS o true peak > −1,0 dBTP | LRA > 11 LU |
| Formato | no es 1080×1920, 30 fps, H.264 + AAC | `pix_fmt` distinto de `yuv420p` |
| Duración | fuera de los límites de la plataforma destino | fuera de `targetDuration` ± 0,5 s |
| Encuadre y zonas seguras | texto clave o cara cortados fuera de cuadro | subtítulos o CTA dentro de la zona roja |
| Negros | negro > 0,5 s o cualquiera sin transición ni intención | negro ≤ 0,5 s que coincide con un corte seco |
| Errores de render | `decode.count > 0` o archivo incompleto | — |
| Derechos | falta la sección o hay algo «no verificado» | atribuciones pendientes de copiar al caption |
| Políticas | infringe normas de la plataforma | etiqueta de IA dudosa |
| Originalidad | casi duplicado de un episodio anterior | estructura muy parecida a la del anterior |
| Costo | gasto real > presupuesto aprobado | gasto > 80 % del aprobado |

## Salidas

- `productions/<id>/qc.json` y `productions/<id>/qc.md` (formato en `references/formato-qc.md`).
- `productions/<id>/work/qc-safe.png` y `qc-medidas.json` (evidencias; `work/` no se versiona).
- Lista de derivaciones: punto → skill responsable → qué cambiar.

## Ejemplo

Medición real de `out/voz-tumba-ep01.mp4` (2026-12-13):

```
probe: h264 1080×1920, 30/1 fps, yuvj420p, 1848 fotogramas; aac 48 kHz estéreo; 61,70 s
loudness: I = −14,3 LUFS · LRA = 3,5 LU · true peak = −1,2 dBTP       → pass
black: 6,73–6,83 s (whip G3→C1, intencional)                          → pass
       38,13–38,30 s (0,17 s antes del corte seco H5_farol→K1_grito)  → AVISO: confirmar que el
                                                                        apagón del farol es intencional
       52,63–52,73 s (fade a Z1_decision, intencional)                → pass
freeze (d=4): ninguno · static_actors: ninguno · decode: 0 errores    → pass
duración 61,6 s, objetivo 58–63 s · primera voz 0,15 s                → pass
zonas seguras: segunda línea de subtítulos («LLEVÓ», «DESCENDÍAN») y
  «ESCRIBE A o B» / «DEJA TU LIKE» dentro de y > 1536                 → AVISO (cinematic-director)
pix_fmt yuvj420p (rango completo) aunque render.ts pide yuv420p       → AVISO (performance-optimizer)
```

Veredicto: `apto_con_avisos` si derechos, políticas, originalidad y costo están en `pass`.

## Criterios de calidad

- [ ] Cada punto de `references/checklist.md` tiene estado y evidencia (cifra, archivo o fotograma).
- [ ] Las cifras técnicas vienen de comandos ejecutados sobre el MP4 final, no del render previo ni del animatic.
- [ ] Ningún BLOQUEANTE queda como `pass` por falta de datos: si no se midió, es `no_verificado`.
- [ ] Cada negro o congelado está explicado (transición, `freezeAt`, decisión) o marcado.
- [ ] `qc.json` y `qc.md` dicen lo mismo y nombran la skill que debe corregir cada fallo.
- [ ] El veredicto es `no_apto` si hay al menos un BLOQUEANTE.

## Errores comunes

- **Medir el animatic o el `.raw.mp4`.** El master con `loudnorm` es el que se publica; el
  crudo no tiene −14 LUFS.
- **Leer la sonoridad con `volumedetect`.** No mide LUFS; usa `ebur128=peak=true`.
- **Confiar en `loudnorm` de una pasada.** `render.ts` usa una pasada con `TP=-1.5`; el
  pico real puede quedar en −1,2 dBTP (pasa) o subir: mide siempre.
- **Tomar todo negro como error.** Los `whip`, `fade` y `flash` generan negros cortos
  legítimos; crúzalos con el timeline (lo hace `measure.py`).
- **Creer que `freezedetect` ve personajes quietos.** Solo detecta el cuadro entero quieto;
  para personajes usa `static_actors.py` y mira los fotogramas.
- **Corregir la ortografía en `text` y regenerar sin avisar.** Los subtítulos salen de
  `ttsText ?? text` y cambiarlo cambia el hash de la voz: es un gasto nuevo que debe
  estimar `cost-manager`.
- **Aprobar con «derechos: pendiente».** Sin la sección de `copyright-review`, no hay QC apto.

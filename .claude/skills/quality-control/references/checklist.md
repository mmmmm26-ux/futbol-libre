# Checklist de QC: puntos, umbrales, cómo medir y quién arregla

Estados posibles: `pass`, `warn` (AVISO), `fail` (BLOQUEANTE), `no_verificado`.
Un `no_verificado` en un punto que puede ser BLOQUEANTE se trata como BLOQUEANTE.

Ids estables (se usan en `qc.json`): no los renombres.

## A. Narrativa y contenido

| Id | Punto | Cómo se revisa | BLOQUEANTE | AVISO | Arregla |
|---|---|---|---|---|---|
| `hook` | Gancho en los primeros 2 s | `timeline.firstSpeech` de `measure.py`; mira los fotogramas de 0–2 s; `structure.hook` del guion | No hay voz, texto ni acción clara antes de 2,0 s | Primera voz > 1,2 s (umbral de `validate`) o el gancho es explicativo y no intriga | `hook-engineering`, `scriptwriter` |
| `payoff` | Payoff | Revisa `structure.reveal`/`resolution` del guion contra lo que se ve y oye en los últimos 15 s | No hay revelación ni cierre; el video termina sin resolver lo que prometió el gancho | El CTA o la pantalla de decisión tapa el cierre | `scriptwriter`, `storytelling` |
| `coherence` | Coherencia histórica o literaria | Compara afirmaciones del guion con `proposal.sources` y `factVsFiction`; para adaptaciones, con el texto original | En `hecho_historico` o `divulgacion`, un dato inventado se presenta como real; fechas, lugares o nombres reales equivocados | Licencia dramática no declarada en `factVsFiction` | `historical-research`, `literary-adaptation` |
| `characters` | Consistencia con la biblia | `series/<serie>/biblia.md`, `series.json` (`cast.*.voice.voiceId`, `fx`, `style`), fotogramas | Un personaje cambia de voz, de diseño o de nombre sin motivo narrativo; un personaje habla con la voz de otro | Variaciones menores de vestuario o paleta | `art-director`, `series-creator` |
| `subtitles` | Ortografía de subtítulos | Extrae el texto (ver `comandos-ffmpeg.md`); revisa tildes, ñ, signos de apertura ¿ ¡, nombres propios | Falta de ortografía, tilde que cambia el sentido, nombre propio mal escrito | Puntuación mejorable, cortes de línea feos | `scriptwriter` (el cambio de `ttsText` cuesta créditos: pasa por `cost-manager`) |
| `policy` | Políticas de plataforma | Normas comunitarias de cada plataforma destino; etiqueta de IA según `docs/research/plataformas-y-apis.md` §3 | Violencia gráfica o contenido sexual fuera de norma; persona real sintética realista sin divulgar; contenido dirigido a menores con terror adulto | Duda sobre si hace falta la etiqueta de IA (la animación no realista suele estar exenta en YouTube; TikTok la «anima») | estrategas de plataforma (`tiktok-strategist`, `facebook-strategist`…) |
| `originality` | Originalidad | Compara con el episodio anterior de la serie: guion (`structure`), lista de planos, música, frases; mira el MP4 anterior | Casi duplicado: misma historia o mismo montaje con cambios superficiales (riesgo de «inauthentic/reused content») | Misma estructura de gancho y CTA tres episodios seguidos | `scriptwriter`, `series-creator` |

## B. Técnica (se mide; comandos en `comandos-ffmpeg.md`)

| Id | Punto | Medida | BLOQUEANTE | AVISO | Arregla |
|---|---|---|---|---|---|
| `loudness` | Sonoridad integrada | `ebur128` → `I` | Fuera de −15,0…−13,0 LUFS | — | `production-manager` (re-master con `pipeline/render.ts`) |
| `true_peak` | Pico verdadero | `ebur128=peak=true` → `Peak` | > −1,0 dBTP | Entre −1,0 y −1,5 dBTP | ídem |
| `lra` | Rango de sonoridad | `ebur128` → `LRA` | — | > 11 LU (voces que se pierden en el móvil) | responsable de audio |
| `resolution` | 1080×1920 | ffprobe `width`,`height` | Distinto de 1080×1920 (p. ej. 540×960 del preview) | — | `production-manager` |
| `fps` | 30 fps | ffprobe `r_frame_rate` y `avg_frame_rate` | Distinto de `30/1` | — | `production-manager` |
| `codecs` | H.264 + AAC 48 kHz estéreo | ffprobe | Otro códec de video o audio, audio ausente, mono | `pix_fmt` ≠ `yuv420p` (p. ej. `yuvj420p`) | `performance-optimizer` |
| `duration` | Duración | ffprobe `format.duration` vs `episode.targetDuration` | Fuera de límites de la plataforma destino (< 3 s; > 90 s para Facebook Reels API; > 180 s para Shorts) | Fuera de `targetDuration` ± 0,5 s; ≤ 60 s si se busca TikTok Creator Rewards (pide > 1 min) | `scriptwriter` |
| `av_sync` | Sincronía audio/video | ffprobe `start_time` y `duration` por stream; fotogramas en palabras clave (`npm run still`) | Diferencia de `start_time` > 0,05 s o de duración > 0,2 s; labios claramente fuera de tiempo | Desfase visible ≤ 2 fotogramas | `production-manager` |
| `black` | Negros no intencionales | `blackdetect=d=0.1:pic_th=0.98:pix_th=0.10` cruzado con transiciones | Negro > 0,5 s sin plano/transición que lo justifique; negro en 0–2 s | Negro ≤ 0,5 s junto a un corte seco (confirmar intención) | `cinematic-director` |
| `frozen` | Animación congelada | `freezedetect=n=0.003:d=4` + `static_actors.py` | Cuadro entero quieto ≥ 4 s sin `freezeAt`, grade `freeze` ni pantalla de decisión | Un personaje sin acción, mirada ni habla > 4 s sin intención | `episode-creator`, `cinematic-director` |
| `framing` | Encuadre vertical | Hoja de contacto | Cara o texto clave cortado por el borde; fondo vacío fuera del set | Composición pobre (sujeto pequeño en plano corto) | `cinematic-director` |
| `safe_zones` | Zonas seguras sociales | Hoja de contacto con zonas (convención interna: abajo y > 1536, derecha x > 950, arriba y < 220) | Texto imprescindible (decisión, nombre, dato) totalmente dentro de la zona roja | Subtítulos o CTA tocando la zona roja | `cinematic-director` |
| `render_errors` | Errores de render | `ffmpeg -v error -i f -f null -` (`decode.count`); duración del MP4 vs `timeline.duration` | Cualquier error de decodificación; MP4 más corto que el timeline en > 0,2 s; fotogramas con «error» de Remotion | — | `production-manager` |

## C. Gestión

| Id | Punto | Cómo se revisa | BLOQUEANTE | AVISO | Arregla |
|---|---|---|---|---|---|
| `rights` | Derechos | Sección de `copyright-review` en la producción | Falta, o algún elemento está «no verificado» o «bloqueado» | Atribuciones (CC-BY, plan Free) pendientes de copiar al caption | `copyright-review` |
| `cost` | Costo dentro de presupuesto | Suma de `estimatedCredits` (y cabeceras reales) del ledger para el episodio vs presupuesto aprobado en `state.json` | Gasto > presupuesto aprobado sin aprobación adicional | Gasto > 80 % del aprobado o tarifas `verified: "parcial"` | `cost-manager` |

## Notas de juicio

- **Intención documentada.** Un negro, un congelado o un plano largo es intencional solo si
  el timeline lo dice (`transitionIn/Out` ≠ `cut`, `freezeAt`, `grade: "freeze"`, overlay
  `choice`, un plano cuyo id contiene «negro») o el guion lo describe. «Seguro que lo
  quisieron así» no vale.
- **Gancho visual sin voz.** Si la primera voz llega tarde pero hay un texto en pantalla o
  una acción fuerte antes de 2 s, el gancho pasa; anótalo.
- **Adaptaciones literarias.** La coherencia se mide contra el texto original en dominio
  público, no contra una traducción moderna (que puede tener derechos).
- **Originalidad entre series.** Compara también con el episodio más reciente de otras
  series del mismo canal: dos canales con el mismo montaje cuentan para la plataforma.

# Comandos de medición (ffprobe / ffmpeg)

Todos son de solo lectura, sin red y sin créditos. Desde `cartoon-studio/`, con
`F=out/<episodio>.mp4`. Tiempos medidos en este contenedor (4 CPU) para 61,7 s de video.

## Información de streams (formato, fps, duración, sincronía)

```bash
ffprobe -v error -show_entries \
  stream=codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,pix_fmt,sample_rate,channels,start_time,duration,nb_frames \
  -show_entries format=duration,size,bit_rate -of json "$F"
```

Esperado: video `h264`, `1080`×`1920`, `r_frame_rate` y `avg_frame_rate` = `30/1`,
`pix_fmt` = `yuv420p`; audio `aac`, `48000`, `channels: 2`. Ambos `start_time` ≈ 0.
La diferencia entre la duración del audio y la del video debe ser ≤ 0,2 s
(en `voz-tumba-ep01`: video 61,60 s, audio 61,70 s → 0,10 s, pasa).

Versión corta: `ffprobe -v error -show_entries stream=codec_type,start_time,duration -of csv=p=0 "$F"`.

## Sonoridad integrada, LRA y true peak (EBU R128)

```bash
ffmpeg -hide_banner -nostats -i "$F" -filter_complex ebur128=peak=true -f null - 2>&1 | tail -12
```

Lee el bloque `Summary:` → `I:` (LUFS), `LRA:` (LU) y `Peak:` (true peak, dBFS ≈ dBTP).
Objetivo: `I` = −14 ± 1 LUFS, `Peak` ≤ −1,0. (~5 s)

Alternativa en JSON (mide sin modificar; las claves `input_*` son el archivo tal cual):

```bash
ffmpeg -hide_banner -nostats -i "$F" -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | tail -13
```

`input_i`, `input_tp`, `input_lra`. En `voz-tumba-ep01`: `input_i` −14,39, `input_tp`
−1,25, `input_lra` 3,70. No uses `volumedetect`: no mide LUFS.

## Negros

```bash
ffmpeg -hide_banner -nostats -i "$F" -vf "blackdetect=d=0.1:pic_th=0.98:pix_th=0.10" -an -f null - 2>&1 | grep black_start
```

`d=0.1` detecta negros de 3 fotogramas o más. Cruza cada `black_start` con las
transiciones de `timeline.json` (lo hace `scripts/measure.py`, campo `matches`). Un
`matches` vacío significa «revisar a mano». (~5 s)

## Congelados (cuadro entero quieto)

```bash
ffmpeg -hide_banner -nostats -i "$F" -vf "freezedetect=n=0.003:d=4" -map 0:v -f null - 2>&1 | grep freeze_
```

`n=0.003` tolera el grano de película del look `noir1920`; si da falsos negativos con
looks limpios, baja a `n=0.001`. `d=4` = 4 s. Solo ve el cuadro entero: para personajes
quietos usa `scripts/static_actors.py`. (~4 s)

## Errores de decodificación o archivo truncado

```bash
ffmpeg -v error -i "$F" -f null - ; echo "exit=$?"
```

Cualquier línea impresa o `exit` ≠ 0 es BLOQUEANTE.

## Texto de subtítulos (para revisar ortografía)

Los subtítulos se construyen con las palabras de `ttsText ?? text` (marcas de tiempo de
ElevenLabs), sin etiquetas `[...]`:

```bash
jq -r '.lines[] | select(.subtitle) | "\(.start|.*100|round/100)s \(.speaker): \([.words[].text]|join(" "))"' \
  public/generated/<episodio>/timeline.json
```

No hay corrector instalado (`hunspell`/`aspell` no están); revisa a mano tildes, «¿ ¡»,
ñ y nombres propios.

## Fotogramas concretos (sincronía labial, gancho, final)

```bash
# Un fotograma a 0,5 s, 1,5 s y en el último segundo (sin Remotion: del MP4 final)
for t in 0.5 1.5 60.5; do ffmpeg -hide_banner -loglevel error -y -ss $t -i "$F" -frames:v 1 -vf scale=540:-1 productions/<id>/work/qc-$t.png; done
```

Para sincronía labial, elige el `start` de una palabra con `jq '.lines[0].words'` y saca el
fotograma en ese instante y 2 fotogramas después (±0,067 s): la boca debe abrirse en la
palabra. Para mirar el render de Remotion sin el MP4: `EPISODE_ID=<episodio> npm run still -- 1.5 12 40`.

## Hoja de contacto con zonas seguras

Ver el paso 4 de `SKILL.md`. Un cuadro cada 3 s, 7×3 = 21 cuadros (cubre 63 s; para
episodios más largos, sube a `tile=7x4`). (~4 s)

## Comparar con el episodio anterior (originalidad, apoyo)

```bash
# Similitud perceptual aproximada: SSIM medio de ambos videos a baja resolución
ffmpeg -hide_banner -i out/<anterior>.mp4 -i "$F" -lavfi "[0:v]scale=270:480,fps=2[a];[1:v]scale=270:480,fps=2[b];[a][b]ssim" -f null - 2>&1 | grep SSIM
```

Un `All:` > 0,8 sugiere montajes casi idénticos: mira ambos. Referencia: `dona-tere-ep01` frente a `voz-tumba-ep01` da `All: 0.38` (series distintas). El juicio final es humano. (~12 s)

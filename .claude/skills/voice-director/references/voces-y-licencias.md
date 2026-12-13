# Voces: detalle técnico, efectos y licencias (referencia)

## 1. Cómo se genera una voz (código real)

`pipeline/lib/audio-plan.ts` → `lineJob`:
- Modelo: `cast.voice.model` (si falta, `eleven_multilingual_v2`).
- Ajustes: `{...cast.voice.settings, ...line.settings}`.
- Texto enviado: `ttsText ?? text`, con las etiquetas incluidas (se cobran).
- Cadena de audio: `atempo=<tempo>` (si ≠ 1) + `VOICE_FX[fx]`, con `fx = line.fx ?? cast.fx ?? 'clean'`.
- Hash: voz, modelo, ajustes, texto, cadena de efecto y tempo. Si cambia cualquiera, se regenera.
- Antes de pagar se busca el mismo hash en otros episodios (`public/generated/*/manifest.json`)
  y, si aparece, se copia gratis (`reuse`).

`pipeline/audio.ts` normaliza cada voz a −16 LUFS (true peak −2) y añade cola de silencio
para los ecos: 1,0 s con `phone_ghost` y `tomb_voice`, 0,4 s con `field_phone`.
La llamada es `POST /v1/text-to-speech/{voiceId}/with-timestamps`, que devuelve las marcas por
carácter usadas en los subtítulos palabra a palabra y en los visemas.

## 2. Efectos de voz (`VOICE_FX` en `pipeline/lib/ffmpeg.ts`)

| `fx` | Sonido | Uso |
|---|---|---|
| `clean` | Paso alto 80 Hz y compresión suave | Diálogo neutro |
| `narrator` | Cuerpo en graves, presencia y eco corto | Narrador cartoon cálido |
| `room` | Compresión y eco de habitación | Personajes en un interior |
| `phone_ghost` | Más grave, banda telefónica, bitcrush leve, ecos largos, trémolo | Voz del más allá por teléfono |
| `noir_narrator` | Graves reforzados, sala oscura discreta | Narrador íntimo de época |
| `field_phone` | Banda estrecha, saturación, eco de cripta | Teléfono de campaña de 1920 |
| `tomb_voice` | Una octava abajo, coro, ecos de caverna | Monstruo o entidad |

Ningún efecto cambia la duración (`asetrate` se compensa con `atempo`), así que las marcas de
tiempo siguen valiendo. Para un efecto nuevo, añade la cadena a `VOICE_FX`. El catálogo y el
validador la reconocerán sin más cambios.

## 3. Etiquetas de `eleven_v3`

- Usadas y probadas en el estudio: `[low, ominous]`, `[whispers]`, `[serious]`,
  `[terrified]`, `[panicked]`, `[shouting]` y `[slowly, menacing]`.
- Otras habituales en la documentación de ElevenLabs (prueba antes de producir):
  `[shouts]`, `[sighs]`, `[laughs]`, `[crying]`, `[excited]`, `[sarcastic]` y `[curious]`.
- Colócalas justo antes del fragmento que modifican. Una o dos por línea. Muchas etiquetas
  vuelven la voz inestable.
- El validador comprueba que los corchetes estén balanceados. Los subtítulos y el lip-sync
  las eliminan (`TAG = /\[[^\]]*\]/g`).

## 4. Ajustes (`voice_settings`)

| Ajuste | Qué hace | Rango útil |
|---|---|---|
| `stability` | Constancia frente a expresividad | v3: 0,0 / 0,5 / 1,0 · v2: 0,3–0,7 |
| `similarity_boost` | Fidelidad al timbre original | 0,75–0,85 |
| `style` | Exageración del estilo (v2) | 0–0,6. Más alto da más dramatismo y menos estabilidad |
| `use_speaker_boost` | Refuerza el parecido | `true` |
| `speed` | Velocidad nativa del modelo | 0,85–1,1 |

`tempo` (FFmpeg) se aplica después de generar y no cambia el tono. Úsalo para ajustar el
ritmo sin volver a pagar el texto (sí regenera, porque cambia el hash, pero el ajuste es
preciso). Rango del validador: 0,7–1,5.

## 5. Reparto actual (para mantener la continuidad)

| Serie | Voz | voiceId | Modelo | `fx` | Notas |
|---|---|---|---|---|---|
| dona-tere | narrador | `l1zE9xgNpUTaQCZzpNJa` | multilingual_v2 | narrator | speed 0,96 |
| dona-tere | tere | `4SvoAvHFF1wAZU7uCg9D` | multilingual_v2 | room | style 0,45 |
| dona-tere | voz_misteriosa | `aYQAm4rWuigkeuRA5i92` | multilingual_v2 | phone_ghost | stability 0,3, speed 0,88, eerie |
| voz-tumba | narrador | `4KqeipGJCCqs2hVhiUFn` | v3 | noir_narrator | stability 0,5, tempo 1,1 |
| voz-tumba | carter | `4KqeipGJCCqs2hVhiUFn` | v3 | noir_narrator | stability 0,0, tempo 1,05 |
| voz-tumba | warren | `oqO5cdAzjE5Ik5xWIZRL` | v3 | room | tempo 1,1 |
| voz-tumba | voz_tumba | `HNSF1CTQmub252yhXROX` | v3 | tomb_voice | eerie |

## 6. Licencias y ética

- **ElevenLabs** (`docs/research/plataformas-y-apis.md` §5):
  - Free: no comercial y con atribución obligatoria. Starter (6 USD/mes, 30k créditos)
    incluye licencia comercial e Instant Voice Cloning. Creator (22 USD/mes, 121k)
    incluye Professional Voice Cloning. Hay cifras en conflicto entre páginas: verifícalas en la cuenta.
  - Cuesta 1 crédito por carácter en v3 y Multilingual v2, y 0,5 en Flash y Turbo
    (`config/pricing.json`).
- **Clonación**: solo con autorización escrita del dueño de la voz para ese uso (comercial,
  plataformas y duración), archivada con el proyecto. Nunca voces de famosos, políticos,
  periodistas ni personas privadas sin ese documento.
- **Plataformas**: el audio realista de una persona real diciendo cosas que no dijo obliga a
  etiquetar el contenido como IA (YouTube, TikTok y Meta) y puede retirarse.

## 7. Alternativas de código abierto (con límites)

| Motor | Licencia | ¿Monetizable? | Notas |
|---|---|---|---|
| Kokoro-82M | Apache-2.0 (pesos y librería) | Sí | Voces en español `ef_dora`, `em_alex` y `em_santa` (`lang_code='e'`). Calidad limitada fuera del inglés. Depende de espeak-ng (GPLv3) |
| Piper | Motor GPL-3.0-or-later | Depende de la voz | Cada voz tiene licencia propia (MODEL_CARD y su cadena de fine-tuning). Distribuye el MODEL_CARD |
| Coqui XTTS-v2 | Coqui Public Model License | **No** | Solo uso no comercial, también de las salidas. Coqui cerró y no vende licencias |

**Limitación del motor:** hoy `CastMember.voice.provider` solo admite `'elevenlabs'`, y el
lip-sync y los subtítulos dependen de las marcas por carácter de ElevenLabs. Integrar Kokoro
o Piper requiere trabajo de ingeniería (proveedor nuevo y alineación forzada para obtener
los tiempos). Pídelo como tarea técnica. No es un cambio de configuración.

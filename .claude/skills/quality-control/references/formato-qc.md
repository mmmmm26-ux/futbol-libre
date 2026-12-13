# Formato de `qc.json` y `qc.md`

Si `factory/lib/qc.ts` ya existe, su tipo `QcReport` manda: lee el archivo y adapta los
nombres de campo. Lo que sigue es el contenido mínimo que la skill debe garantizar.

## `productions/<id>/qc.json`

```json
{
  "production": "voz-tumba-ep02",
  "episode": "voz-tumba-ep02",
  "file": "out/voz-tumba-ep02.mp4",
  "fileSha256": "…",
  "checkedAt": "2026-12-13T02:10:00Z",
  "checkedBy": "quality-control",
  "verdict": "apto_con_avisos",
  "blocking": 0,
  "warnings": 2,
  "measurements": {
    "width": 1080, "height": 1920, "fps": "30/1", "pixFmt": "yuv420p",
    "videoCodec": "h264", "audioCodec": "aac", "sampleRate": 48000, "channels": 2,
    "durationS": 61.7, "targetDuration": { "min": 58, "max": 63 },
    "integratedLufs": -14.3, "truePeakDbtp": -1.2, "lraLu": 3.5,
    "firstSpeechS": 0.15,
    "black": [{ "start": 38.13, "end": 38.3, "matches": [] }],
    "freeze": [],
    "decodeErrors": 0,
    "creditsSpent": 0, "creditsApproved": 6000
  },
  "checks": [
    { "id": "loudness", "status": "pass", "evidence": "I = -14.3 LUFS (ebur128)", "owner": null },
    { "id": "black", "status": "warn", "evidence": "0.17 s de negro a 38.13 s antes de un corte seco", "owner": "cinematic-director", "fix": "Confirmar que el apagón del farol es intencional o añadir transición" },
    { "id": "rights", "status": "pass", "evidence": "productions/voz-tumba-ep02/rights.md, todo verificado" }
  ],
  "evidence": ["productions/voz-tumba-ep02/work/qc-safe.png", "productions/voz-tumba-ep02/work/qc-medidas.json"]
}
```

Reglas:
- `checks` contiene **todos** los ids de `checklist.md` (A, B y C), aunque sea con `no_verificado`.
- `status` ∈ `pass` | `warn` | `fail` | `no_verificado`. `fail` y `no_verificado` en un punto
  bloqueante suman a `blocking`.
- `verdict` = `no_apto` si `blocking > 0`; `apto_con_avisos` si `warnings > 0`; si no, `apto`.
- `fileSha256` (`sha256sum out/<episodio>.mp4`) liga el informe al archivo exacto: si el MP4
  cambia, el QC deja de valer. `security-review` lo usa para evitar publicar otro archivo.
- Cifras con la precisión de la herramienta; nada redondeado a favor.

## `productions/<id>/qc.md`

```markdown
# QC — La voz debajo de la tumba (voz-tumba-ep02)

**Veredicto: APTO CON AVISOS** · 0 bloqueantes · 2 avisos · 2026-12-13 · archivo `out/voz-tumba-ep02.mp4` (sha256 1a2b…)

## Bloqueantes
Ninguno.

## Avisos
1. **Negros** — 0,17 s de negro a 38,13 s antes del corte seco H5_farol → K1_grito.
   Arregla: cinematic-director. Acción: confirmar intención o cambiar a `fade`.
2. **Zonas seguras** — la segunda línea de subtítulos entra en y > 1536 en 4 planos.
   Arregla: cinematic-director. Acción: `subtitles: "center"` en esos planos.

## Mediciones
| Medida | Valor | Objetivo | Estado |
|---|---|---|---|
| Sonoridad integrada | −14,3 LUFS | −14 ± 1 | ✔ |
| True peak | −1,2 dBTP | ≤ −1,0 | ✔ |
| Resolución / fps | 1080×1920 / 30 | igual | ✔ |
| Duración | 61,7 s | 58–63 s | ✔ |
| … | | | |

## Revisión editorial
Gancho, payoff, coherencia, personajes, subtítulos, políticas, originalidad: una línea cada uno con la evidencia.

## Derechos y costo
Resumen de la sección de copyright-review y gasto (créditos) frente al aprobado.
```

El `qc.md` es para personas: frases cortas, primero lo que bloquea, cada punto con
«Arregla:» y «Acción:».

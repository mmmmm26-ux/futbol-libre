# Plantilla de estructura para un corto vertical de ~60 s

Los tiempos son una guía de partida, no una ley: ajústalos a la historia y compruébalos con
`npm run -s factory -- compile` (estimación de voz) y `npm run -s factory -- preview` (animatic).

## Reparto del tiempo

| Tramo | Segundos | Campo de `structure` | Qué debe pasar |
|---|---|---|---|
| Gancho | 0–3 (primera palabra antes de 0.8 s) | `hook` | Una imagen o frase que abre una pregunta concreta. |
| Premisa + contexto | 3–15 | `premise`, `context` | Quién, dónde, cuándo y qué quiere; solo lo imprescindible. |
| Conflicto | 15–25 | `conflict` | Algo se opone al deseo; aparece el riesgo. |
| Desarrollo + escalada | 25–42 | `development`, `escalation` | Cada escena sube la apuesta; al menos un cambio visible del set o del personaje. |
| Clímax | 42–48 | `climax` | El momento de máxima tensión; acción, no explicación. |
| Silencio | 0.8–1.5 s | (escena previa: `endPad`) | Respiro antes de la revelación; el público se inclina hacia delante. |
| Revelación | 48–52 | `reveal` | Responde la pregunta del gancho y cambia el sentido de lo visto. |
| Resolución + decisión | 52–60 | `resolution`, `cta`, `continuation` | Estado final + pregunta A/B o invitación clara; deja una pregunta nueva. |

## Presupuesto de habla

- 14.5 caracteres por segundo (`SPANISH_CHARS_PER_SEC`), dividido por el `tempo` de la línea o del reparto.
- 60 s ≈ 650–750 caracteres hablados en total, contando pausas y momentos sin voz.
- Una línea de más de 260 caracteres genera aviso del validador: divídela.
- Ejemplo real: `voz-tumba-ep01` (≈60 s) tiene 638 caracteres en 13 líneas, con `tempo` 1.1 en el narrador.

## Preguntas de control

1. ¿Qué pregunta plantea el gancho y en qué segundo se responde?
2. ¿Qué cambia en cada escena? (si nada, sobra)
3. ¿Dónde está el silencio previo a la revelación?
4. ¿Las dos opciones de la decisión son defendibles y distintas?
5. ¿Qué pregunta nueva queda para el siguiente episodio?
6. ¿Qué parte es dramatización y cómo lo sabe el público (si es histórico o leyenda)?

## Variantes de estructura

- **Lineal con revelación** (por defecto): la de la tabla.
- **In media res**: el gancho es el clímax recortado; contexto en flashback breve; se vuelve al
  clímax y se completa. Útil cuando el clímax es muy visual.
- **Cuenta atrás**: el narrador anuncia un plazo («tenía diez segundos para...»); cada escena consume tiempo.
- **Pregunta al público al inicio**: el gancho es la pregunta del dilema; la revelación muestra
  una tercera opción. Cuidado: la tercera opción debe estar sembrada antes.

# Guía de producción (reglas permanentes)

Resumen de lo que el estudio decidió y aprendió produciendo. El detalle operativo está en las skills (`.claude/skills/<nombre>/`) y los datos de plataformas, con sus fuentes, en `docs/research/plataformas-y-apis.md`.

## 1. Formato

- Video vertical de 1080×1920, a 30 fps, H.264 + AAC, con el master a −14 LUFS y un pico real de −1,5 dBTP como máximo (`pipeline/render.ts`).
- Dura 60–75 s. Para TikTok Creator Rewards hace falta superar 1:00.
- Sin marcas de agua, logotipos ni introducciones: la historia empieza en el primer segundo.

## 2. Identidad visual

| | Doña Tere (`look: cartoon`) | Lovecraft / voz-tumba (`look: noir1920`) | 3:17 / tres-diecisiete (`look: cinematic`) |
|---|---|---|---|
| Estilo | Cartoon salvadoreño cálido, de noche en un pueblo de Morazán | Horror noir de 1920 con estética de novela gráfica, colores desaturados, niebla, tramado de grabado y grano de película | Cartoon cinematográfico de terror psicológico: noche azul fría, fuentes de luz pequeñas y cálidas, color plano algo desaturado |
| Personajes | Doña Tere (pupusera, delantal, trenza) | Randolph Carter (gabardina beige, fedora, corbata roja), Harley Warren (abrigo negro, bombín, anteojos, barba gris) | Lucía y su doble (`makeModernPerson`, reutilizable para cualquier personaje actual) |
| Sets | `pupuseria_interior`, `village_night` | `swamp_cemetery`, `tomb_stairs` | `apartment_night`, `peephole_view` |
| Tipografía | Luckiest Guy (títulos), Baloo (subtítulos) | Oswald (subtítulos), Special Elite (rótulos) | Oswald (subtítulos), Special Elite (notas manuscritas) |
| Acento | Amarillo y rojo cálidos | Rojo `#E03A3A` para las palabras clave | Rojo `#E8433A` (reloj y palabras clave) |

Cada serie tiene su biblia en `series/<serie>/biblia.md` (hoy: tres-diecisiete).

Reglas comunes:

- Contorno negro grueso, colores planos y sombra simple.
- Animación por articulaciones (cabeza, ojos, cejas, boca con visemas, brazos y piernas), siempre con algún movimiento en pantalla.
- Prohibido el 3D, Pixar, anime, el fotorrealismo y los slideshows con zoom.
- El monstruo o lo sobrenatural **no se muestra**: se sugiere con sombras, sonido y reacciones.
- Un personaje conserva su vestuario, sus proporciones y su paleta en todos los episodios. Un personaje nuevo se crea con la skill character-designer y se registra en `CHARACTER_META`.

## 3. Narración y voces (ElevenLabs)

| Serie | Rol | Voz (biblioteca de ElevenLabs) y modelo | Efecto de FFmpeg |
|---|---|---|---|
| Doña Tere | Narrador | Alberto Rodríguez, `eleven_multilingual_v2` | `narrator` |
| Doña Tere | Tere | Guadalupe, `eleven_multilingual_v2` | `room` |
| Doña Tere | Voz misteriosa (la madre) | Grandma Aurora, `eleven_multilingual_v2` | `phone_ghost` |
| voz-tumba | Narrador y Carter | «Leon – Cinema & Thriller», `eleven_v3`, tempo 1,1 y 1,05 | `noir_narrator` |
| voz-tumba | Warren | «Ivan», `eleven_v3`, tempo 1,1 | `room`; por línea, `field_phone` cuando habla por el auricular |
| voz-tumba | La voz de la tumba | «God», `eleven_v3` | `tomb_voice` (una octava abajo y eco) |
| tres-diecisiete | Narradora | «Nicole – Neutral Spanish, Narrative» (voice library), `eleven_v3`, tempo 1,05 | `intimate_narrator` |
| tres-diecisiete | Lucía y su doble | «Amelia – Mellow, Natural» (voice library), `eleven_v3`: **la misma voz** para ambas | `room` (Lucía), `through_door` (la de afuera), `whisper_close` (la de adentro) |

Los `voiceId` exactos están en `series/<serie>/series.json`.

- Con `eleven_v3` se usan etiquetas como `[whispers]` o `[shouting]` y pausas con «…».
- Las etiquetas se quitan del subtítulo y de la alineación.
- Usa siempre el mismo narrador en cada serie.
- No clones voces reales sin autorización escrita.
- El uso comercial exige un plan de pago de ElevenLabs.
- El español se habla a unos 14,5 caracteres por segundo, así que 60 s equivalen a 650–750 caracteres hablados.

## 4. Psicología de retención (sin manipulación)

1. **Gancho:** la primera palabra antes de 0,8 s y una pregunta o anomalía concreta. El gancho tiene que pagarse de verdad dentro del episodio.
2. **Brecha de curiosidad:** se revela información por capas, con una pregunta nueva cada 10–15 s.
3. **Ritmo visual:** cambio de composición cada 2–3 s. QC avisa si la media supera 3,5 s.
4. **Estímulos progresivos:** se suman capas de sonido (ambiente → efectos → latidos → música) en vez de empezar al máximo.
5. **Silencio antes de la revelación:** `endPad` de 1–1,5 s de silencio y luego el golpe.
6. **Identificación:** el personaje reacciona antes que el espectador (miedo, duda) y su cara está en primer plano en los momentos clave.
7. **Final:** abierto, con un dilema A/B animado (overlay `choice`) y una sola llamada a la acción contextual. Ejemplo: «¿Qué harías tú? Escribe A o B».
8. **Prohibido:** promesas falsas, urgencia artificial, chantaje emocional, pedir likes o compartir más de una vez, y datos inventados.
9. **Variantes de gancho:** se guardan en `hookVariants` con su técnica. En los experimentos se cambia una sola variable y no se resube contenido casi idéntico.

## 5. Plataformas

Cifras verificadas en `docs/research`. Lo que esté marcado **NO VERIFICADO** se comprueba antes de usarlo.

| | TikTok | Facebook Reels | Instagram Reels | YouTube Shorts |
|---|---|---|---|---|
| Texto | Caption de hasta 2200 por API | Descripción; título opcional | Caption de 2200 | Título 100; descripción 5000; tags 500 en total |
| Hashtags | ≤5 recomendado (límite no verificado) | Pocos y temáticos | ≤5 (anuncio oficial; la API dice 30) | Hasta 3 se ven junto al título; con más de 60 se ignoran todos |
| Extras del paquete | Texto en pantalla de los primeros segundos, `is_aigc`, Duet/Stitch | Primer comentario sugerido | Recorte de grilla 3:4 y estrategia de guardados y compartidos | Comentario fijado, lista de reproducción por serie, `madeForKids=false` |
| API | Sin auditoría solo publica en privado; lo realista es subir a borradores | Reels de 3–90 s, 30 al día por Página | Contenedor y publicación; cuenta profesional | 100 subidas al día de cuota por defecto |
| Monetización | Creator Rewards: más de 1 min, 10k seguidores; El Salvador no está incluido | Por invitación | Según país | YPP: 1k suscriptores + 10M vistas de Shorts en 90 días (20M para nuevos solicitantes desde el 1-feb-2027) |
| IA | La animación claramente irreal no requiere etiqueta; se marca `is_aigc` por transparencia | Etiqueta «AI info» | Etiqueta «AI info» | `containsSyntheticMedia` solo si el contenido es realista |

- **Horarios:** son hipótesis sin datos propios (franja nocturna en la hora del público) hasta que `factory analyze` tenga una muestra suficiente.
- **Originalidad:** cada episodio debe aportar variación real (historia, sets, personajes, planos). YouTube penaliza el contenido «inauténtico» producido en masa o repetitivo.

## 6. Costos

- Para ver costos sin gastar, usa `factory estimate`, `storyboard` y `preview`; el animatic va a 540×960.
- El audio se cachea por hash y se reutiliza entre episodios con el mismo prompt y duración. Para que un efecto o una música salgan gratis, copia el prompt de una biblioteca.
- Tarifas de `config/pricing.json` (cota superior, para aprobar presupuestos):
  - TTS: 1 crédito por carácter (v3 y multilingual), 0,5 (flash y turbo).
  - Efectos: 40 créditos por segundo.
  - Música: unos 15 créditos por segundo.
- **Consumo real observado** (cabecera `character-cost`, piloto tres-diecisiete-ep01): v3 ≈ 0,4 créditos por carácter; efectos ≈ 10 créditos por segundo. La música no informa su costo.
- **Costo por video de 60 s** (piloto real): voces 300 + efectos 295 + música ~800 (estimada) ≈ **1400 créditos** ≈ 0,25 USD en el plan Creator (22 USD / 121 000 créditos) o 0,28 USD en Starter. La cota superior era ~2950. Los episodios siguientes de una serie bajan a ~1000 créditos al reutilizar ambientes, golpes y música.
- Render: local, sin costo de API (~15 min para 64 s a 1080×1920 en este contenedor).

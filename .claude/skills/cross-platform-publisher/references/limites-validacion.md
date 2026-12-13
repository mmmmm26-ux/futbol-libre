# Lista de validación por plataforma

Fuente única: `cartoon-studio/docs/research/plataformas-y-apis.md` (2026-12-13). Gravedad: **B** = bloqueante, **A** = aviso.
Un dato [CONFLICTO] o NO VERIFICADO nunca bloquea por sí solo: produce un aviso con el texto «comprobar en <URL>».

## Comunes a las cuatro

| Regla | Gravedad | Origen |
|---|---|---|
| `qc.json` aprobado | B | contrato (`docs/fabrica-interfaces.md`) |
| Aprobación `publicacion` registrada en `state.json` antes de publicar | B | contrato |
| Mismo `sha256` de video en los 4 paquetes | B | regla de la casa |
| Sin publicación previa del mismo `sha256` + plataforma | B | regla de la casa (anti-duplicado) |
| Etiqueta de IA decidida con motivo | B | políticas de IA de cada plataforma (ver estrategas) |
| Horario con `base` y `publicaciones_analizadas` | A | regla de la casa |
| Una sola CTA; sin urgencia falsa | B | regla de la casa |

## TikTok

| Regla | Gravedad | Estado | Fuente |
|---|---|---|---|
| MP4/WebM/MOV; H.264/H.265/VP8/VP9; ≤4 GB; 23–60 fps; 360–4096 px por lado | B | [OFICIAL-B] | https://developers.tiktok.com/docs/en/content-posting-api-media-transfer-guide |
| Duración ≤ `max_video_post_duration_sec` del creador (Query Creator Info) | B | [OFICIAL-B] | https://developers.tiktok.com/docs/en/content-posting-api-reference-query-creator-info |
| `title` ≤2200 runas UTF-16 (cuenta en UTF-16, no en caracteres) | B | [OFICIAL-B] | https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post |
| `privacy_level` es un valor devuelto por Query Creator Info; sin auditoría solo `SELF_ONLY` | B | [OFICIAL-B] | https://developers.tiktok.com/docs/en/content-sharing-guidelines |
| ≤5 hashtags | A | NO VERIFICADO | — |
| `video_cover_timestamp_ms` | A | NO VERIFICADO | referencia de Direct Post |
| Tope diario por creador | A | NO VERIFICADO | content-sharing-guidelines |

## Facebook Reels

| Regla | Gravedad | Estado | Fuente |
|---|---|---|---|
| Por API: 3–90 s; .mp4; 9:16; ≥540×960 (1080×1920 recomendado); 24–60 fps; H.264/H.265; AAC estéreo 48 kHz | B (ruta API) | [OFICIAL-B] | https://developers.facebook.com/documentation/video-api/guides/reels-publishing |
| Programación entre 10 min y 29 días a futuro | B (ruta API) | [OFICIAL-B] | misma URL |
| Máx. 30 Reels por API / 24 h por Página | B | [OFICIAL-B] | misma URL |
| Límite de caption, hashtags y tamaño | A | NO VERIFICADO | — |

## Instagram Reels

| Regla | Gravedad | Estado | Fuente |
|---|---|---|---|
| Por API: 3 s–15 min; ≤300 MB; MOV/MP4 con moov atom al inicio; 23–60 fps | B | [OFICIAL-B] | https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media |
| Caption ≤2200 caracteres; ≤20 menciones | B | [OFICIAL-B] | misma URL |
| Hashtags: ≤30 por API, pero la casa usa ≤5 | A si >5 | [CONFLICTO] | https://www.threads.com/@creators/post/DSalXGPCWM4 |
| `cover_url` JPEG público ≤8 MB sRGB (o `thumb_offset`) | B | [OFICIAL-B] | misma URL |
| Publicaciones por API/24 h: 50 o 100; consulta `content_publishing_limit` | A | [CONFLICTO] | https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/content_publishing_limit |
| Contenedores: 400/24 h; expiran a las 24 h | B | [OFICIAL-B] | misma URL |

## YouTube Shorts

| Regla | Gravedad | Estado | Fuente |
|---|---|---|---|
| Vertical o cuadrado y ≤3 min (para ser Short) | B | [OFICIAL-B] | https://support.google.com/youtube/answer/15424877 |
| Título ≤100, sin `<` `>`; descripción ≤5000; tags ≤500 en total | B | [OFICIAL-B] | https://developers.google.com/youtube/v3/docs/videos |
| Hashtags ≤60 (con más, se ignoran todos); la casa usa ≤3 | B si >60 | [OFICIAL-B] | https://support.google.com/youtube/answer/6390658 |
| `privacyStatus` explícito (por defecto public desde el 2-nov-2026) | B | [OFICIAL-B] | https://developers.google.com/youtube/data/revision_history |
| Cuota de `videos.insert` (100 subidas/día por proyecto por defecto, o ~100 unidades por subida) | A | [CONFLICTO] | https://developers.google.com/youtube/data/reference/rest/v3/videos/insert |
| Miniatura personalizada de Short por API | A | NO VERIFICADO | https://support.google.com/youtube/answer/72431 |

# Instagram Reels: hechos de plataforma usados por esta skill

Copiados de `cartoon-studio/docs/research/plataformas-y-apis.md` (2026-12-13). No añadas filas de memoria.
[OFICIAL-B] = atribuido a página oficial por resultados de búsqueda (confirmar en la URL). [CONFLICTO] = fuentes oficiales contradictorias. NO VERIFICADO = sin fuente oficial.

| Tema | Dato | Estado | Fuente |
|---|---|---|---|
| Duración en la app | Clips de hasta 20 min; los Reels de más de 3 min no se recomiendan a audiencias nuevas | [OFICIAL-B] | https://help.instagram.com/225190788256708 · https://creators.instagram.com/faq |
| Archivo por API (`media_type=REELS`) | De 3 s a 15 min, máximo 300 MB, MOV/MP4 con moov atom al inicio, de 23 a 60 fps, 9:16 recomendado | [OFICIAL-B] | https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media |
| Caption por API | Máximo 2200 caracteres, 30 hashtags, 20 menciones | [OFICIAL-B] | misma URL |
| Portada por API | `cover_url` (JPEG público, ≤8 MB, sRGB) o `thumb_offset` en ms (por defecto 0). Si van ambos, se usa `cover_url`. | [OFICIAL-B] | misma URL |
| Hashtags en la app | Ayuda antigua: hasta 30. @creators (18-dic-2025, Threads): bajará gradualmente a 5 por Reel o publicación. No confirmado en el help center. Recomendación práctica: máximo 5. | [CONFLICTO] | https://help.instagram.com/351460621611097 · https://www.threads.com/@creators/post/DSalXGPCWM4 |
| Safe zone | — | NO VERIFICADO | comprobar en https://help.instagram.com/ |
| Recorte de la portada en la grilla del perfil | No figura en la investigación | NO VERIFICADO | comprobar en https://help.instagram.com/ |
| Peso de palabras clave en la búsqueda | No figura en la investigación | NO VERIFICADO | comprobar en https://creators.instagram.com/ |
| Flujo de publicación | `POST /{ig-user-id}/media` (REELS) → estado del contenedor (`status_code`) → `POST /{ig-user-id}/media_publish` con `creation_id` | [OFICIAL-B] | https://developers.facebook.com/docs/instagram-platform/content-publishing/ |
| Tipo de cuenta | Profesional (Business o Creator) | [OFICIAL-B] | https://developers.facebook.com/documentation/instagram-platform/overview |
| Límite de publicaciones por API | 100 / 24 h (guía) frente a 50 / 24 h (referencia); 400 contenedores / 24 h; los contenedores expiran a las 24 h | [CONFLICTO] | https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/content_publishing_limit |
| Etiqueta de IA | «AI info» obligatoria con video fotorrealista o audio realista creado o alterado digitalmente (Meta) | [OFICIAL-B] | https://about.fb.com/news/2026/02/meta-prepares-for-2026-us-midterms/ |
| Originalidad | Las cuentas con mayoría de contenido no original salen de las recomendaciones; recuperan la elegibilidad cuando la mayoría de lo publicado en 30 días es original | [OFICIAL-B] | https://creators.instagram.com/original-content-guidelines · https://creators.instagram.com/blog/rewarding-original-creators-on-instagram |
| Métricas de Reels | `views`, `reach`, `saved`, `shares`, `likes`, `comments`, `total_interactions`, `ig_reels_avg_watch_time`. Obsoletas desde v22.0: `plays`, `clips_replays_count`, `ig_reels_aggregated_all_plays_count`, `impressions`. | [OFICIAL-B] | https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights |

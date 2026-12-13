# Facebook Reels: hechos de plataforma usados por esta skill

Copiados de `cartoon-studio/docs/research/plataformas-y-apis.md` (2026-12-13). No añadas filas de memoria.
[OFICIAL-B] = atribuido a página oficial por resultados de búsqueda (confirmar en la URL). [CONFLICTO] = fuentes oficiales contradictorias. NO VERIFICADO = sin fuente oficial.

| Tema | Dato | Estado | Fuente |
|---|---|---|---|
| Duración en la app | Cualquier duración y orientación; desde 2025 todo video se comparte como Reel. Mínimo 3 s, sin máximo. | [OFICIAL-B] | https://www.facebook.com/business/help/581040529926114 · https://creators.facebook.com/tools/reels |
| Página antigua de 60 s | Sigue diciendo 60 s; desactualizada | [CONFLICTO] | https://www.facebook.com/business/help/447121939935381 |
| Archivo por API | .mp4 recomendado, 9:16, 1080×1920 recomendado (mínimo 540×960), de 24 a 60 fps, H.264/H.265, AAC estéreo a 48 kHz | [OFICIAL-B] | https://developers.facebook.com/documentation/video-api/guides/reels-publishing |
| Duración por API | De 3 a 90 s; como historia de Página, máximo 60 s | [OFICIAL-B] | misma URL |
| Campos opcionales por API | `description`, `title`, programación (entre 10 min y 29 días a futuro), lugar | [OFICIAL-B] | misma URL |
| Límite de caption o hashtags | — | NO VERIFICADO | comprobar en https://www.facebook.com/business/help/ |
| Tamaño máximo por API | — | NO VERIFICADO | comprobar en https://developers.facebook.com/documentation/video-api/guides/reels-publishing |
| Portada / miniatura del Reel | No figura en la investigación | NO VERIFICADO | comprobar en https://developers.facebook.com/documentation/video-api/guides/reels-publishing |
| Endpoint y permisos | `POST /{page_id}/video_reels` (start → rupload → finish con `video_state=PUBLISHED`). `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`; token de Página con CREATE_CONTENT. | [OFICIAL-B] | misma URL |
| Límite de publicaciones por API | 30 Reels / 24 h por Página | [OFICIAL-B] | misma URL |
| Etiqueta de IA | «AI info» obligatoria en contenido orgánico con video fotorrealista o audio realista creado o alterado digitalmente. Meta puede penalizar si no se usa. | [OFICIAL-B] | https://about.fb.com/news/2026/02/meta-prepares-for-2026-us-midterms/ |
| Sin etiqueta (2-dic-2026) | El contenido IA realista sin etiqueta, y a veces el perfil, puede quedar excluido de recomendaciones | [OFICIAL-B] | https://about.fb.com/news/2024/04/metas-approach-to-labeling-ai-generated-content-and-manipulated-media/ |
| Página «AI-generated Page» | Las Páginas que muestran regularmente a una persona generada con IA deben llevar esa etiqueta. Si aplica a personajes cartoon: NO VERIFICADO. | [OFICIAL-B] / interpretación NO VERIFICADO | misma URL |
| Originalidad (mar-2026) | Resubidas, ediciones mínimas y «narración sin valor añadido» = no original. Cuentas con mayoría de contenido no original: no recomendables y desmonetizables. | [OFICIAL-B] | https://about.fb.com/news/2026/03/rewarding-original-creators-on-facebook/ · https://www.facebook.com/business/help/169845596919485 |
| Métricas de Reels | `blue_reels_play_count` (sin repeticiones), `fb_reels_total_plays` (con repeticiones), `post_video_avg_time_watched` (ms, incluye repeticiones), `post_impressions_unique` (no verificada individualmente) | [OFICIAL-B] | https://developers.facebook.com/docs/graph-api/reference/video/video_insights |
| Monetización | Content Monetization solo por invitación; El Salvador NO VERIFICADO | [OFICIAL-B] | https://creators.facebook.com/helping-creators-earn-from-more-types-of-content |

## Huecos (no los rellenes)

- Si `title` se muestra en el Reel publicado.
- Reglas de Meta sobre «engagement bait»: no están en la investigación. NO VERIFICADO — comprobar en https://transparency.meta.com/
- Si los hashtags afectan la distribución de Reels en Facebook.

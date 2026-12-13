# TikTok: hechos de plataforma usados por esta skill

Copiados de `cartoon-studio/docs/research/plataformas-y-apis.md` (investigación del 2026-12-13). No añadas filas de memoria.
Etiquetas: [OFICIAL-B] = texto atribuido a una página oficial por resultados de búsqueda; confírmalo en la URL antes de producción.
[CONFLICTO] = las fuentes oficiales se contradicen. NO VERIFICADO = sin fuente oficial.

| Tema | Dato | Estado | Fuente |
|---|---|---|---|
| Duración en la app | Grabados en la app: hasta 10 min. Subidos: hasta 60 min. | [OFICIAL-B] | https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools |
| Duración por API | La mayoría de los creadores puede publicar 3 min, algunos 5 o 10. El desarrollador envía como máximo 10 min. El límite real está en `max_video_post_duration_sec` (Query Creator Info). | [OFICIAL-B] | https://developers.tiktok.com/docs/en/content-posting-api-media-transfer-guide · https://developers.tiktok.com/docs/en/content-posting-api-reference-query-creator-info |
| Archivo por API | MP4 (recomendado), WebM, MOV. H.264 (recomendado), H.265, VP8, VP9. Máximo 4 GB. De 23 a 60 fps. Entre 360 y 4096 px por lado. | [OFICIAL-B] | https://developers.tiktok.com/docs/en/content-posting-api-media-transfer-guide |
| Caption (Direct Post de video) | `title` de hasta 2200 runas UTF-16 | [OFICIAL-B] | https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post |
| Caption en la app (4000) | Solo en páginas «discover» y de usuarios | NO VERIFICADO | — comprobar en https://support.tiktok.com/ |
| Hashtags (límite de 5) | Solo en fuentes de usuarios; una dice que no hay límite publicado | NO VERIFICADO | — comprobar en https://support.tiktok.com/ |
| Portada por API | `video_cover_timestamp_ms` según la referencia de Direct Post (no se leyó textualmente) | NO VERIFICADO | https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post |
| Safe zone | Solo hay guía para anuncios: no poner texto en el área inferior (botones, usuario, caption). Exportar a 1080×1920. Sin márgenes en píxeles para contenido orgánico (NO VERIFICADO). | [OFICIAL-B] (anuncios) | https://ads.tiktok.com/resources/help/article/tiktok-auction-in-feed-ads?redirected=1 · https://ads.tiktok.com/business/en-US/guides/video-advertising-guide |
| Campos de `post_info` | `privacy_level` (uno de los valores de Query Creator Info), `disable_duet`, `disable_stitch`, `disable_comment`, `brand_content_toggle`, `brand_organic_toggle`, `is_aigc` | [OFICIAL-B] | https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post |
| `is_aigc=true` | Añade la etiqueta «Creator labeled as AI-generated» | [OFICIAL-B] | https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post |
| Cliente no auditado | Todo queda privado. Máximo 5 usuarios en 24 h. Cuentas privadas al publicar. Solo `SELF_ONLY`. | [OFICIAL-B] | https://developers.tiktok.com/docs/en/content-sharing-guidelines |
| Tope diario por creador | Existe, pero sin cifra | NO VERIFICADO | https://developers.tiktok.com/docs/en/content-sharing-guidelines |
| Modo Upload (bandeja) | `video.upload`: el creador termina la publicación en la app. Es la alternativa realista sin auditoría. | [OFICIAL-B] | https://developers.tiktok.com/docs/en/content-posting-api-reference-upload-video |
| Disponibilidad regional de la API | Posible restricción al EEE y el Reino Unido | NO VERIFICADO | developers.tiktok.com (portada) |
| Etiqueta de IA | Obligatoria si es realista. Para IA no realista se «anima» a etiquetar. Los estilos artísticos (p. ej., anime) no la requieren según Creator Academy. Sin etiqueta, el contenido puede ser retirado, restringido o etiquetado. Normas vigentes desde el 24-sep-2026. | [OFICIAL-B] | https://www.tiktok.com/community-guidelines/en/integrity-authenticity · https://support.tiktok.com/en/using-tiktok/creating-videos/ai-generated-content |
| Originalidad (Creator Rewards) | Original = «diseñado, filmado y producido por ti». No cuentan: Duet/Stitch, contenido con marcas de agua de otros, lip-sync o música con copyright de más de 1 min, «mínimo aporte original». Las reglas no mencionan la IA explícitamente. | [OFICIAL-B] | https://support.tiktok.com/en/business-and-creator/creator-rewards-program/creator-rewards-program |
| Creator Rewards | 18+, 10 000 seguidores, 100 000 vistas en 30 días, cuenta personal (no Business), videos de **más de 1 min**, vistas <5 s no cuentan | [OFICIAL-B] | misma URL (detalle en `monetization-manager`) |
| Métricas por API | Display API: `view_count`, `like_count`, `comment_count`, `share_count`, `duration`, `title`. Sin retención. | [OFICIAL-B] | https://developers.tiktok.com/docs/en/tiktok-api-v2-video-query |

## Lo que esta skill NO sabe (no lo inventes)

- Si los hashtags o la hora afectan la distribución: NO VERIFICADO.
- Reglas sobre «cebo de interacción» en TikTok: no están en la investigación. NO VERIFICADO — comprobar en https://www.tiktok.com/community-guidelines/en/integrity-authenticity
- Etiqueta de contenido de marca (requisitos detallados): NO VERIFICADO — comprobar en https://support.tiktok.com/

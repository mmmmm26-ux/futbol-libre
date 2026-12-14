# Diccionario de métricas y normalización

Fuente principal: `cartoon-studio/docs/research/plataformas-y-apis.md`, sección 2.5 (2026-12-13), con las URLs oficiales citadas abajo.
Certeza del mapeo: **ALTA** (la definición está en la investigación y coincide con el campo), **MEDIA** (el nombre coincide pero falta un detalle:
unidad, repeticiones, verificación individual), **INCIERTA** (no está en la investigación; NO VERIFICADO). Un mapeo INCIERTO no se usa en
conclusiones hasta comprobarlo en la URL y actualizar esta tabla.

## Campos normalizados

| Campo | Significado | Unidad |
|---|---|---|
| `views` | Reproducciones según la definición de la plataforma. **Siempre con `views_basis`**. | conteo |
| `views_basis` | `inicios_con_repeticiones` · `reproducciones_sin_repeticiones` · `vistas_calificadas` · `definicion_no_verificada` | etiqueta |
| `reach` | Cuentas únicas alcanzadas | conteo |
| `impressions` | Veces mostrado (no reproducido) | conteo |
| `avg_watch_s` | Tiempo medio de visualización por reproducción. Con `avg_watch_incluye_repeticiones` (sí/no/desconocido). | segundos |
| `completion_rate` | Fracción de reproducciones que llegan al final | 0–1 |
| `likes`, `comments`, `shares`, `saves` | Interacciones | conteo |
| `follows` | Seguidores ganados atribuidos a la publicación | conteo |
| `subs` | Suscriptores ganados (YouTube) | conteo |
| `revenue_usd` | Ingreso **reportado por la plataforma**; las estimaciones van marcadas `estimado: true` y no cuentan como resultado (ver `monetization-manager`) | USD |

## YouTube Shorts — YouTube Analytics API (`reports.query`)
Fuente: [OFICIAL-B] https://developers.google.com/youtube/analytics/metrics

| Métrica de plataforma | Campo normalizado | Certeza | Nota |
|---|---|---|---|
| `views` | `views`, `views_basis = inicios_con_repeticiones` | ALTA | Desde el 31-mar-2025, en Shorts cuenta cada inicio o repetición. |
| `engagedViews` | `views` alternativo, `views_basis = vistas_calificadas` | ALTA | Metodología anterior; base de la elegibilidad y los ingresos. **Preferida para comparar entre episodios de YouTube.** |
| `averageViewDuration` | `avg_watch_s`, `avg_watch_incluye_repeticiones = no` | ALTA | Excluye loops. |
| `averageViewPercentage` | (sin campo; guardar como `avg_view_pct` extra) | ALTA | Porcentaje medio visto. **No es** `completion_rate`. |
| `audienceWatchRatio` + dimensión `elapsedVideoTimeRatio` | curva de retención; `completion_rate` ≈ valor en el último punto | INCIERTA | La aproximación de finalización a partir del último punto de la curva es nuestra, no de la documentación. |
| `relativeRetentionPerformance` | extra `retencion_relativa` (0–1) | ALTA | Solo en la Analytics API; frente a videos de duración similar. |
| `likes`, `shares` | `likes`, `shares` | MEDIA | Listadas como «otras métricas, no verificadas una por una». |
| `subscribersGained` | `subs` | MEDIA | Ídem. |
| `estimatedMinutesWatched` | extra | MEDIA | Ídem. |
| comentarios | `comments` | INCIERTA | No figura en la investigación. NO VERIFICADO — comprobar en https://developers.google.com/youtube/analytics/metrics |
| impresiones / alcance | `impressions` / `reach` | INCIERTA | No figuran. NO VERIFICADO. |
| ingresos | `revenue_usd` (`estimado: true`) | INCIERTA | Requiere `yt-analytics-monetary.readonly`, que solo funciona en canales del YPP (403 en los demás). Nombre de la métrica: NO VERIFICADO. |

Scopes: `yt-analytics.readonly` (también se menciona `youtube.readonly` [CONFLICTO]) https://developers.google.com/youtube/analytics/reference/reports/query

## Instagram Reels — Media Insights
Fuente: [OFICIAL-B] https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights

| Métrica de plataforma | Campo normalizado | Certeza | Nota |
|---|---|---|---|
| `views` | `views`, `views_basis = definicion_no_verificada` | MEDIA | Si cuenta repeticiones no está en la investigación. |
| `reach` | `reach` | ALTA | |
| `saved` | `saves` | ALTA | |
| `shares` | `shares` | ALTA | |
| `likes` | `likes` | ALTA | |
| `comments` | `comments` | ALTA | |
| `total_interactions` | extra (control de suma) | ALTA | |
| `ig_reels_avg_watch_time` | `avg_watch_s` | MEDIA | Unidad y repeticiones: NO VERIFICADO. Comprobar antes de convertir. |
| `plays`, `clips_replays_count`, `ig_reels_aggregated_all_plays_count`, `impressions` | **no usar** | — | Obsoletas desde v22.0 (abr-2025) https://developers.facebook.com/documentation/instagram-platform/changelog/ |
| seguidores ganados | `follows` | INCIERTA | No figura. NO VERIFICADO. |
| tasa de finalización / curva | `completion_rate` | INCIERTA | No figura. NO VERIFICADO. |

## Facebook Reels — `/{video-id}/video_insights`
Fuente: [OFICIAL-B] https://developers.facebook.com/docs/graph-api/reference/video/video_insights

| Métrica de plataforma | Campo normalizado | Certeza | Nota |
|---|---|---|---|
| `blue_reels_play_count` | `views`, `views_basis = reproducciones_sin_repeticiones` | ALTA | Preferida para `views`. |
| `fb_reels_total_plays` | extra `views_con_repeticiones` | ALTA | Incluye repeticiones. |
| `post_video_avg_time_watched` | `avg_watch_s` = valor / 1000, `avg_watch_incluye_repeticiones = sí` | ALTA | Viene en ms e **incluye repeticiones**: no comparable directamente con YouTube `averageViewDuration`. |
| `post_impressions_unique` | `reach` | MEDIA | Impresiones únicas ≈ alcance; no verificada individualmente. |
| likes / reacciones, comentarios, compartidos | `likes`, `comments`, `shares` | INCIERTA | No figuran en video_insights en la investigación. NO VERIFICADO. |
| ingresos | `revenue_usd` | INCIERTA | Solo con Content Monetization (por invitación). NO VERIFICADO. |

## TikTok — Display API (Query Videos, `video.list`)
Fuente: [OFICIAL-B] https://developers.tiktok.com/docs/en/tiktok-api-v2-video-query

| Métrica de plataforma | Campo normalizado | Certeza | Nota |
|---|---|---|---|
| `view_count` | `views`, `views_basis = definicion_no_verificada` | MEDIA | Si cuenta repeticiones: NO VERIFICADO. |
| `like_count` | `likes` | ALTA | |
| `comment_count` | `comments` | ALTA | |
| `share_count` | `shares` | ALTA | |
| `duration` | `duracion_s` del video (metadato) | ALTA | |
| retención, tiempo medio, guardados, seguidores, alcance | `completion_rate`, `avg_watch_s`, `saves`, `follows`, `reach` | INCIERTA | La Display API no da retención. Solo por exportación manual de TikTok Studio u Organic API («performance analysis», métricas exactas NO VERIFICADO: https://business-api.tiktok.com/portal/docs/organic-api/v1.3). La Research API no sirve para un estudio comercial. |
| ingresos (Creator Rewards) | `revenue_usd` | INCIERTA | NO VERIFICADO. |

## Reglas de uso

1. Nunca compares `views` entre plataformas con `views_basis` distinto. Usa proporciones dentro de cada plataforma.
2. `avg_watch_s` con repeticiones (Facebook) y sin repeticiones (YouTube) no se comparan.
3. Cada vez que una exportación manual traiga columnas nuevas, añade la fila con su certeza y la fuente (archivo y fecha).
4. Cuando una plataforma cambie una definición (como YouTube el 31-mar-2025), corta la serie temporal en esa fecha.

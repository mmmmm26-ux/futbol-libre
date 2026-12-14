# Plataformas, APIs, políticas y herramientas para el estudio de cortos animados (vertical 1080x1920, ~60 s, español)

**Fecha de investigación:** 2026-12-13
**Alcance:** TikTok, Facebook Reels, Instagram Reels, YouTube Shorts; APIs de publicación y métricas; políticas de IA y monetización; ElevenLabs; alternativas libres; Agent Skills; servidores MCP.

## Método y nivel de confianza (leer primero)

- En esta sesión, `WebFetch` no pudo abrir `developers.tiktok.com` ni `developers.google.com` (bloqueados por la lista de red permitida). Por eso **la mayoría de los datos vienen de resultados de búsqueda web** que citan texto de páginas oficiales. Las páginas no se abrieron directamente.
- Etiquetas usadas:
  - **[REPO]**: verificado leyendo el repositorio clonado (git) en esta sesión.
  - **[OFICIAL-B]**: texto atribuido a una página oficial según el resultado de búsqueda. Conviene confirmarlo en la URL antes de usarlo en producción.
  - **[CONFLICTO]**: las fuentes oficiales se contradicen.
  - **NO VERIFICADO**: no se encontró ninguna fuente oficial o claramente autorizada.
- Las políticas cambian a menudo. Revisar de nuevo antes de cada integración o solicitud de auditoría.

## Tabla resumen

| Tema | TikTok | Facebook Reels | Instagram Reels | YouTube Shorts |
|---|---|---|---|---|
| Duración (subida manual) | Subidas de hasta 60 min; grabadas en la app, 10 min | Sin máximo según la ayuda actual; mínimo 3 s | Hasta 20 min; solo ≤3 min se recomiendan a no seguidores | ≤3 min y vertical o cuadrado = Short |
| Duración (vía API) | El máximo depende del creador (`max_video_post_duration_sec`); el desarrollador puede enviar hasta 10 min | 3–90 s (Reels Publishing API) | 3 s–15 min (IG User Media) | Las reglas de Shorts aplican igual |
| Tamaño máx. (API) | 4 GB | NO VERIFICADO | 300 MB | NO VERIFICADO (no se obtuvo de fuente oficial) |
| Texto | 2200 runas UTF-16 (título/caption, Direct Post de video) | NO VERIFICADO | 2200 caracteres, 30 hashtags, 20 @ (API) | Título 100; descripción 5000; tags 500 en total |
| Hashtags | Límite de 5: NO VERIFICADO (solo fuentes de usuarios) | NO VERIFICADO | 30 (API/ayuda antigua); 5 según anuncio de @creators de dic-2025 [CONFLICTO] | >60 hashtags: se ignoran todos |
| API de publicación | Content Posting API (Direct Post / Upload a bandeja) | `POST /{page_id}/video_reels` | Contenedor `/{ig-id}/media` (REELS) + `media_publish` | `videos.insert` |
| Requisito para publicar en público | Auditoría obligatoria; sin ella, solo SELF_ONLY y máx. 5 usuarios/24 h | App Review + Advanced Access si se gestionan Páginas de terceros | Advanced Access + revisión solo si se gestionan cuentas de terceros | Desde el 2-nov-2026 los proyectos no verificados ya no quedan forzados a privado [OFICIAL-B] |
| Límite de publicaciones | NO VERIFICADO (tope por creador) | 30 publicaciones por API / 24 h por Página | 50 o 100 / 24 h [CONFLICTO]; 400 contenedores / 24 h | Cubeta propia: 100 subidas/día por proyecto (por defecto) |
| Etiqueta de IA | Obligatoria si es realista; flag `is_aigc` en la API | Obligatoria si el video o audio es fotorrealista | Igual que Facebook (Meta) | Obligatoria si es realista; la animación no realista está exenta |
| Monetización | Creator Rewards: 10k seguidores, 100k vistas/30 d, videos >1 min, solo 8 países | Content Monetization por invitación, según país | Suscripciones por país; bonos NO VERIFICADO | YPP: 1k subs + 10M vistas de Shorts/90 d (20M para nuevos solicitantes desde el 1-feb-2027) |

---

## 1. Specs de publicación por plataforma

### TikTok
- **Duración:** "Los videos que grabas en TikTok pueden durar hasta 10 minutos. Los que subes pueden durar hasta 60 minutos." [OFICIAL-B] https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools
- **Vía API (Media Transfer Guide)** [OFICIAL-B] https://developers.tiktok.com/docs/en/content-posting-api-media-transfer-guide
  - Formatos: MP4 (recomendado), WebM, MOV. Códecs: H.264 (recomendado), H.265, VP8, VP9.
  - Tamaño: máximo 4 GB. FPS: de 23 a 60. Resolución: entre 360 y 4096 px por lado.
  - Duración: la mayoría de los creadores puede publicar 3 min y algunos 5 o 10 min. El desarrollador puede enviar como máximo 10 min y el usuario recorta en la app. El límite real se consulta con `max_video_post_duration_sec` en Query Creator Info (https://developers.tiktok.com/docs/en/content-posting-api-reference-query-creator-info).
  - Subida por chunks: entre 5 y 64 MB por chunk (el último hasta 128 MB), de 1 a 1000 chunks. Si el archivo pesa menos de 5 MB, se sube en un solo chunk.
- **Caption:** en Direct Post de video, `title` admite hasta 2200 runas UTF-16. En fotos, 90 runas. [OFICIAL-B] https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post
  - Límite de caption en la app (4000 caracteres): **NO VERIFICADO**. Solo aparece en páginas "discover" y en publicaciones de usuarios.
- **Hashtags:** el límite de 5 por publicación es **NO VERIFICADO**. Solo aparece en páginas de usuarios o "discover", y una de ellas dice que no hay un límite publicado.
- **Portada:** la API admite elegir el frame de portada (`video_cover_timestamp_ms`) según la referencia de Direct Post, pero no se pudo leer textualmente: **NO VERIFICADO**.
- **Safe zone:** solo hay guía oficial para anuncios. La zona segura depende de la longitud del caption y de los complementos interactivos. No se debe poner texto en el área inferior, donde aparecen botones, usuario y caption. TikTok ofrece archivos de safe zone descargables. [OFICIAL-B] https://ads.tiktok.com/resources/help/article/tiktok-auction-in-feed-ads?redirected=1 · Recomienda exportar a 1080×1920: https://ads.tiktok.com/business/en-US/guides/video-advertising-guide
  - No hay márgenes en píxeles para contenido orgánico: **NO VERIFICADO**.

### Facebook Reels
- **Duración en la app:** según la ayuda actual de Business, los Reels pueden tener cualquier duración y orientación (desde 2025 todo video se comparte como Reel). [OFICIAL-B] https://www.facebook.com/business/help/581040529926114 · Mínimo de 3 s sin máximo: https://creators.facebook.com/tools/reels
  - Una página antigua (https://www.facebook.com/business/help/447121939935381) todavía dice 60 s y está desactualizada [CONFLICTO].
- **Vía API (Reels Publishing API)** [OFICIAL-B] https://developers.facebook.com/documentation/video-api/guides/reels-publishing
  - .mp4 recomendado, relación 9:16, 1080×1920 recomendado (mínimo 540×960), de 24 a 60 fps.
  - Duración: de 3 a 90 s. Si se publica como historia de Página, máximo 60 s.
  - Códecs: H.264/H.265 y audio AAC estéreo a 48 kHz.
  - Campos opcionales: `description`, `title`, programación (entre 10 min y 29 días a futuro) y lugar.
- **Límite de caracteres o hashtags del caption:** **NO VERIFICADO**.

### Instagram Reels
- **Duración en la app:** se pueden grabar y editar clips que sumen hasta 20 min, pero los Reels de más de 3 min no se recomiendan a audiencias nuevas. [OFICIAL-B] https://help.instagram.com/225190788256708 · https://creators.instagram.com/faq
- **Vía API (IG User Media, `media_type=REELS`)** [OFICIAL-B] https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media
  - Duración entre 3 s y 15 min, máximo 300 MB, contenedor MOV/MP4 con moov atom al inicio, de 23 a 60 fps, 9:16 recomendado.
  - Caption: máximo 2200 caracteres, 30 hashtags y 20 menciones (@).
  - Portada: `cover_url` (JPEG público, máximo 8 MB, sRGB) o `thumb_offset` en ms (por defecto 0). Si se envían ambos, se usa `cover_url`.
- **Hashtags en la app:** la ayuda antigua permite hasta 30 (https://help.instagram.com/351460621611097). El 18-dic-2025, la cuenta oficial @creators anunció en Threads que el límite bajaría gradualmente a 5 por Reel o publicación (https://www.threads.com/@creators/post/DSalXGPCWM4). No se confirmó en el help center [CONFLICTO]. Recomendación práctica: usar como máximo 5.
- **Safe zone:** **NO VERIFICADO** (no se encontró guía oficial).

### YouTube Shorts
- **Clasificación:** los videos subidos desde el 15-oct-2024 con formato cuadrado o vertical y hasta 3 min se clasifican como Shorts. [OFICIAL-B] https://support.google.com/youtube/answer/15424877
- **Título:** `snippet.title` admite como máximo 100 caracteres, sin `<` ni `>`. **Descripción:** máximo 5000 caracteres. **Tags:** 500 caracteres en total. [OFICIAL-B] https://developers.google.com/youtube/v3/docs/videos
- **Hashtags:** si un video tiene más de 60, se ignoran todos. Junto al título se muestran hasta 3. [OFICIAL-B] https://support.google.com/youtube/answer/6390658
- **Miniatura:** se puede subir una miniatura personalizada de Short desde YouTube Studio en computadora, en relación 9:16. Requiere cuenta verificada. También se puede elegir un frame desde la app. [OFICIAL-B] https://support.google.com/youtube/answer/72431
- **Safe zone para Shorts orgánicos:** **NO VERIFICADO**. Solo existe la plantilla de Google Ads para anuncios verticales de 1080×1920: https://support.google.com/google-ads/answer/13547298

---

## 2. APIs oficiales de publicación y métricas

### 2.1 TikTok Content Posting API
- **Dos modos** [OFICIAL-B]
  - **Direct Post**: `POST /v2/post/publish/video/init/` con el scope `video.publish`. Publica directamente en el perfil. https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post
  - **Upload (bandeja o borrador)**: `POST /v2/post/publish/inbox/video/init/` con el scope `video.upload`. El creador termina la publicación desde la notificación en la app. https://developers.tiktok.com/docs/en/content-posting-api-reference-upload-video
  - **Estado**: el endpoint de estado acepta cualquiera de los dos scopes. Estados posibles: `SEND_TO_USER_INBOX`, entre otros. https://developers.tiktok.com/docs/en/content-posting-api-reference-get-video-status
- **Clientes no auditados** [OFICIAL-B] https://developers.tiktok.com/docs/en/content-sharing-guidelines
  - Todo lo publicado queda en visualización privada. Para levantar la restricción, el cliente debe pasar una auditoría de cumplimiento de los Términos.
  - Como máximo 5 usuarios pueden publicar en una ventana de 24 h.
  - Las cuentas deben ser privadas al momento de publicar. Solo se permite `SELF_ONLY`.
  - Tope diario de publicaciones por creador: la guía dice que existen topes para clientes auditados y no auditados, pero no se obtuvo la cifra: **NO VERIFICADO**.
- **Campos de `post_info`** [OFICIAL-B]
  - `privacy_level` debe ser uno de los valores devueltos por Query Creator Info.
  - Otros campos: `disable_duet`, `disable_stitch`, `disable_comment`, `brand_content_toggle` y `brand_organic_toggle`.
  - **`is_aigc=true`** añade la etiqueta "Creator labeled as AI-generated".
- **Procedimiento de auditoría y App Review** [OFICIAL-B] https://developers.tiktok.com/docs/en/app-review-guidelines · https://developers.tiktok.com/docs/en/getting-started-faq
  1. Crear la app y verificar la propiedad de las URLs de Términos, Privacidad y web. Es obligatorio para las apps que usan la URL de subida de la Content Posting API.
  2. Probar en sandbox.
  3. Enviar a revisión con entre 1 y 5 videos demo (máximo 50 MB cada uno). Los videos deben mostrar el flujo completo de punta a punta con cada producto y scope.
  4. No se aprueban apps "para uso privado o personal" ni apps en desarrollo.
  5. La UX de Direct Post debe cumplir estos requisitos:
     - mostrar el nickname del creador;
     - mostrar una vista previa;
     - pedir consentimiento explícito con referencia a la Music Usage Confirmation;
     - no añadir marcas de agua promocionales.
  6. Para quitar la restricción a privado, solicitar después la auditoría de la Content Posting API.
- **Implicación para el estudio:** una app interna "para uso propio" corre el riesgo de no ser aprobada. Mientras no haya auditoría, la alternativa realista es **Upload a la bandeja** y que el creador publique manualmente.
- **Nota de disponibilidad:** un resultado de búsqueda menciona que la portada de developers.tiktok.com limita la Content Posting API al EEE y el Reino Unido. Puede ser un artefacto de la página: **NO VERIFICADO**.
- **Alternativa empresarial:** la Organic API de TikTok for Business tiene `/business/video/publish/` (https://business-api.tiktok.com/portal/docs/organic-api/v1.3) [OFICIAL-B]. Sus requisitos de acceso no se verificaron.

### 2.2 Meta: Reels en Página de Facebook
- **Endpoint:** `POST /{page_id}/video_reels` con `upload_phase=start`, luego la subida a `rupload` y al final `upload_phase=finish` con `video_state=PUBLISHED`. https://developers.facebook.com/documentation/video-api/guides/reels-publishing [OFICIAL-B]
- **Permisos:** `pages_show_list`, `pages_read_engagement` y `pages_manage_posts`. Se necesita un Page access token de un usuario con la tarea CREATE_CONTENT.
- **Límite:** 30 Reels publicados por API cada 24 h por Página.
- **App Review y Advanced Access** [OFICIAL-B] https://developers.facebook.com/docs/graph-api/overview/access-levels · https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide.md
  - Advanced Access exige Business Verification.
  - Cada permiso necesita un screencast (1080p o más, UI en inglés, sin audio) y una descripción propia.
  - Se requiere al menos una llamada exitosa por permiso en los 30 días previos al envío.
  - Si la app solo opera Páginas propias con usuarios que tienen rol en la app, basta con Standard Access. Esto se deduce del modelo de niveles de acceso; el detalle textual para `pages_manage_posts` es **NO VERIFICADO**.

### 2.3 Meta: Instagram Content Publishing (Reels)
- **Flujo:** `POST /{ig-user-id}/media` con `media_type=REELS`, `video_url`, `caption` y `cover_url` o `thumb_offset`. Después se consulta el estado del contenedor (`status_code`) y se llama a `POST /{ig-user-id}/media_publish` con `creation_id`. https://developers.facebook.com/docs/instagram-platform/content-publishing/ [OFICIAL-B]
- **Tipo de cuenta:** cuenta profesional (Business o Creator). https://developers.facebook.com/documentation/instagram-platform/overview [OFICIAL-B]
- **Permisos:**
  - Con Instagram Login: `instagram_business_basic` + `instagram_business_content_publish`, que reemplaza a `business_content_publish`.
  - Con Facebook Login: `instagram_basic` + `instagram_content_publish` + permisos de Página.
  - La ortografía del nombre del permiso varía entre páginas de la documentación [CONFLICTO].
- **App Review:** solo se requiere Advanced Access, con revisión y Business Verification, si la app sirve a cuentas que no son tuyas. Para cuentas propias, Standard Access sin revisión. https://developers.facebook.com/documentation/instagram-platform/app-review [OFICIAL-B]
- **Límites:**
  - Publicaciones por API cada 24 h: **100** según la guía de Content Publishing y **50** según la referencia `content_publishing_limit` [CONFLICTO]. El uso real se consulta en `GET /{ig-user-id}/content_publishing_limit`. https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/content_publishing_limit
  - 400 contenedores cada 24 h. Los contenedores expiran a las 24 h.

### 2.4 YouTube Data API v3: `videos.insert`
- **Scopes OAuth:** `https://www.googleapis.com/auth/youtube.upload`, o los más amplios `youtube` y `youtube.force-ssl`. [OFICIAL-B] https://developers.google.com/youtube/data/guides/authentication
- **Cuota** [OFICIAL-B] https://developers.google.com/youtube/data/reference/rest/v3/videos/insert · https://developers.google.com/youtube/data/revision_history
  - Desde jun-2026 la cuota es granular: `videos.insert` tiene una cubeta propia ("1 unidad por llamada, límites por defecto de 100 subidas por día y 100 por minuto por proyecto"). Las demás llamadas comparten 10 000 unidades/día.
  - [CONFLICTO]: el historial de revisiones del 4-dic-2025 dice que el coste por subida bajó de ~1600 a ~100 unidades. El valor real se debe revisar en Google Cloud Console > Quotas.
  - Las cuotas se reinician a medianoche, hora del Pacífico.
- **Proyectos no verificados:** el historial de revisiones del 2-nov-2026 dice: "los videos subidos con videos.insert desde proyectos de API no verificados ya no están restringidos a modo privado". Esto revierte la política del 28-jul-2020. Si no se especifica `status.privacyStatus`, el valor por defecto es public. Algunas subidas pueden quedar privadas según la configuración de la cuenta. [OFICIAL-B]
- **Auditoría:** solo hace falta para pedir más cuota que la predeterminada. Se hace con el formulario "YouTube API Services – Audit and Quota Extension Form" (https://support.google.com/youtube/contact/yt_api_form). Guía: https://developers.google.com/youtube/data/guides/quota_and_compliance_audits
- **Verificación OAuth de Google:** la app OAuth en modo "Testing" o sin verificar para scopes sensibles tiene limitaciones propias de Google Cloud. Detalle **NO VERIFICADO** en esta sesión.

### 2.5 Métricas disponibles por API

**YouTube Analytics API** (`reports.query`) [OFICIAL-B] https://developers.google.com/youtube/analytics/metrics

| Métrica | Qué mide |
|---|---|
| `views` | Vistas. Desde el 31-mar-2025, en Shorts cuenta cada inicio o repetición. |
| `engagedViews` | Vistas con la metodología anterior. Es la base de la elegibilidad y los ingresos. |
| `averageViewDuration` | Duración media de reproducción en segundos. Excluye loops. |
| `averageViewPercentage` | Porcentaje medio del video visto. |
| `audienceWatchRatio` | Retención absoluta. Se usa con la dimensión `elapsedVideoTimeRatio`. |
| `relativeRetentionPerformance` | Retención relativa de 0 a 1 frente a videos de duración similar. Solo disponible en la Analytics API. |

- Otras métricas: `likes`, `shares`, `subscribersGained` y `estimatedMinutesWatched` (no verificadas una por una).
- **Scopes:** `yt-analytics.readonly`. Para ingresos, `yt-analytics-monetary.readonly`, que solo funciona en canales del YPP y devuelve 403 en los demás (revisión de sep-2026).
- [CONFLICTO]: la referencia también menciona `youtube.readonly`. https://developers.google.com/youtube/analytics/reference/reports/query

**Instagram Media Insights (Reels)** [OFICIAL-B] https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights
- Métricas: `views`, `reach`, `saved`, `shares`, `likes`, `comments`, `total_interactions` e `ig_reels_avg_watch_time` (solo Reels). El total de tiempo de reproducción no está verificado.
- Obsoletas desde v22.0 (abr-2025): `plays`, `clips_replays_count`, `ig_reels_aggregated_all_plays_count` e `impressions`. https://developers.facebook.com/documentation/instagram-platform/changelog/

**Facebook Reels (`/{video-id}/video_insights`)** [OFICIAL-B] https://developers.facebook.com/docs/graph-api/reference/video/video_insights
- Métricas: `blue_reels_play_count` (sin repeticiones), `fb_reels_total_plays` (con repeticiones), `post_video_avg_time_watched` (ms, incluye repeticiones) y `post_impressions_unique`. Esta última no se verificó individualmente.

**TikTok**
- **Display API** (Query Videos, scope `video.list`, hasta 20 IDs por llamada): devuelve `view_count`, `like_count`, `comment_count`, `share_count`, `duration` y `title`. No hay métricas de retención. [OFICIAL-B] https://developers.tiktok.com/docs/en/tiktok-api-v2-video-query
- **Research API**: solo para investigadores académicos o independientes sin fines de lucro, con solicitud y aprobación. No sirve para un estudio comercial. https://developers.tiktok.com/docs/en/about-research-api
- **Organic API / Social MCP de TikTok for Business**: incluye "performance analysis". Las métricas exactas son **NO VERIFICADO**.

---

## 3. Políticas sobre contenido generado con IA o sintético

### YouTube
- **Divulgación** [OFICIAL-B] https://support.google.com/youtube/answer/14328491
  - Es obligatoria para contenido realista alterado o sintético: personas reales diciendo cosas que no dijeron, eventos o lugares realistas falsos.
  - **No hace falta divulgar** el contenido claramente irreal, **animado** o de fantasía, ni la ayuda de producción (guion, título, miniatura con IA).
  - Se marca en YouTube Studio > Atributos > "AI use".
  - Desde mayo-2026 hay detección automática mediante señales internas y C2PA.
  - En Shorts, la etiqueta aparece superpuesta en el video.
  - No divulgar de forma reiterada puede llevar a etiqueta manual, retiro del contenido o suspensión del YPP. Divulgar no afecta la monetización.
- **Contenido inauténtico** (YPP, jul-2025) [OFICIAL-B] https://support.google.com/youtube/answer/1311392 · https://support.google.com/youtube/blog/356734251
  - "Repetitious content" pasó a llamarse **"inauthentic content"**: contenido repetitivo o producido en masa.
  - Ejemplos: historias narradas con diferencias superficiales y slideshows con la misma narración.
  - Usar IA no impide monetizar, pero las reglas aplican igual. La consecuencia puede ser la suspensión de la monetización del canal.
  - La política de "reused content" sigue aparte.
- **Shorts originales:** YouTube anunció que prioriza el contenido original en el feed de Shorts y reduce el alcance de las resubidas sin aporte propio. https://support.google.com/youtube/thread/470890423 [OFICIAL-B]
- **Implicación para una serie animada:** hay que variar guion, estructura y personajes entre episodios. Evitar plantillas idénticas con TTS y cambios mínimos.

### TikTok
- **Etiquetado** [OFICIAL-B] https://www.tiktok.com/community-guidelines/en/integrity-authenticity · https://support.tiktok.com/en/using-tiktok/creating-videos/ai-generated-content
  - Es obligatorio etiquetar el contenido IA o muy editado que muestre escenas o personas **realistas**. Para contenido totalmente IA no realista, se "anima" a etiquetar.
  - Los estilos artísticos (por ejemplo, anime) no requieren etiqueta, según Creator Academy.
  - Formas de etiquetar: el toggle en la app, la API (`is_aigc`) o la detección por C2PA.
  - El contenido sin etiqueta puede ser retirado, restringido o etiquetado.
  - Versión de las Normas: publicada el 25-ago-2026, vigente desde el 24-sep-2026.
- **Originalidad en Creator Rewards** [OFICIAL-B] https://support.tiktok.com/en/business-and-creator/creator-rewards-program/creator-rewards-program
  - Contenido original es el "diseñado, filmado y producido por ti" que muestre experiencia, talento o creatividad.
  - No cuentan como originales:
    - Duet y Stitch;
    - contenido copiado con marcas de agua de otros;
    - lip-sync o música con copyright de más de 1 min;
    - contenido con "mínimo aporte original" (Creator Academy).
  - Las reglas oficiales **no mencionan la IA de forma explícita**. Los relatos de rechazos por uso de IA son anecdóticos: **NO VERIFICADO**.

### Meta (Facebook e Instagram)
- **Divulgación:** es obligatorio usar la herramienta de etiqueta "AI info" en contenido orgánico con video fotorrealista o audio realista creado o alterado digitalmente. Meta puede penalizar si no se usa. https://about.fb.com/news/2026/02/meta-prepares-for-2026-us-midterms/ [OFICIAL-B]
  - Actualización del 2-dic-2026: el contenido IA realista sin etiqueta, y a veces el perfil que lo publica, puede quedar excluido de recomendaciones. https://about.fb.com/news/2024/04/metas-approach-to-labeling-ai-generated-content-and-manipulated-media/ [OFICIAL-B]
  - Las Páginas que muestran regularmente a una persona generada con IA deben llevar la etiqueta "AI-generated Page".
- **Originalidad en Facebook** (mar-2026) https://about.fb.com/news/2026/03/rewarding-original-creators-on-facebook/ [OFICIAL-B]
  - Las resubidas, las ediciones mínimas y la "narración sin valor añadido" cuentan como no originales.
  - Las cuentas que publican sobre todo contenido no original pueden ser no recomendables y quedar desmonetizadas.
  - Política de socios: https://www.facebook.com/business/help/169845596919485
- **Originalidad en Instagram** https://creators.instagram.com/original-content-guidelines · https://creators.instagram.com/blog/rewarding-original-creators-on-instagram [OFICIAL-B]
  - Las cuentas que publican sobre todo contenido no original en Reels, fotos o carruseles salen de las recomendaciones.
  - Recuperan la elegibilidad cuando la mayoría de lo publicado en 30 días es original.

---

## 4. Requisitos de monetización vigentes

### YouTube Partner Program
- **Requisitos actuales** [OFICIAL-B] https://support.google.com/youtube/answer/72851
  - 1000 suscriptores y además 4000 horas de visualización en 12 meses **o** 10M de vistas calificadas de Shorts en 90 días.
  - YPP ampliado (fan funding y Shopping, sin anuncios): 500 suscriptores, 3 subidas públicas en 90 días y 3M de vistas de Shorts en 90 días. https://support.google.com/youtube/answer/13429240
  - Solo cuentan las vistas de Shorts públicos en el feed de Shorts.
- **Cambios desde el 1-feb-2027** [OFICIAL-B] https://support.google.com/youtube/answer/12843009 · https://blog.youtube/news-and-events/youtube-partner-program-updates-2027-new-opportunities-earn/
  - Los nuevos solicitantes necesitarán 1000 suscriptores y además 8000 horas en 365 días o 20M de vistas de Shorts en 90 días.
  - Para cobrar del Shorts Creator Pool cada mes habrá que mantener 10M de vistas de Shorts en 90 días.
  - Hay que aceptar los nuevos términos antes del 31-ene-2027.
  - No afecta a quienes ya están en el YPP. El YPP ampliado de 500 suscriptores no cambia.
- **El Salvador:** aparece en la lista de disponibilidad del YPP ampliado, con despliegue completo. https://support.google.com/youtube/answer/7101720 · https://support.google.com/youtube/troubleshooter/13536952 [OFICIAL-B]

### TikTok Creator Rewards Program
- **Requisitos** [OFICIAL-B] https://support.tiktok.com/en/business-and-creator/creator-rewards-program/creator-rewards-program
  - Tener 18 años o más, 10 000 seguidores y 100 000 vistas en 30 días.
  - Cuenta personal (no Business), pública y al día.
  - **Videos de más de 1 minuto**, con al menos 1000 vistas calificadas en el For You.
  - Las vistas de menos de 5 s no cuentan.
  - En EE. UU. el pago mínimo es de 50 USD.
- **Países:** EE. UU., Reino Unido, Alemania, Japón, Corea del Sur, Francia, **México** (desde el 1-oct-2025) y Brasil. https://www.tiktok.com/creator-academy/article/eligibility [OFICIAL-B]
  - **El Salvador no aparece en la lista** (la lista oficial es antigua; recomprobar).
- **Implicación:** un video de unos 60 s queda justo en el límite. Para ser elegible, la duración debe ser **mayor que 1:00**.

### Facebook Content Monetization
- Es **solo por invitación**. Se expresa interés en Professional Dashboard > Monetization > Content Monetization. https://creators.facebook.com/helping-creators-earn-from-more-types-of-content [OFICIAL-B]
- Requiere residir en un país elegible.
- Las listas de países que se encontraron son de 2023–2024 e incluyen México, Colombia, Argentina y Perú. **El Salvador: NO VERIFICADO.**
- Creator Fast Track solo aplica en EE. UU., Canadá, Reino Unido y Australia. https://creators.facebook.com/creator-fast-track
- In-Stream Ads depende del país y del idioma: https://www.facebook.com/business/help/267128784014981

### Instagram
- **Suscripciones:** la lista de países de 2023 incluye México, Chile, Colombia, Perú y Brasil, pero no El Salvador. https://creators.instagram.com/blog/bringing-subscriptions-to-more-creators-on-instagram [OFICIAL-B]
- **Bonos:** los requisitos y la disponibilidad actuales son **NO VERIFICADO**. Hay una página genérica de elegibilidad: https://help.instagram.com/427415519366046

---

## 5. ElevenLabs

- **Uso comercial por plan** [OFICIAL-B] https://help.elevenlabs.io/hc/en-us/articles/13313564601361 · https://elevenlabs.io/pricing
  - **Free:** sin licencia comercial, uso personal y no comercial. Requiere atribución ("elevenlabs.io" o "11.ai" en el título).
  - **Todos los planes de pago incluyen licencia comercial**, salvo para servicios Beta.
- **Planes (dic-2026)**

| Plan | Precio | Créditos/mes | Incluye |
|---|---|---|---|
| Free | 0 USD | 10k | — |
| Starter | 6 USD/mes | 30k | Licencia comercial e Instant Voice Cloning |
| Creator | 22 USD/mes | 121k | Professional Voice Cloning |
| Pro | 99 USD/mes | 600k | PCM 44.1 kHz por API |
| Scale | 299 USD/mes | 1.8M | — |
| Business | 990 USD/mes | 6M | — |

  - Una página muestra otras cifras (Creator 100k, Pro 500k) [CONFLICTO]. Verificar en la cuenta.
- **TTS: créditos por carácter** [OFICIAL-B] https://elevenlabs.io/pricing/api · https://help.elevenlabs.io/hc/en-us/articles/35869113958801
  - Por API, **Eleven v3 y Multilingual v2 cuestan 1 crédito por carácter**. Flash y Turbo cuestan 0.5. También aparece Eleven v4 a 1 crédito y v4 Turbo a 0.5.
  - En la web, todos los modelos cuestan 1 crédito por carácter.
  - En USD por API: unos 0.08 por cada 1000 caracteres (v3, Multilingual v2) y 0.04 (Flash/Turbo).
- **Efectos de sonido:** 200 créditos por generación, o 40 créditos por segundo si se fija la duración (de 0.1 a 30 s). Son libres de regalías y de uso comercial en planes de pago. El plan Free exige atribución. https://elevenlabs.io/docs/capabilities/sound-effects [OFICIAL-B]
- **Música (Eleven Music)**
  - Cuesta unos 900 créditos por minuto, o 0.15 USD por minuto por API.
  - Licencia comercial "en planes Starter o superiores" según la página de API. Sin embargo, los términos del modelo marcan algunos planes como "solo uso individual" y excluyen cine, TV, radio y juegos en algunos niveles [CONFLICTO].
  - Hay que revisar la tabla "Music Commercial Rights" antes de usarla. https://elevenlabs.io/eleven-music-model-specific-terms
- **Uso de la suscripción por API:** `GET https://api.elevenlabs.io/v1/user/subscription` con el header `xi-api-key`. https://elevenlabs.io/docs/api-reference/user/subscription/get [OFICIAL-B]
  - Devuelve `character_count` (usado), `character_limit` (límite del periodo), `next_character_count_reset_unix`, `status`, `tier` y `can_extend_character_limit`.
  - `max_character_limit_extension` está obsoleto. Se usa `max_credit_limit_extension` en su lugar.
  - `GET /v1/user` incluye el mismo objeto `subscription`.

---

## 6. Alternativas gratuitas o de código abierto

| Recurso | Licencia | Notas o restricciones | Fuente |
|---|---|---|---|
| **Piper** (OHF-Voice/piper1-gpl) | Motor GPL-3.0-or-later | Cada voz tiene su propia licencia en su MODEL_CARD y hay que seguir la cadena de fine-tuning (p. ej., la base *lessac*). Distribuir el MODEL_CARD junto con la voz. | https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/LICENSING.md · https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/COMMERCIAL_USE.md [OFICIAL-B] |
| **Coqui XTTS-v2** | Coqui Public Model License 1.0 | **Solo uso no comercial**, también para las salidas. Coqui cerró en ene-2024 y no hay a quién comprar una licencia comercial. **No apto para monetizar.** | https://huggingface.co/coqui/XTTS-v2/blob/main/LICENSE.txt · https://github.com/coqui-ai/TTS/discussions/4304 [OFICIAL-B] |
| **Kokoro-82M** | Apache-2.0 (pesos y librería) | Voces en español: `ef_dora`, `em_alex`, `em_santa` (`lang_code='e'`). La calidad en idiomas distintos del inglés puede ser limitada. Depende de espeak-ng (GPLv3) para la fonemización. | https://huggingface.co/hexgrad/Kokoro-82M · https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md [OFICIAL-B] |
| **Freesound** | Por sonido: CC0, CC-BY o CC-BY-NC (Sampling+ retirado) | Revisar la licencia de cada sonido. CC-BY exige atribución. **Evitar CC-BY-NC en canales monetizados.** | https://freesound.org/help/faq/ [OFICIAL-B] |
| **Pixabay (música y SFX)** | Pixabay Content License | Uso comercial sin atribución. Prohibido redistribuirlo de forma aislada (standalone). Algunos temas están registrados en Content ID y pueden generar reclamos. Pixabay ofrece certificado de licencia. | https://pixabay.com/service/license-summary/ · https://pixabay.com/service/faq/ [OFICIAL-B] |
| **YouTube Audio Library** | Licencia de YouTube; algunos temas son CC-BY | Los temas CC exigen crédito en la descripción. **El uso fuera de YouTube (TikTok, Meta) NO VERIFICADO**: YouTube no lo avala explícitamente, así que no conviene usarla para publicar en varias plataformas. | https://support.google.com/youtube/answer/3376882 [OFICIAL-B] |

---

## 7. Agent Skills oficiales

### (a) Remotion: `remotion-dev/skills` [REPO, commit del 2026-12-07, versión 4.0.549]
- **Instalación según el README:**
  - En un proyecto con Remotion: `npx remotion skills add`.
  - Sin Remotion instalado: `npx skills add remotion-dev/skills` o `gh skill install remotion-dev/skills`.
  - Al crear un proyecto: `npx create-video@latest --skills`.
  - Documentación: https://www.remotion.dev/docs/agents/skills
- **Skills incluidas:**
  - `remotion-best-practices` (router de todas las demás)
  - `remotion-create`
  - `remotion-markup` (animación, audio, sfx, tipografía, transiciones)
  - `remotion-captions`
  - `remotion-render`
  - `remotion-studio`
  - `remotion-docs`
  - `remotion-elements`
  - `remotion-maps`
  - `remotion-saas`
  - `remotion-interactivity`
  - `remotion-license`
  - `remotion-upgrade`
  - `remotion-multimedia`
- **Licencia de las skills:** el repo **no tiene archivo LICENSE**. El `package.json` está marcado `private: true` y apunta a `remotion-dev/remotion/packages/skills`: **NO VERIFICADO**.
- **Licencia de Remotion** [OFICIAL-B] https://www.remotion.dev/docs/license · https://www.remotion.dev/docs/terms
  - Gratis para individuos, organizaciones sin fines de lucro y empresas de hasta 3 personas.
  - Con 4 o más personas se requiere Company License: 25 USD por asiento al mes, o 0.01 USD por render con un mínimo de 100 USD al mes.
- Remotion también tiene un servidor MCP propio, según el README: https://www.remotion.dev/docs/agents/mcp

### (b) Anthropic: `anthropics/skills` [REPO, commit c82f95b del 2026-12-04]
- **Instalación en Claude Code:**
  - `/plugin marketplace add anthropics/skills`
  - luego `/plugin install document-skills@anthropic-agent-skills` o `/plugin install example-skills@anthropic-agent-skills`
  - En Claude.ai ya están disponibles para planes de pago.
- **Licencia:** cada carpeta tiene `LICENSE.txt` con **Apache 2.0**, incluidas docx, pdf, pptx y xlsx (el README lo confirma). Esto abarca:
  - academy-guide
  - algorithmic-art
  - brand-guidelines
  - canvas-design
  - claude-api
  - discernment-nudge
  - docx
  - frontend-design
  - internal-comms
  - mcp-builder
  - pdf
  - pptx
  - skill-creator
  - slack-gif-creator
  - theme-factory
  - web-artifacts-builder
  - webapp-testing
  - xlsx
- **Excepción:** `doc-coauthoring` **no tiene LICENSE.txt** ni campo `license` en el frontmatter: **NO VERIFICADO**.
- El README advierte que son skills "con fines de demostración y educativos".

### (c) Skills oficiales de testing, arquitectura y análisis de datos [REPO]
- **Testing:** `webapp-testing`, en `anthropics/skills` (Playwright, Apache 2.0).
- **`anthropics/knowledge-work-plugins`** (Apache 2.0, commit del 2026-12-08)
  - Plugin **engineering**: `testing-strategy`, `architecture`, `system-design`, `code-review`, `debug`, `tech-debt`, `documentation`, `deploy-checklist`, `incident-response`, `standup`.
  - Plugin **data**: `analyze`, `explore-data`, `statistical-analysis`, `data-visualization`, `create-viz`, `build-dashboard`, `validate-data`, `sql-queries`, `write-query`, `data-context-extractor`.
  - Instalación: `claude plugin marketplace add anthropics/knowledge-work-plugins` y luego `claude plugin install data@knowledge-work-plugins`.
- **`anthropics/claude-plugins-official`** (Apache 2.0, commit del 2026-12-11)
  - Plugins de Anthropic: `code-review`, `pr-review-toolkit`, `feature-dev`, `frontend-design`, `skill-creator`, `security-guidance`, `code-simplifier`, entre otros.
  - Instalación: `/plugin install {nombre}@claude-plugins-official`.
  - En `external_plugins` hay plugins de terceros (playwright, github, etc.). Anthropic advierte que no controla su contenido.

---

## 8. Servidores MCP

| Servicio | ¿Oficial? | URL o repo | Publicado por | Notas |
|---|---|---|---|---|
| **YouTube** | **No se encontró uno oficial** | — | — | Google publica MCP oficiales de Analytics y Ads (https://github.com/google/mcp, https://github.com/googleanalytics/google-analytics-mcp, https://github.com/googleads/google-ads-mcp), pero no para la YouTube Data API. Los servidores de YouTube que existen son comunitarios. [OFICIAL-B] |
| **Meta** | **Solo para anuncios** | `mcp.facebook.com/ads`; docs: https://developers.facebook.com/documentation/ads-commerce/ads-ai-connectors/ads-mcp-server/ads-mcp-server-overview | Meta | Beta abierta y abierto a cualquier desarrollador con app propia desde el 16-jul-2026. **No publica contenido orgánico** (Reels, posts). No hay MCP oficial de publicación orgánica en FB o IG. [OFICIAL-B] |
| **TikTok** | **Sí (TikTok for Business)** | Social MCP Server: https://business-api.tiktok.com/portal/docs/tiktok-social-mcp-server/v1.3 · Ads MCP: https://business-api.tiktok.com/portal/docs/tiktok-ads-mcp-server/v1.3 | TikTok | El Social MCP (lanzado el 6-nov-2026) envuelve más de 30 endpoints de la Organic API: tendencias, comentarios y análisis. Límite: 6 QPS por herramienta y por usuario. Las herramientas de publicación **todavía no funcionan con la autorización MCP estándar**. [OFICIAL-B] |
| **ElevenLabs** | **Sí** | Hosted: `https://api.elevenlabs.io/v1/mcp` (OAuth). El repo local https://github.com/elevenlabs/elevenlabs-mcp (MIT) fue **archivado el 20-ago-2026** y está obsoleto. | ElevenLabs | [OFICIAL-B] |
| **GitHub** | **Sí** | https://github.com/github/github-mcp-server · remoto: `https://api.githubcopilot.com/mcp/` | GitHub | Admite toolsets y modo de solo lectura. Para Claude Code se usa la URL remota con un PAT como Bearer. Docs: https://docs.github.com/en/copilot/how-tos/provide-context/use-mcp-in-your-ide/set-up-the-github-mcp-server [OFICIAL-B] |
| **Remotion** | Sí (licencias y equipo) | https://www.remotion.dev/docs/agents/mcp | Remotion | Mencionado en el README de skills [REPO]. No se verificó su alcance. |

---

## Pendientes y NO VERIFICADO (resumen)

1. Tope diario de publicaciones por creador en TikTok, límite de caption en la app (4000) y límite de 5 hashtags.
2. Límites de caption y hashtags en Facebook Reels, y límite de tamaño de archivo en la Reels Publishing API.
3. Límite de hashtags en Instagram: 30 en la documentación de la API frente a 5 según el anuncio de @creators.
4. Límite de publicaciones por API en Instagram: 50 o 100 cada 24 h.
5. Coste real de `videos.insert`: 1 unidad en una cubeta de 100 subidas/día o unas 100 unidades. Comprobar en Cloud Console.
6. Safe zones oficiales para contenido orgánico en Shorts, Reels y TikTok. Solo hay plantillas de anuncios.
7. Monetización en El Salvador para Facebook, Instagram y TikTok. El YPP sí está disponible.
8. Requisitos de los bonos de Instagram.
9. Licencia de `remotion-dev/skills` y de `anthropics/skills/doc-coauthoring`.
10. Disponibilidad regional de la Content Posting API de TikTok (posible restricción a EEE y Reino Unido).
11. Licencia comercial de Eleven Music para los planes Starter y Creator.

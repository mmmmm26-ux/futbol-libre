# Registro de publicaciones y prevención de duplicados

## `productions/<id>/publish/<plataforma>/publicacion.json` (ruta propuesta)

```json
{
  "production_id": "dona-tere-ep02",
  "platform": "youtube",
  "video_sha256": "<sha256 del MP4>",
  "clave_idempotencia": "dona-tere-ep02:youtube:<sha256>",
  "metodo": "api",
  "estado": "programada",
  "programada_para": "2026-12-18T18:30:00-06:00",
  "publicada_en": null,
  "post_id": "<id devuelto por la plataforma>",
  "url": null,
  "aprobacion_ref": "state.json › approvals.publicacion (fecha y persona según state.json)",
  "intentos": [
    { "en": "2026-12-17T10:02:11-06:00", "resultado": "ok", "detalle": "videos.insert privacyStatus=private" }
  ]
}
```

Estados: `en_curso` → `programada` | `publicada` | `pendiente_manual` | `fallida`.

## Reglas

1. **Clave de idempotencia** = `production_id:plataforma:sha256`. Una clave solo puede tener una publicación en `en_curso`, `programada` o `publicada`.
2. **Antes de subir**: recorre `productions/*/publish/<plataforma>/publicacion.json` y busca el mismo `sha256`, aunque el `production_id` sea otro
   (alguien pudo crear dos producciones del mismo video).
3. **Antes de reintentar** una subida `en_curso` o `fallida`: consulta el estado real en la plataforma.
   - TikTok: endpoint de estado de la Content Posting API (estados como `SEND_TO_USER_INBOX`) [OFICIAL-B] https://developers.tiktok.com/docs/en/content-posting-api-reference-get-video-status
   - Instagram: `status_code` del contenedor; los contenedores expiran a las 24 h [OFICIAL-B].
   - YouTube y Facebook: busca el video en el canal o la Página antes de volver a subir (método de consulta exacto: NO VERIFICADO en la investigación).
4. **Manual**: `pendiente_manual` hasta que la persona entregue `post_id` o `url`. Si dice «ya lo subí» sin enlace, el estado no cambia.
5. **Casi duplicados**: un video nuevo con el mismo guion o los mismos planos que un episodio ya publicado en esa plataforma se bloquea aunque
   tenga otro `sha256`. Las políticas de originalidad de YouTube, Meta y TikTok lo penalizan (ver `social-marketing/references/politicas-de-marca.md`).
6. **Borrar y volver a subir** para «reiniciar» el alcance no está permitido: es una resubida sin aporte nuevo.

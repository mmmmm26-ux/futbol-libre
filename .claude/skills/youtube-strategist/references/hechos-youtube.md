# YouTube Shorts: hechos de plataforma usados por esta skill

Copiados de `cartoon-studio/docs/research/plataformas-y-apis.md` (2026-12-13). No añadas filas de memoria.
[OFICIAL-B] = atribuido a página oficial por resultados de búsqueda (confirmar en la URL). [CONFLICTO] = fuentes oficiales contradictorias. NO VERIFICADO = sin fuente oficial.

| Tema | Dato | Estado | Fuente |
|---|---|---|---|
| Clasificación como Short | Desde el 15-oct-2024: cuadrado o vertical y hasta 3 min | [OFICIAL-B] | https://support.google.com/youtube/answer/15424877 |
| Título | `snippet.title` máx. 100 caracteres, sin `<` ni `>` | [OFICIAL-B] | https://developers.google.com/youtube/v3/docs/videos |
| Descripción | Máx. 5000 caracteres | [OFICIAL-B] | misma URL |
| Tags | 500 caracteres en total | [OFICIAL-B] | misma URL |
| Hashtags | Con más de 60 se ignoran todos; junto al título se muestran hasta 3 | [OFICIAL-B] | https://support.google.com/youtube/answer/6390658 |
| Miniatura de Short | Personalizada desde YouTube Studio en computadora, 9:16, requiere cuenta verificada; o un frame desde la app | [OFICIAL-B] | https://support.google.com/youtube/answer/72431 |
| Miniatura de Short por API | — | NO VERIFICADO | comprobar en https://developers.google.com/youtube/v3/docs |
| Safe zone orgánica | Solo existe la plantilla de anuncios de Google Ads | NO VERIFICADO (orgánico) | https://support.google.com/google-ads/answer/13547298 |
| Subida | `videos.insert`; scopes `youtube.upload` o `youtube`/`youtube.force-ssl` | [OFICIAL-B] | https://developers.google.com/youtube/data/guides/authentication |
| Cuota | Desde jun-2026 `videos.insert` tiene cubeta propia: 1 unidad por llamada, 100 subidas/día y 100/min por proyecto por defecto. El historial del 4-dic-2025 dice ~100 unidades por subida. Reinicio a medianoche, hora del Pacífico. | [CONFLICTO] | https://developers.google.com/youtube/data/reference/rest/v3/videos/insert · https://developers.google.com/youtube/data/revision_history |
| Proyectos no verificados | Desde el 2-nov-2026 ya no quedan forzados a privado; sin `status.privacyStatus` el valor por defecto es public; algunas subidas pueden quedar privadas según la cuenta | [OFICIAL-B] | https://developers.google.com/youtube/data/revision_history |
| Programación (`publishAt`) y listas por API | No figura en la investigación | NO VERIFICADO | comprobar en https://developers.google.com/youtube/v3/docs |
| Divulgación de IA | Obligatoria para contenido realista alterado o sintético. No hace falta para contenido claramente irreal, animado o de fantasía, ni para ayuda de producción. Se marca en Studio > Atributos > «AI use». Desde mayo-2026 hay detección automática (señales internas y C2PA). En Shorts la etiqueta se superpone al video. No divulgar de forma reiterada → etiqueta manual, retiro o suspensión del YPP. Divulgar no afecta la monetización. | [OFICIAL-B] | https://support.google.com/youtube/answer/14328491 |
| Contenido inauténtico | Desde jul-2025, «repetitious content» pasó a «inauthentic content»: repetitivo o producido en masa (p. ej., historias narradas con diferencias superficiales). Usar IA no impide monetizar. «Reused content» sigue aparte. | [OFICIAL-B] | https://support.google.com/youtube/answer/1311392 · https://support.google.com/youtube/blog/356734251 |
| Shorts originales | YouTube prioriza el contenido original en el feed de Shorts y reduce el alcance de resubidas sin aporte propio | [OFICIAL-B] | https://support.google.com/youtube/thread/470890423 |
| YouTube Audio Library | Temas CC exigen crédito en la descripción; uso fuera de YouTube NO VERIFICADO | [OFICIAL-B] | https://support.google.com/youtube/answer/3376882 |

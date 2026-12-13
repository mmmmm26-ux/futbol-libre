# PROGRESS

El progreso detallado se lleva en un solo lugar para no duplicarlo: **[PROJECT_STATE.md](PROJECT_STATE.md)**. Ese archivo recoge las funciones terminadas, las pendientes, los errores, las pruebas realizadas y los próximos pasos.

## Bitácora de sesiones

| Fecha | Trabajo |
|---|---|
| 2026-12 (sesión 1) | Motor y episodio 1 de Doña Tere |
| 2026-12 (sesión 1) | Episodio 1 de La voz debajo de la tumba |
| 2026-12-13 | Fábrica (fases 1–6 parciales): CLI, validador, compilador de guiones, previsualización sin costo, presupuesto, orquestador por etapas, base de datos, canales, QC, portadas, paquetes, analítica, API del panel y 25 skills propias. Memoria persistente: CLAUDE.md y PROJECT_STATE.md |
| 2026-12-13 (sesión 4) | Piloto «3:17 — La mirilla» (terror psicológico) producido por la fábrica completa: personaje paramétrico moderno + doble, 2 sets nuevos, 5 acciones, 3 fx de voz, look cinematic. QC atrapó 2 defectos (corregidos). Costo real medido ≈1400 créditos/video. Pruebas automáticas (`npm test`, 9/9) |
| 2026-12-13 (sesión 5) | Piloto 3:17 guardado en Git LFS (MP4 + 30 WAV, 51,8 MB). Exportación de subtítulos SRT/VTT (`factory subtitles` y etapa `packages`). Caption de TikTok sin hashtags duplicados. Informe de costos por servicio (`productions/tres-diecisiete-ep01/costos.md`). 10/10 pruebas |
| 2026-12-13 (sesión 6) | Piloto 3:17 aprobado por el usuario y hoja LISTO-PARA-PUBLICAR. Fábrica autónoma: guionista automático con límites de gasto (0 por defecto), personajes por datos, continuidad y votos, cola de ideas, lotes 3/5/10 y calendario, rechazar y corregir, panel móvil completo (probado con Playwright a tamaño iPhone). 12/12 pruebas |
| 2026-12-13 (sesión 7) | Instalación en Windows (asistente INSTALAR.cmd, claves DPAPI, servicio al iniciar sesión, firewall de red privada, respaldo diario, actualizar, verificar). Guionista con Sonnet 5.5 por defecto y Opus seleccionable. Límites mensuales. Iniciar/Pausar/Detener en el panel. `factory doctor`. Arreglo de la CLI en Windows (`pathToFileURL`). 12/12 pruebas |
| 2026-12-13 (sesión 8) | Despliegue en la nube para administrar solo desde el iPhone: imagen Docker, docker-compose, instalador con cloud-init, Tailscale/Caddy para HTTPS, script `cs`, vigilancia y respaldo diario por cron, claves de API desde el panel. Probado con Docker aquí (render real dentro del contenedor); no probado aún en un servidor contratado |
| 2026-12-13 (sesión 9) | Estudio narrativo, etapa A (rama `claude/estudio-inteligente`): memoria narrativa por serie con canon/borrador/hipótesis/descartado, comprobaciones automáticas de contradicciones, detector de repetición, crítico independiente (rúbrica 100, caché), corrección automática con máx. 2 ciclos e intervención humana, etapa `review` antes del audio, aprobación editorial, «Producir video» desde un guion existente, agentes de pago desactivados con presupuesto compartido 0 y costo por agente, voto del público con recuento obligatorio o decisión editorial con motivo; panel: guiones, evaluación, memoria y agentes. Pruebas: 22/22 (9 narrativas + panel móvil). Crítico y corrector solo probados con respuestas grabadas. |

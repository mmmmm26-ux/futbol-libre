# Skills, herramientas MCP y dependencias

## 1. Skills (`/.claude/skills/`, en la raíz del repositorio)

Cada skill propia incluye responsabilidad (con «No hace: …», para que no se pisen entre sí), entradas, proceso con comandos reales, salidas, ejemplo, criterios de calidad y errores comunes. El detalle de cada una está en su carpeta `references/`.

### Propias

| Departamento | Skill | Estado | Etapas de producción |
|---|---|---|---|
| Creativo | viral-research | ✅ | research (proposal.json) |
| | historical-research | ✅ | research y rights (hechos con URL) |
| | literary-adaptation | ✅ | rights (dominio público) y tratamiento |
| | storytelling | ✅ | structure del guion |
| | story-psychology | ✅ | revisión de la tensión y la recompensa |
| | hook-engineering | ✅ | hookVariants y A/B |
| | scriptwriter | ✅ | script (ScriptDef + compile) |
| | series-creator | ❌ pendiente | alta de serie y canal |
| | episode-creator | ❌ pendiente | coordina proposal → script → storyboard → estimate |
| Audiovisual | cinematic-director | ✅ | planos, cámara, transiciones |
| | art-director | ✅ | biblia visual y look |
| | character-designer | ✅ | cast (personajes nuevos) |
| | environment-designer | ✅ | sets (escenarios nuevos) |
| | animation-director | ✅ | blocking y beats |
| | storyboard-creator | ✅ | storyboard y preview |
| | voice-director | ✅ | reparto de voces, etiquetas v3 |
| | sound-designer | ❌ pendiente | efectos, música y mezcla |
| | video-editor | ❌ pendiente | ritmo y render |
| | thumbnail-designer | ❌ pendiente | cover |
| Comercial | tiktok-strategist | ✅ | packages: TikTok |
| | facebook-strategist | ✅ | packages: Facebook |
| | instagram-strategist | ✅ | packages: Instagram |
| | youtube-strategist | ✅ | packages: YouTube |
| | social-marketing | ✅ | calendario y marca |
| | cross-platform-publisher | ✅ | packages, approval_publish, distribution |
| | community-manager | ✅ | comentarios y votos A/B |
| | audience-analytics | ✅ | metrics, analysis, learnings |
| | monetization-manager | ❌ pendiente | ingresos por plataforma |
| Técnico | quality-control | ✅ (+ `scripts/measure.py`, `static_actors.py`) | qc |
| | cost-manager | ✅ | estimate y approval_budget |
| | production-manager | ✅ | orquesta las 20 etapas |
| | copyright-review | ❌ pendiente | rights |
| | security-review | ❌ pendiente | revisión antes de cada push |
| | performance-optimizer | ❌ pendiente | velocidad de render y disco |

Las nueve skills pendientes tienen la carpeta creada, pero vacía: sus subagentes se cortaron por el límite de uso. Mientras tanto, los mismos temas se cubren así:

- **copyright-review:** la etapa `rights` y la skill literary-adaptation.
- **security-review:** las reglas de CLAUDE.md.
- **monetization-manager:** la sección de monetización de `docs/research`.

### Oficiales instaladas

| Skill | Origen | Licencia | En Git |
|---|---|---|---|
| skill-creator, frontend-design, webapp-testing | `anthropics/skills` (commit c82f95b) | Apache 2.0 (LICENSE.txt incluido) | Sí |
| remotion-best-practices y 13 más (`remotion-*`) | `npx remotion skills add` (registrado en `skills-lock.json`) | El repositorio no publica archivo de licencia | **No** (ignoradas). Para reinstalar: `npx remotion skills add` desde la raíz |

Hay otras skills oficiales útiles, todavía sin instalar: las de testing, arquitectura y análisis de datos de `anthropics/knowledge-work-plugins` (Apache 2.0). Ver `docs/research` §8.

## 2. Herramientas MCP en esta sesión de nube

| Servidor | ¿Lo usa el proyecto? | Para qué / recomendación |
|---|---|---|
| `claude-code-remote` | **Sí** | Pedir credenciales (ElevenLabs por proxy), describir el entorno, añadir el repositorio. Mantener. |
| GitHub (`gh` CLI) | **Sí** | Push a la rama. No es MCP: es la CLI con proxy. |
| `claude-artifacts` (~45 herramientas) | No | Sirve para publicar páginas en claude.ai. **Desactivable** en este proyecto: consume contexto con su lista de herramientas. |
| `Claude_Docs` (6 herramientas) | No | Documentos colaborativos. **Desactivable**: la documentación vive en Markdown dentro del repositorio. |
| Navegador y computer-use (skills `chrome-browser`, `built-in-browser`, `computer-use`) | No | El render usa el Chromium headless de Playwright, no estas herramientas. **Desactivables**. |
| Skills genéricas (`docx`, `pptx`, `xlsx`, `pdf`, `morning`, `import-memory`, `google-workspace`) | No | **Desactivables** para este proyecto. |

Cómo reducir contexto:

- La mayoría de esas herramientas son *diferidas*: solo su nombre ocupa contexto hasta que se cargan.
- Para quitarlas del todo, desactiva los conectores `claude-artifacts` y `Claude Docs` para este entorno en la configuración de conectores de claude.ai, o con `/mcp` en la CLI.
- No se desactivaron automáticamente: cambiar la configuración del usuario requiere su autorización.

MCP oficiales evaluados para el futuro (ver `docs/research` §9):

- **ElevenLabs:** servidor alojado en `api.elevenlabs.io/v1/mcp`. No hace falta: la API ya está integrada.
- **GitHub:** servidor oficial. No hace falta: se usa `gh`.
- **TikTok for Business:** no publica con autorización MCP estándar.
- **Meta:** solo cubre anuncios.
- **YouTube:** no hay servidor oficial.

Conclusión: ningún MCP añadido; se usan las APIs oficiales directamente.

## 3. Dependencias

| Tipo | Dependencia | Versión verificada | Uso |
|---|---|---|---|
| Runtime | Node.js | 22.23.5 (`node:sqlite` experimental) | Todo |
| npm | remotion, @remotion/{bundler,renderer,cli,google-fonts,media-utils} | ^4.0.549 | Animación y render |
| npm | react, react-dom | ^19.3 | Componentes |
| npm | undici | ^8.14 | HTTP con proxy hacia ElevenLabs |
| npm (dev) | tsx, typescript, @types/* | tsx ^4.23, TS ^7.0 | Ejecución y typecheck |
| Sistema | FFmpeg y ffprobe | 6.1.1 | Efectos de voz, masterizado, QC |
| Sistema | Chromium headless (Playwright) | `/opt/pw-browsers/...` (`pipeline/lib/browser.ts`) | Render de Remotion |
| Sistema | Python 3 | 3.13 | Scripts de QC de la skill (opcionales) |
| Servicio | ElevenLabs (TTS con marcas de tiempo, efectos, música) | API v1 | Audio |

El panel no añade dependencias: usa el `http` nativo de Node.

## 4. Variables de entorno

Solo se guardan nombres; nunca valores en el repositorio.

| Variable | Para qué |
|---|---|
| `ELEVENLABS_API_KEY` | Audio. En la nube la inyecta el proxy (`proxy-injected`). |
| `FACTORY_OFFLINE=1` | Bloquea toda llamada de pago. |
| `FACTORY_MAX_CREDITS` | Límite de créditos; la etapa audio lo fija con lo aprobado. |
| `FACTORY_PRODUCTION` | Etiqueta del ledger (la fija el orquestador). |
| `FACTORY_DB` | Ruta alternativa de la base de datos (pruebas). |
| `DASHBOARD_TOKEN`, `DASHBOARD_HOST`, `DASHBOARD_PORT` | Panel: token de 16 caracteres o más; por defecto `127.0.0.1:4310`. |
| `<CANAL>_<PLATAFORMA>_TOKEN` | Tokens futuros de publicación; el nombre exacto está en `config/channels/*.json`. |
| `CONCURRENCY`, `SCALE`, `EPISODE_ID`, `STILL_DIR` | Ajustes de render y de fotogramas sueltos. |

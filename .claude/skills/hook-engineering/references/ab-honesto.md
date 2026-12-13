# Pruebas A/B honestas de ganchos

## Principios

1. **Una variable a la vez.** Si cambias la frase, el primer plano, la música y la portada,
   no sabrás qué funcionó. Escribe cuál es la variable antes de producir.
2. **Hipótesis y regla de decisión previas.** Ejemplo: «h2 (pregunta directa) tendrá mayor
   retención a 3 s que h1; decido cuando ambas versiones tengan métricas importadas comparables
   y la diferencia se repita en dos pares de episodios». Sin regla previa, cualquier resultado parece una victoria.
3. **Métricas reales, importadas.** Usa `npm run -s factory -- metrics import <csv> --platform <p>`
   y `npm run -s factory -- analyze` cuando existan (compruébalo con `help`); si no, escribe «sin métricas».
   No estimes resultados ni inventes porcentajes.
4. **Nada de casi-duplicados.** No resubas el mismo episodio con otro gancho en la misma cuenta.
   Las plataformas penalizan el contenido repetitivo o no original: YouTube (contenido
   inauténtico), Meta (resubidas y ediciones mínimas), TikTok (mínimo aporte original). Resumen y
   enlaces oficiales en `cartoon-studio/docs/research/plataformas-y-apis.md`, sección 3.
5. **Herramientas oficiales primero.** Si una plataforma ofrece una prueba A/B oficial para el
   formato, úsala según su documentación (verifícalo antes: en este repositorio no consta como verificado).
6. **Alternativa sin duplicar**: compara técnicas entre episodios distintos de la misma serie
   (ep3 con `pregunta_directa`, ep4 con `imagen_inquietante`, ep5 con `pregunta_directa`...),
   con mismo horario aproximado y misma plataforma, y acepta que el tema también influye.
7. **Respeta al público.** Todas las variantes deben ser verdaderas y tener payoff; probar
   «cuánto engaño tolera la gente» no es una prueba aceptable.

## Plantilla `productions/<id>/ab-plan.md`

```markdown
# Plan A/B — <id>
Variable única: <frase inicial | primer plano | ...>
Variantes: h1 (<technique>) vs h2 (<technique>)
Hipótesis: <qué esperas y por qué>
Métrica principal: <retención a 3 s | vista completa | comentarios A/B>  (fuente: export oficial)
Plataforma(s): <...>  ·  Método: <herramienta oficial verificada | alternancia entre episodios>
Regla de decisión: <cuándo y con qué criterio se declara ganador; qué pasa si no hay diferencia>
Riesgos: <duplicado, política de originalidad, sesgo por tema>
```

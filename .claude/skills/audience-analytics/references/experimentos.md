# Diseño de experimentos (una sola variable)

## Plantilla (una entrada por experimento en `docs/analytics/<canal>/experimentos.md`)

```
## EXP-<AAAA>-<nn>: <título>
Estado: diseñado | en curso | cerrado | abandonado
Plataforma(s): <una, o varias analizadas por separado>
Hipótesis (escrita antes de ver datos): «<variable> en <valor B> mejora <métrica principal> frente a <valor A>»
Variable única: <tipo de gancho | franja horaria | duración | estilo de portada | narrador | ...>
Lo que se mantiene igual: serie, duración aproximada, CTA, hashtags, día de la semana (si la variable no es el día) ...
Métrica principal y corte: <p. ej., avg_watch_s / duración a 7 d>   (una sola; las demás son secundarias)
Muestra mínima: <n por brazo> (ver abajo) · Duración máxima: <semanas>
Regla de decisión: <p. ej., B gana si su mediana supera a la de A y los rangos intercuartílicos no se solapan; si no, «sin diferencia detectable»>
Asignación: alternar A/B por orden de publicación (ABAB...), no elegir a mano qué episodio va en cada brazo
Resultado: <tabla con n, mediana, rango por brazo> · Conclusión: <ganador | sin diferencia detectable | muestra insuficiente>
Confusores observados: <eventos, cambios de plataforma, episodio atípico>
```

## Muestra mínima (reglas prácticas de la casa, no estadística formal)

- **< 5 publicaciones por brazo:** no hay conclusión; solo «se observa».
- **5–9 por brazo:** «indicio»; se puede usar para elegir el siguiente experimento, no para cambiar la estrategia.
- **≥ 10 por brazo** y diferencia que se mantiene en dos cortes (7 d y 30 d): se puede recomendar un cambio, citando n y rangos.
- Para reemplazar el horario «hipótesis sin datos propios» de una plataforma: N ≥ 20 publicaciones en esa plataforma (o el N que fije el responsable).
- Estas cifras son umbrales prudentes elegidos por el estudio; si el volumen lo permite, usa una prueba estadística adecuada y explícala.

## Prohibido en experimentos

- Publicar dos versiones casi iguales del mismo episodio en la misma plataforma para compararlas (contenido duplicado o no original según las
  políticas de YouTube, Meta y TikTok; ver `docs/research/plataformas-y-apis.md`, sección 3).
- Borrar y volver a subir para «reiniciar» un brazo.
- Cambiar más de una variable entre brazos.
- Parar el experimento cuando «va ganando» antes de la muestra mínima.
- Comprar o pedir interacciones para un brazo.

## Variables candidatas (en orden sugerido)

1. Franja horaria (hasta salir de la hipótesis sin datos propios).
2. Tipo de gancho (`hookVariants[].technique`; con `hook-engineering`).
3. Duración (tramos), solo dentro de una serie.
4. Estilo de portada (con el estratega de cada plataforma).
5. Narrador o voz.

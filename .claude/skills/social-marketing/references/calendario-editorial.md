# Plantilla del calendario editorial

Archivo: `docs/marketing/<canal>/calendario-<AAAA-MM>.md` (ruta propuesta).

## Cabecera

```
# Calendario <mes> <año> — <canal>
Generado: <fecha>  ·  Fuente de estado: `npm run -s factory -- status` (<fecha y hora>)
Frecuencia objetivo: <n> episodios/semana  (límite: presupuesto <n>, aprobaciones humanas <n>; se usa el menor)
Base de las franjas: hipótesis sin datos propios | analytics propios (<informe de analyze>, N=<n>)
Experimento del mes: <variable única> (de audience-analytics)
```

## Tabla

| Semana ISO | Serie | Episodio (production id) | Estado real | TikTok | Facebook | Instagram | YouTube | Votación A/B (id, cierre, zona) | Franja por plataforma (hipótesis o datos) | Notas |
|---|---|---|---|---|---|---|---|---|---|---|

Valores de **Estado real**: `propuesta` (aún sin producción), el nombre de la etapa de `status` (`script`, `qc`, `approval_publish`, …), `publicado`.
Solo `approval_publish` con aprobación registrada o `publicado` cuentan como seguros; el resto puede moverse.

## Reglas

- Una serie no ocupa dos semanas seguidas con episodios casi iguales en estructura (riesgo de contenido inauténtico o no original).
- Si un episodio lleva votación, el siguiente de esa serie no se calendariza como «programado» antes del cierre más el tiempo de producción.
- Las franjas horarias del calendario son indicativas; el día y la hora exactos los fija cada estratega de plataforma en su paquete.
- Al cerrar el mes, añade una sección «Qué pasó» con enlaces al informe de `analyze`, sin interpretar más allá de lo que dicen los datos.

# Cómo verificar el dominio público de una obra literaria

Esto es una guía de trabajo, no asesoría legal. Ante dudas para un canal monetizado, la
decisión final la toma una persona con `copyright-review` o con asesoría profesional.
Cada dato de una obra concreta (fecha de muerte, fecha de publicación) necesita URL.

## 1. Datos que necesitas de la obra

| Dato | Por qué importa |
|---|---|
| Autor y **año de muerte** | Base de los plazos «vida + N años». |
| **Año y país de primera publicación** | Base de la regla de EE. UU. y de obras anónimas. |
| Si es anónima, seudónima, colectiva o póstuma | Cambia el cálculo en muchos países. |
| **Traductor** y su año de muerte (si usas una traducción) | La traducción tiene derechos propios. |
| Ilustraciones, prólogos, notas, ediciones críticas | Son obras distintas con sus propios derechos. |

## 2. Estados Unidos (regla de publicación)

- Las obras publicadas en EE. UU. (y, en general, las extranjeras con las reglas de restauración)
  tienen 95 años desde la publicación para lo publicado entre 1927 y 1977.
- Resultado práctico **en 2026**: lo publicado **antes de 1931** está en dominio público en
  EE. UU. Las obras de 1930 entraron el 1 de enero de 2026; las de 1931 entrarán el 1 de enero de 2027.
  Fuente: Duke Center for the Study of the Public Domain, https://web.law.duke.edu/cspd/publicdomainday/2026/ (accedido 2026-12-13).
- Algunas obras de 1930–1963 pueden estar libres antes por no renovar el registro o por
  publicarse sin aviso de copyright; comprobarlo exige consultar registros. Si no lo haces: «sin verificar».
- Lo inédito y las grabaciones sonoras siguen reglas distintas.

## 3. Regla «vida del autor + N años»

- Muy extendida (Unión Europea, muchos países de América Latina): **vida + 70**, contados desde
  el 1 de enero del año siguiente a la muerte. Ejemplo: autor muerto en 1937 → libre desde el 1 de enero de 2008.
- Hay países con plazos más largos o con reglas transitorias para autores muertos hace décadas
  (se suelen citar España, con 80 años para autores fallecidos antes de diciembre de 1987;
  Colombia, con 80; México, con 100 tras su reforma de 2003, con dudas sobre su aplicación a
  obras anteriores). **Trátalos como «sin verificar» hasta leer la ley vigente** en WIPO Lex:
  https://www.wipo.int/wipolex/
- La «regla del plazo más corto» (comparación de plazos) no se aplica igual en todos los
  países; EE. UU. no la aplica.

## 4. El Salvador

- La ley vigente que aparece en búsquedas es la Ley de Propiedad Intelectual (Decreto
  Legislativo N.º 66, 2024), con texto en el portal de jurisprudencia:
  https://www.jurisprudencia.gob.sv/DocumentosBoveda/D/2/2020-2029/2024/08/103D5B.PDF
  y ficha en WIPO Lex: https://www.wipo.int/wipolex/en/legislation/details/17480
  (accedidos 2026-12-13).
- **El plazo exacto de protección no se verificó** al escribir esta skill. Antes de declarar
  una obra libre en El Salvador, lee el artículo de duración en ese texto y cítalo. Si no
  puedes, escribe «El Salvador: sin verificar».

## 5. Procedimiento de decisión

1. ¿Publicada antes de 1931 (en 2026)? → libre en EE. UU. Si no, probablemente protegida en EE. UU.
2. ¿Autor muerto hace más de 70 años completos (antes de 1956 para 2026)? → libre en los países vida+70.
3. ¿Mercados del canal con plazos más largos? → verifica cada uno o márcalo «sin verificar».
4. ¿Usas traducción ajena? → aplica los pasos 1–3 al traductor o traduce tú desde el original.
5. ¿Añades algo de una adaptación posterior? → quítalo.
6. Conclusión: **apta** (todo verificado), **apta con riesgos** (algún país «sin verificar»;
   dilo en `copyrightRisks`), **no apta** (protegida en algún mercado principal).

## 6. Cómo anotarlo en `sources`

```json
{
  "title": "The Statement of Randolph Carter",
  "author": "H. P. Lovecraft",
  "year": 1920,
  "url": "<URL de la edición o del texto original usado>",
  "rights": "dominio_publico",
  "notes": "EE. UU.: publicada antes de 1931. Vida+70: autor muerto en 1937. México y El Salvador: sin verificar. Traducción propia."
}
```

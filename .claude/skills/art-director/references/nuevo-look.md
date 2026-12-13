# Cómo añadir un *look* nuevo al motor

Un *look* es el tratamiento global de imagen de una serie. Hoy existen `cartoon` y
`noir1920`. Lo que define un *look* está repartido en el código. Esta es la lista completa,
de lo imprescindible a lo opcional.

## 1. Imprescindible: filtro de color (`src/engine/Episode.tsx`)

```ts
export const LOOKS: Record<string, string> = {
  cartoon: '',
  noir1920: 'saturate(0.38) contrast(1.28) brightness(0.9) sepia(0.22)',
  acuarela_tropical: 'saturate(1.15) contrast(1.05) hue-rotate(-4deg)', // ejemplo
};
```

- Es un `filter` de CSS que se aplica a todo el mundo del plano, antes del grade de cada
  plano (`gradeFilter`).
- Con esto, `npm run -s factory -- catalog` lo lista en `looks` y
  `factory validate` acepta `style.look` en `series.json`.
- Mantén los contornos negros legibles: no bajes `brightness` de ~0,85 ni subas `blur`.

## 2. Opcional: textura de película (`FilmGrain` en `Episode.tsx`)

`FilmGrain` decide con `look === 'noir1920'` la opacidad del grano (0,2 frente a 0,09), las
rayas, el polvo, el parpadeo y la viñeta. Un *look* nuevo cae en la rama `cartoon`. Si
necesita otra textura, añade una rama propia con la misma estructura. Usa `rand(frame, seed)`
y nunca `Math.random()`: el render en paralelo tiene que ser determinista.

## 3. Opcional: subtítulos (`src/engine/Subtitles.tsx`)

`noir = style.look === 'noir1920'` cambia el peso (700/800), el espaciado, el trazo (10/14 px),
los márgenes y la rotación de la palabra activa. Lo configurable sin tocar código está en
`series.json` → `style`: `subtitleFont`, `subtitleSize` y `emphasisColor`.

## 4. Opcional: rótulos y pantalla de decisión (`src/engine/overlays.tsx`)

- `Caption` → `NoirCaption` si el *look* es noir (máquina de escribir arriba, `captionFont`).
- `Choice` → `NoirChoice` si el *look* es noir (usa `decision.question` e íconos `stairs`/`slab`).
- La variante cartoon de `Choice` dice «¿QUÉ DEBE HACER DOÑA TERE?» de forma fija y solo
  dibuja los íconos `tile` y `run`. El rótulo `title` escribe «DOÑA TERE» de forma fija. Para
  cualquier serie nueva hay que generalizar estos componentes. Pídelo al equipo técnico antes de producir.

## 5. Opcional: fuentes (`src/engine/fonts.ts`)

1. Copia el `.woff2` a `public/fonts/` (licencia OFL o Apache, anotada en la biblia).
2. Añade `[NOMBRE, 'fonts/Archivo.woff2', 'pesos?']` a `FONTS`. El nombre de familia no puede
   empezar con un dígito.
3. Exporta una constante y úsala en `series.json` (`subtitleFont` / `captionFont`).

## 6. Verificación

```bash
npm run typecheck
npm run -s factory -- catalog            # el look aparece en "looks"
npm run -s factory -- validate series/<serie>/episodes/<ep>.json
npm run -s factory -- storyboard series/<serie>/episodes/<ep>.json
```

Compara la hoja de contacto con la de otra serie: los contornos deben seguir negros y gruesos,
y los colores, planos.

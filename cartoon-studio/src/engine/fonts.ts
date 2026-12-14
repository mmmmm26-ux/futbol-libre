import { continueRender, delayRender, staticFile } from 'remotion';

export const TITLE_FONT = 'Luckiest Guy';
export const BODY_FONT = 'Baloo';
export const OSWALD = 'Oswald';
export const TYPEWRITER = 'Special Elite';
/** Letra manuscrita (Kalam, SIL Open Font License 1.1: public/fonts/Kalam-OFL.txt). */
export const HANDWRITING = 'Kalam';

/** Fuentes locales (public/fonts). Los nombres de familia nunca empiezan con dígito para que el CSS sin comillas sea válido. */
const FONTS: [string, string, string?][] = [
  [TITLE_FONT, 'fonts/LuckiestGuy.woff2'],
  [BODY_FONT, 'fonts/Baloo2.woff2', '400 800'],
  [OSWALD, 'fonts/Oswald.woff2', '200 700'],
  [TYPEWRITER, 'fonts/SpecialElite.woff2'],
  [HANDWRITING, 'fonts/Kalam.woff2'],
];

/** Envuelve el nombre de familia entre comillas para usarlo en CSS/SVG. */
export const ff = (name: string) => `'${name}', sans-serif`;

let loaded = false;
export function loadFonts() {
  if (loaded || typeof document === 'undefined') return;
  loaded = true;
  const handle = delayRender('fuentes');
  const style = document.createElement('style');
  style.textContent = FONTS.map(
    ([name, file, weight]) =>
      `@font-face { font-family: '${name}'; src: url('${staticFile(file)}') format('woff2'); ${weight ? `font-weight: ${weight};` : ''} font-display: block; }`,
  ).join('\n');
  document.head.appendChild(style);
  Promise.all(FONTS.map(([name]) => document.fonts.load(`700 40px '${name}'`)))
    .then(() => continueRender(handle))
    .catch((e) => {
      console.error(e);
      continueRender(handle);
    });
}

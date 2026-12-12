import { continueRender, delayRender, staticFile } from 'remotion';

export const TITLE_FONT = 'Luckiest Guy';
export const BODY_FONT = 'Baloo';

let loaded = false;
export function loadFonts() {
  if (loaded || typeof document === 'undefined') return;
  loaded = true;
  const handle = delayRender('fuentes');
  const style = document.createElement('style');
  style.textContent = `
@font-face { font-family: '${TITLE_FONT}'; src: url('${staticFile('fonts/LuckiestGuy.woff2')}') format('woff2'); font-display: block; }
@font-face { font-family: '${BODY_FONT}'; src: url('${staticFile('fonts/Baloo2.woff2')}') format('woff2'); font-weight: 400 800; font-display: block; }`;
  document.head.appendChild(style);
  Promise.all([document.fonts.load(`40px "${TITLE_FONT}"`), document.fonts.load(`800 40px "${BODY_FONT}"`)])
    .then((r) => {
      if (!r[0].length || !r[1].length) console.warn('Fuente no cargada', r.map((x) => x.length));
      continueRender(handle);
    })
    .catch((e) => {
      console.error(e);
      continueRender(handle);
    });
}

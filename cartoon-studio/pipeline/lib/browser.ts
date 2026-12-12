import fs from 'node:fs';

/** Usa un Chrome headless local si existe (REMOTION_BROWSER o el de Playwright); si no, Remotion descarga uno. */
export function browserExecutable(): string | null {
  const candidates = [
    process.env.REMOTION_BROWSER,
    '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell',
  ];
  for (const c of candidates) if (c && fs.existsSync(c)) return c;
  return null;
}

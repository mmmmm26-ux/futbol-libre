/**
 * CLI de la fábrica: npm run factory -- <comando> [args]
 * Cada comando es una etapa independiente; ver "help".
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadManifest, loadProject } from '../pipeline/lib/project';
import { formatReport, validateEpisode } from './lib/validate';
import { loadLocalSecrets } from '../pipeline/lib/secrets';

loadLocalSecrets();

type Cmd = (args: string[]) => Promise<number> | number;
const commands: Record<string, { help: string; run: Cmd }> = {};
export function command(name: string, help: string, run: Cmd) {
  commands[name] = { help, run };
}

command('validate', 'validate <episodio.json> [--json]  Valida referencias, tiempos, ritmo y (si hay audio) el timeline real.', (args) => {
  const ep = args.find((a) => a.endsWith('.json'));
  if (!ep) throw new Error('Indica el archivo del episodio.');
  const p = loadProject(ep);
  const r = validateEpisode(p.series, p.episode, loadManifest(p));
  console.log(args.includes('--json') ? JSON.stringify(r, null, 2) : formatReport(r));
  return r.ok ? 0 : 1;
});

export async function main(argv: string[]) {
  await import('./commands');
  const [name, ...rest] = argv;
  if (!name || name === 'help' || !commands[name]) {
    console.log('Comandos de la fábrica:\n' + Object.values(commands).map((c) => '  ' + c.help).join('\n'));
    return name && name !== 'help' ? 1 : 0;
  }
  return commands[name].run(rest);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((e) => {
      console.error('✖', (e as Error).message);
      process.exit(1);
    });
}

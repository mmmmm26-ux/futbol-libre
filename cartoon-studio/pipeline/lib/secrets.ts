/**
 * Claves guardadas desde el panel (servidor en la nube, sin acceso a una terminal).
 *
 * - Archivo: data/secrets/claves.env (ignorado por Git, permisos 600 en Linux).
 * - Solo se aceptan los nombres de SECRET_NAMES; el valor nunca se devuelve ni se registra.
 * - Al cargarse, lo guardado desde el panel tiene prioridad sobre la variable de entorno
 *   (es la acción más reciente de la persona). Borrar la clave en el panel la quita del archivo.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './project';

export const SECRET_NAMES = ['ANTHROPIC_API_KEY', 'ELEVENLABS_API_KEY'] as const;
export type SecretName = (typeof SECRET_NAMES)[number];

export const secretsFile = () => path.join(ROOT, 'data', 'secrets', 'claves.env');

function readFile(): Partial<Record<SecretName, string>> {
  const out: Partial<Record<SecretName, string>> = {};
  if (!fs.existsSync(secretsFile())) return out;
  for (const line of fs.readFileSync(secretsFile(), 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z_]+)=(.*)$/.exec(line.trim());
    if (m && (SECRET_NAMES as readonly string[]).includes(m[1]) && m[2]) out[m[1] as SecretName] = m[2];
  }
  return out;
}

/** Copia a process.env las claves guardadas desde el panel. Devuelve los nombres cargados. */
export function loadLocalSecrets(): SecretName[] {
  const saved = readFile();
  for (const [k, v] of Object.entries(saved)) process.env[k] = v;
  return Object.keys(saved) as SecretName[];
}

/** Formato mínimo: sin espacios ni saltos de línea, longitud razonable. No valida contra la API. */
export function checkSecretValue(value: string): string | null {
  if (value.length < 20 || value.length > 300) return 'La clave debe tener entre 20 y 300 caracteres.';
  if (!/^[\x21-\x7e]+$/.test(value)) return 'La clave no puede tener espacios, saltos de línea ni caracteres especiales.';
  return null;
}

/** Guarda (o borra, con value vacío) una clave y la aplica al proceso actual. */
export function setLocalSecret(name: SecretName, value: string): void {
  if (!(SECRET_NAMES as readonly string[]).includes(name)) throw new Error(`Clave no admitida: ${name}`);
  const saved = readFile();
  if (value) {
    const err = checkSecretValue(value);
    if (err) throw new Error(err);
    saved[name] = value;
    process.env[name] = value;
  } else {
    delete saved[name];
    delete process.env[name];
  }
  fs.mkdirSync(path.dirname(secretsFile()), { recursive: true });
  const body = Object.entries(saved).map(([k, v]) => `${k}=${v}`).join('\n') + '\n';
  const tmp = secretsFile() + '.tmp';
  fs.writeFileSync(tmp, body, { mode: 0o600 });
  fs.renameSync(tmp, secretsFile());
  try { fs.chmodSync(secretsFile(), 0o600); } catch { /* Windows: los permisos los da la carpeta del usuario */ }
}

/** Origen de cada clave, sin revelar su valor. */
export function secretSources(): Record<SecretName, 'panel' | 'entorno' | 'sin clave'> {
  const saved = readFile();
  const out = {} as Record<SecretName, 'panel' | 'entorno' | 'sin clave'>;
  for (const n of SECRET_NAMES) out[n] = saved[n] ? 'panel' : process.env[n] ? 'entorno' : 'sin clave';
  return out;
}

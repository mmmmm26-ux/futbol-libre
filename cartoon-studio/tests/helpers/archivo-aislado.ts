/**
 * Las pruebas usan las series del repositorio aunque estén archivadas en el servidor:
 * cada proceso de pruebas lee un registro de archivo propio (vacío salvo que la prueba escriba en él).
 * Importar este módulo PRIMERO en cada archivo de pruebas.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FACTORY_ARCHIVE_FILE = path.join(os.tmpdir(), `cs-archivo-pruebas-${process.pid}.json`);

// El registro de este proceso (y el del panel que lanza) se borra al terminar.
process.on('exit', () => {
  try {
    fs.rmSync(process.env.FACTORY_ARCHIVE_FILE!, { force: true });
  } catch {
    /* nada que limpiar */
  }
});

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse, stringify } from 'yaml';
import { adicionarIndiceEndpoints, estilosIndiceEndpoints } from './indice-endpoints.mjs';

const [contract = 'openapi.yaml', directory = 'site'] = process.argv.slice(2);
const bytes = readFileSync(contract);
const downloadUrl = process.env.PIX_DOCS_DOWNLOAD_URL ?? './openapi.yaml';
const { openapi = {} } = parse(readFileSync('redocly.yaml', 'utf8'));

mkdirSync(directory, { recursive: true });
mkdirSync('reports', { recursive: true });
const scratch = mkdtempSync(join('reports', 'redoc-'));
try {
  const redocConfig = join(scratch, 'redocly.yaml');
  writeFileSync(redocConfig, stringify({
    openapi: { ...openapi, downloadUrls: [{ title: 'Baixar contrato oficial', url: downloadUrl }] },
  }));
  const original = parse(bytes.toString('utf8'));
  const vista = adicionarIndiceEndpoints(original);
  let entrada = contract;
  if (vista !== original) {
    entrada = join(scratch, 'vista.json');
    writeFileSync(entrada, JSON.stringify(vista));
  }
  const html = join(directory, 'index.html');
  execFileSync(process.execPath, [
    'node_modules/@redocly/cli/bin/cli.js',
    'build-docs', entrada,
    '--config', redocConfig,
    '--output', html,
    '--title', 'API Pix',
  ], {
    stdio: 'inherit',
    env: { ...process.env, REDOCLY_TELEMETRY: 'off' },
  });
  if (vista !== original) {
    const pagina = readFileSync(html, 'utf8');
    writeFileSync(html, pagina.replace('</head>', `<style>${estilosIndiceEndpoints}</style>\n</head>`));
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
const publicado = join(directory, 'openapi.yaml');
if (resolve(publicado) !== resolve(contract)) writeFileSync(publicado, bytes);
writeFileSync(join(directory, '.nojekyll'), '');
console.log(`Documentação Redoc e contrato gerados em ${directory}/.`);

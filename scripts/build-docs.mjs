import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse, stringify } from 'yaml';
import { diretorioNavegacao, organizarContrato, selecionarPerfil } from './navegacao-redoc.mjs';

const [contract = 'openapi.yaml', directory = 'site'] = process.argv.slice(2);
const config = parse(readFileSync(join(diretorioNavegacao, 'navegacao.yaml'), 'utf8'));
const perfil = selecionarPerfil(config, process.env.PIX_DOCS_PERFIL);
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
  let entrada = contract;
  if (perfil !== 'endpoints') {
    const vista = organizarContrato(parse(bytes.toString('utf8')), config, perfil);
    entrada = join(scratch, 'vista.json');
    writeFileSync(entrada, JSON.stringify(vista));
  }
  execFileSync(process.execPath, [
    'node_modules/@redocly/cli/bin/cli.js',
    'build-docs', entrada,
    '--config', redocConfig,
    '--output', join(directory, 'index.html'),
    '--title', 'API Pix',
  ], {
    stdio: 'inherit',
    env: { ...process.env, REDOCLY_TELEMETRY: 'off' },
  });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
const publicado = join(directory, 'openapi.yaml');
if (resolve(publicado) !== resolve(contract)) writeFileSync(publicado, bytes);
writeFileSync(join(directory, '.nojekyll'), '');
console.log(`Documentação Redoc (${perfil}) e contrato gerados em ${directory}/.`);

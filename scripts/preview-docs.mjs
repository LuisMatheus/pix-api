import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { watch } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { promisify } from 'node:util';

const runNode = promisify(execFile);
const spec = await realpath('spec');
await mkdir('site', { recursive: true });
let preview;
let timer;
let building = false;
let queued = false;

function withReload(html, version) {
  const script = `<script>
    const previewVersion = ${JSON.stringify(version)};
    async function checkPreview() {
      try {
        const response = await fetch('/__preview/version', { cache: 'no-store' });
        if (response.ok && (await response.text()) !== previewVersion) {
          location.reload();
          return;
        }
      } catch {}
      setTimeout(checkPreview, 1000);
    }
    setTimeout(checkPreview, 1000);
  </script>`;
  return html.replace('</body>', () => script + '</body>');
}

function scheduleBuild() {
  clearTimeout(timer);
  timer = setTimeout(rebuild, 200);
}

async function rebuild() {
  if (building) {
    queued = true;
    return;
  }
  building = true;
  try {
    const directory = await mkdtemp(join('site', '.preview-'));
    try {
      const contract = join(directory, 'bundle.yaml');
      await runNode(process.execPath, [
        'node_modules/@redocly/cli/bin/cli.js', 'bundle', 'spec/openapi.yaml', '--output', contract,
      ], { env: { ...process.env, REDOCLY_TELEMETRY: 'off' } });
      await runNode(process.execPath, ['scripts/build-docs.mjs', contract, directory]);
      const [html, yaml] = await Promise.all([
        readFile(join(directory, 'index.html'), 'utf8'), readFile(join(directory, 'openapi.yaml')),
      ]);
      const version = randomUUID();
      preview = { html: withReload(html, version), yaml, version };
      console.log('Redoc atualizado a partir de spec/.');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  } catch (error) {
    console.error('Falha ao atualizar a prévia. Confira spec/ e salve a correção.');
    console.error(error.stderr?.trim() || error.message);
  } finally {
    building = false;
    if (queued) {
      queued = false;
      scheduleBuild();
    }
  }
}

const initialPage = withReload('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Prévia da API Pix</title><body>Aguardando a primeira compilação. Confira o terminal para ver eventuais erros.</body></html>', '');
const watcher = watch(spec, { recursive: true }, scheduleBuild);
watcher.on('error', error => console.error('Não foi possível monitorar spec/:', error.message));

createServer((request, response) => {
  const path = request.url.split('?')[0];
  response.setHeader('Cache-Control', 'no-store');
  if (path === '/__preview/version') {
    response.writeHead(200, { 'Content-Type': 'text/plain' }).end(preview?.version ?? '');
  } else if (path === '/' || path === '/index.html') {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(preview?.html ?? initialPage);
  } else if (path === '/openapi.yaml' && preview) {
    response.writeHead(200, { 'Content-Type': 'application/yaml; charset=utf-8' }).end(preview.yaml);
  } else if (path === '/openapi.yaml') {
    response.writeHead(503).end('Aguardando a primeira compilação.');
  } else {
    response.writeHead(404).end('Arquivo não encontrado.');
  }
}).listen(8000, process.env.PIX_DOCS_HOST || '127.0.0.1', () => {
  console.log('Prévia do Redoc em http://localhost:8000. Encerre com Ctrl+C.');
});

await rebuild();

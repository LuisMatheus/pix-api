import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, realpathSync, watch, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundle, specRoot } from './bundle.mjs';

const versao = '1.39.0';
const binarios = {
  x64: ['amd64', '71a85930728f367a2086077b7ae1411319421549d18473a3e8258b6451520433'],
  arm64: ['arm64', '481db7d891d916f13df277b2ef8bbb95477702827710e49fe22cef69c359c780'],
};

async function baixarOasdiff() {
  const binario = binarios[process.arch];
  if (!binario) throw new Error(`Arquitetura sem binário oasdiff configurado: ${process.arch}`);
  const [arquitetura, checksum] = binario;
  const url = `https://github.com/oasdiff/oasdiff/releases/download/v${versao}/oasdiff_${versao}_linux_${arquitetura}.tar.gz`;
  const resposta = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!resposta.ok) throw new Error(`Falha ao baixar oasdiff (HTTP ${resposta.status}).`);
  const pacote = Buffer.from(await resposta.arrayBuffer());
  if (createHash('sha256').update(pacote).digest('hex') !== checksum) {
    throw new Error('O arquivo baixado do oasdiff falhou na verificação SHA-256.');
  }
  execFileSync('tar', ['-xzf', '-', 'oasdiff'], { input: pacote });
}

const [arquivoBase, modo] = process.argv.slice(2);
const monitorar = modo === '--watch';
const base = readFileSync(arquivoBase, 'utf8');
let ultimoRelatorio;

function imprimirChangelog() {
  const contrato = bundle();
  let relatorio = 'Nenhuma alteração detectada no contrato.';
  if (contrato !== base) {
    const arquivoAtual = 'contrato-atual.yaml';
    writeFileSync(arquivoAtual, contrato);
    relatorio = execFileSync('./oasdiff', [
      'changelog', arquivoBase, arquivoAtual,
      '--include-path-params', '--format', 'markdown', '--lang', 'pt-br',
    ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim()
      .replace(/^# API Changelog .*$/m, '# Alterações no contrato')
      .replace(/^## API Changes$/m, '## Alterações na API')
      .replace(/^No changes detected$/m, 'Nenhuma alteração detectada no contrato.')
      .replace(/^No changes to report, but the specs are different$/m, 'Os contratos diferem, mas o oasdiff não encontrou alterações para relatar.');
  }
  if (relatorio !== ultimoRelatorio) {
    console.log(relatorio);
    ultimoRelatorio = relatorio;
  }
}

await baixarOasdiff();
if (monitorar) {
  const raiz = realpathSync(specRoot);
  const monitores = new Map();
  let timer;

  // Observar os diretórios mantém a detecção quando o editor substitui um arquivo.
  function monitorarDiretorios() {
    const diretorios = new Set([raiz]);
    for (const item of readdirSync(raiz, { recursive: true, withFileTypes: true })) {
      if (item.isDirectory()) diretorios.add(join(item.parentPath, item.name));
    }
    for (const [diretorio, watcher] of monitores) {
      if (!diretorios.has(diretorio)) {
        watcher.close();
        monitores.delete(diretorio);
      }
    }
    for (const diretorio of diretorios) {
      if (monitores.has(diretorio)) continue;
      const watcher = watch(diretorio, () => {
        clearTimeout(timer);
        timer = setTimeout(atualizar, 200);
      });
      watcher.on('error', error => {
        watcher.close();
        monitores.delete(diretorio);
        console.error('Falha ao monitorar', diretorio, error.message);
      });
      monitores.set(diretorio, watcher);
    }
  }

  function atualizar() {
    try {
      monitorarDiretorios();
      imprimirChangelog();
    } catch (error) {
      console.error('Falha ao gerar o changelog:', error.message);
    }
  }
  console.error('Monitorando spec/ em relação ao HEAD inicial. Encerre com Ctrl+C.');
  atualizar();
} else {
  imprimirChangelog();
}

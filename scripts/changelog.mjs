import { readdirSync, readFileSync, realpathSync, watch, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundle, specRoot } from './bundle.mjs';
import { abrirOasdiff } from './oasdiff.mjs';

const [arquivoBase, modo] = process.argv.slice(2);
const monitorar = modo === '--watch';
const base = readFileSync(arquivoBase, 'utf8');
const oasdiff = await abrirOasdiff();
process.once('exit', oasdiff.fechar);
let ultimoRelatorio;

function imprimirChangelog() {
  const contrato = bundle();
  let relatorio = 'Nenhuma alteração detectada no contrato.';
  if (contrato !== base) {
    const arquivoAtual = join(oasdiff.diretorio, 'contrato-atual.yaml');
    writeFileSync(arquivoAtual, contrato);
    relatorio = oasdiff.comparar(arquivoBase, arquivoAtual);
  }
  if (relatorio !== ultimoRelatorio) {
    console.log(relatorio);
    ultimoRelatorio = relatorio;
  }
}

if (monitorar) {
  process.once('SIGINT', () => process.exit(130));
  process.once('SIGTERM', () => process.exit(143));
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

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const versao = '1.39.0';
const binarios = {
  x64: ['amd64', '71a85930728f367a2086077b7ae1411319421549d18473a3e8258b6451520433'],
  arm64: ['arm64', '481db7d891d916f13df277b2ef8bbb95477702827710e49fe22cef69c359c780'],
};

async function baixarPacote(url) {
  let falha;
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    if (tentativa) await esperar(tentativa * 1000);
    try {
      const resposta = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (resposta.ok) return Buffer.from(await resposta.arrayBuffer());
      await resposta.body?.cancel();
      falha = new Error(`HTTP ${resposta.status}`);
      if (resposta.status !== 408 && resposta.status !== 429 && resposta.status < 500) break;
    } catch (erro) {
      falha = erro;
    }
  }
  throw new Error(`Falha ao baixar oasdiff de ${url}.`, { cause: falha });
}

export async function abrirOasdiff() {
  const binario = binarios[process.arch];
  if (process.platform !== 'linux' || !binario) {
    throw new Error(`Ambiente sem binário oasdiff configurado: ${process.platform}/${process.arch}. Execute pelo Docker.`);
  }
  const [arquitetura, checksum] = binario;
  const url = `https://github.com/oasdiff/oasdiff/releases/download/v${versao}/oasdiff_${versao}_linux_${arquitetura}.tar.gz`;
  mkdirSync('reports', { recursive: true });
  const diretorio = mkdtempSync(resolve('reports', 'oasdiff-'));
  const fechar = () => rmSync(diretorio, { recursive: true, force: true });
  try {
    const pacote = await baixarPacote(url);
    if (createHash('sha256').update(pacote).digest('hex') !== checksum) {
      throw new Error('O arquivo baixado do oasdiff falhou na verificação SHA-256.');
    }
    execFileSync('tar', ['-xzf', '-', '-C', diretorio, 'oasdiff'], { input: pacote });
  } catch (erro) {
    fechar();
    throw erro;
  }

  function comparar(base, atual) {
    const relatorio = execFileSync(join(diretorio, 'oasdiff'), [
      'changelog', base, atual, '--include-path-params', '--format', 'markdown', '--lang', 'pt-br',
    ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim();
    return relatorio
      .replace(/^# API Changelog .*$/m, '# Alterações no contrato')
      .replace(/^## API Changes$/gm, '## Alterações na API')
      .replace(/^No changes detected$/m, 'Nenhuma alteração detectada no contrato.')
      .replace(/^No (?:breaking )?changes to report, but the specs are different$/m,
        'Os contratos diferem, mas o oasdiff não encontrou alterações para relatar.')
      || 'Nenhuma alteração detectada no contrato.';
  }

  return { diretorio, comparar, fechar };
}

export async function gerarChangelog(base, atual) {
  const oasdiff = await abrirOasdiff();
  try {
    return oasdiff.comparar(base, atual);
  } finally {
    oasdiff.fechar();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [base, atual] = process.argv.slice(2);
  if (!base || !atual) throw new Error('Uso: node scripts/oasdiff.mjs <contrato-base.yaml> <contrato-atual.yaml>');
  console.log(await gerarChangelog(base, atual));
}

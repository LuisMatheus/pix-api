import { isAbsolute, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

function local(file, line, column) {
  if (!file) return '';
  const caminho = file.startsWith('file:') ? fileURLToPath(file) : file;
  const curto = isAbsolute(caminho) ? relative(process.cwd(), caminho) : caminho;
  return line ? `${curto}:${line}${column ? ':' + column : ''}` : curto;
}

function localDaFalha(stack) {
  for (const linha of stack?.split('\n') ?? []) {
    const frame = /^\s+at .*?(file:\/\/\/[^)]+):(\d+):(\d+)\)?$/.exec(linha);
    if (!frame) continue;
    const origem = local(frame[1], frame[2], frame[3]);
    if (!origem.startsWith('../') && !origem.startsWith('node_modules/')) return origem;
  }
  return '';
}

const chave = ({ file, line, column, nesting }) => [file, line, column, nesting].join(':');

export default async function* relatorio(eventos) {
  const falhas = [];
  const pendencias = [];
  const recentes = new Map();
  const errosDeCarregamento = new Map();
  let resumo;
  let gruposComFalha = 0;

  for await (const { type, data } of eventos) {
    if (type === 'test:summary' && !data.file) resumo = data;
    if (type === 'test:stderr') {
      const arquivo = local(data.file);
      if (!errosDeCarregamento.has(arquivo)) errosDeCarregamento.set(arquivo, []);
      errosDeCarregamento.get(arquivo).push(data.message);
    }
    if (type === 'test:diagnostic' && data.file) {
      recentes.get(chave(data))?.mensagens.add(data.message);
    }
    if (type !== 'test:pass' && type !== 'test:fail') continue;

    const id = chave(data);
    recentes.delete(id);
    if (data.skip) continue;
    const erro = data.details?.error;
    if (erro?.failureType === 'subtestsFailed' && !data.todo) {
      if (data.details.type === 'test') gruposComFalha++;
      continue;
    }
    if (!data.todo && type !== 'test:fail') continue;

    const causa = erro?.cause?.message ? erro.cause : erro;
    const item = { data, causa, mensagens: new Set() };
    (data.todo ? pendencias : falhas).push(item);
    recentes.set(id, item);
  }

  if (resumo) {
    const { counts, duration_ms } = resumo;
    const duracao = (duration_ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    const grupos = gruposComFalha ? ` (${gruposComFalha} em grupos com subtestes reprovados)` : '';
    yield `\nResumo dos testes — ${counts.tests} em ${duracao} s\n`;
    yield [
      `Aprovados ${counts.passed}`, `Falhas ${counts.failed}${grupos}`, `TODO ${counts.todo}`,
      `Ignorados ${counts.skipped}`, `Cancelados ${counts.cancelled}\n`,
    ].join(' | ');
  }

  const tituloFalhas = resumo?.counts.cancelled ? 'Falhas e cancelamentos' : 'Falhas';
  for (const [titulo, itens] of [[tituloFalhas, falhas], ['Pendências (TODO)', pendencias]]) {
    if (!itens.length) continue;
    yield `\n${titulo} — ${itens.length}\n`;
    for (const { data, causa, mensagens } of itens) {
      const nomeDoArquivo = local(data.file);
      const arquivo = local(data.file, data.line, data.column);
      const origem = localDaFalha(causa?.stack);
      const mesmoArquivo = origem.startsWith(nomeDoArquivo + ':');
      const endereco = mesmoArquivo ? origem : arquivo;
      const { exitCode, signal } = data.details?.error ?? {};
      const falhaDeProcesso = exitCode != null || signal;
      const nome = falhaDeProcesso ? 'Erro ao executar o arquivo' : data.name;
      yield `- ${nome}${endereco ? ` [${endereco}]` : ''}\n`;
      if (origem && !mesmoArquivo) yield `  Origem da falha em ${origem}\n`;
      if (falhaDeProcesso) {
        const erro = (errosDeCarregamento.get(nomeDoArquivo) ?? []).join('').split('\n')
          .filter(linha => !/^\s+at |^Node\.js v\d/.test(linha))
          .map(linha => linha.replace(/^(file:\/\/\/.+):(\d+)$/, (_, file, line) => local(file, line)))
          .join('\n').trim();
        mensagens.add(erro || (signal ? `Processo interrompido por ${signal}.` : `Processo encerrou com código ${exitCode}.`));
      } else if (causa?.message) {
        mensagens.add(causa.message);
      }
      if (!mensagens.size && typeof data.todo === 'string') mensagens.add(data.todo);
      for (const mensagem of mensagens) {
        yield mensagem.trim().split('\n').map(linha => `  ${linha}\n`).join('');
      }
    }
  }
}

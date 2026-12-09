const coresDosMetodos = {
  get: '#1d5fad',
  put: '#965000',
  post: '#087551',
  delete: '#b42318',
  options: '#5141a4',
  head: '#7a3f91',
  patch: '#08767e',
  trace: '#475569',
};
const estiloEtiqueta = [
  'display: inline-block',
  'min-inline-size: 4.7em',
  'padding: 0.16em 0.42em',
  'margin-inline-end: 0.5em',
  'border-radius: 0.35em',
  'color: #fff',
  'font-size: 0.76em',
  'font-weight: 700',
  'letter-spacing: 0.035em',
  'line-height: 1.45',
  'text-align: center',
  'vertical-align: middle',
].join('; ');
const cabecalhoTabela = '| <span data-indice-endpoints>Endpoint</span> | Operação |';
const seletorTabela = 'table.md:has(th [data-indice-endpoints])';

export const estilosIndiceEndpoints = `
.md-table-wrapper:has(> table.md th [data-indice-endpoints]) {
  overflow-x: auto;
}
${seletorTabela} {
  table-layout: fixed;
  inline-size: 100%;
  min-inline-size: 30rem;
}
${seletorTabela} th:first-child {
  inline-size: 20rem;
}
`;

export function adicionarIndiceEndpoints(contrato) {
  const tags = [...(contrato.tags ?? [])];
  const posicao = tags.findIndex(tag => tag.name === 'WebhookCobV');
  if (posicao === -1) return contrato;

  const grupos = new Map();
  for (const [caminho, item] of Object.entries(contrato.paths ?? {})) {
    const ponteiro = caminho.replaceAll('~', '~0').replaceAll('/', '~1');
    for (const [metodo, cor] of Object.entries(coresDosMetodos)) {
      const operacao = item[metodo];
      if (!operacao) continue;

      const etiqueta = `<span data-metodo="${metodo}" style="${estiloEtiqueta}; background-color: ${cor}">${metodo.toUpperCase()}</span>`;
      const rotulo = `<span style="display: inline-flex; align-items: center; white-space: nowrap">${etiqueta} \`${caminho}\`</span>`;
      const tag = operacao.tags?.[0];
      const endpoint = tag ? `[${rotulo}](#/${tag.toLowerCase()}/paths/${ponteiro}/${metodo})` : rotulo;
      const resumo = operacao.summary?.replaceAll('|', '\\|').replace(/\s+/g, ' ') ?? '';
      const grupo = tag ?? 'Outras operações';
      if (!grupos.has(grupo)) grupos.set(grupo, []);
      grupos.get(grupo).push(`| ${endpoint} | ${resumo} |`);
    }
  }
  const gruposOrdenados = [...grupos].sort(([a], [b]) => a.localeCompare(b, 'pt-BR'));
  // O Redoc transforma títulos Markdown em entradas separadas na navegação.
  const description = gruposOrdenados.map(([nome, linhas]) => {
    const titulo = nome.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return [`<h3>${titulo}</h3>`, '', cabecalhoTabela, '| --- | --- |', ...linhas].join('\n');
  }).join('\n\n');
  tags.splice(posicao + 1, 0, { name: 'Endpoints', description });
  return { ...contrato, tags };
}

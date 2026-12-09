const metodos = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

export function adicionarIndiceEndpoints(contrato) {
  const tags = [...(contrato.tags ?? [])];
  const posicao = tags.findIndex(tag => tag.name === 'WebhookCobV');
  if (posicao === -1) return contrato;

  const linhas = ['| Endpoint | Operação |', '| --- | --- |'];
  for (const [caminho, item] of Object.entries(contrato.paths ?? {})) {
    const ponteiro = caminho.replaceAll('~', '~0').replaceAll('/', '~1');
    for (const metodo of metodos) {
      const operacao = item[metodo];
      if (!operacao) continue;

      const rotulo = `\`${metodo.toUpperCase()} ${caminho}\``;
      const tag = operacao.tags?.[0];
      const endpoint = tag ? `[${rotulo}](#/${tag.toLowerCase()}/paths/${ponteiro}/${metodo})` : rotulo;
      const resumo = operacao.summary?.replaceAll('|', '\\|').replace(/\s+/g, ' ') ?? '';
      linhas.push(`| ${endpoint} | ${resumo} |`);
    }
  }
  tags.splice(posicao + 1, 0, { name: 'Endpoints', description: linhas.join('\n') });
  return { ...contrato, tags };
}

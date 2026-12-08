import { fileURLToPath } from 'node:url';

export const diretorioNavegacao = fileURLToPath(new URL('../spec/redoc/', import.meta.url));
const metodos = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];
const texto = value => typeof value === 'string' && value.trim().length > 0;
const mapa = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function selecionarPerfil(config, solicitado) {
  if (!mapa(config?.perfis) || Object.hasOwn(config.perfis, 'endpoints') || !texto(config.perfilPadrao)) {
    throw new Error('Declare perfilPadrao e perfis em navegacao.yaml. endpoints é um perfil reservado.');
  }
  const perfil = solicitado ?? config.perfilPadrao;
  if (perfil !== 'endpoints' && !Object.hasOwn(config.perfis, perfil)) {
    throw new Error(`Perfil Redoc desconhecido: "${perfil}". Disponíveis: ${['endpoints', ...Object.keys(config.perfis)].join(', ')}.`);
  }
  return perfil;
}

function dividirTags(tags, operacoes, divisoes, falhar) {
  const reservadas = new Set(tags.keys());
  if (!mapa(divisoes)) falhar('dividirTags deve ser um mapa de tags.');
  for (const [origem, regras] of Object.entries(divisoes)) {
    const tagOriginal = tags.get(origem);
    if (!tagOriginal || !reservadas.has(origem) || tagOriginal['x-traitTag']) {
      falhar(`tag de origem inexistente ou invisível: ${origem}.`);
    }
    if (!Array.isArray(regras) || !regras.length) falhar(`informe as operações de ${origem}.`);
    const divididas = new Set();
    for (const regra of regras) {
      const { operacao, tag, titulo } = regra ?? {};
      if (![operacao, tag, titulo].every(texto)) falhar(`cada divisão de ${origem} exige operacao, tag e titulo.`);
      if (divididas.has(operacao)) falhar(`divisão duplicada de ${origem} em ${operacao}.`);
      if (reservadas.has(tag) || tags.has(tag)) falhar(`nome de tag já utilizado: ${tag}.`);
      const alvo = operacoes.get(operacao);
      if (!Array.isArray(alvo?.tags) || !alvo.tags.includes(origem)) {
        falhar(`${operacao} precisa existir e usar a tag ${origem}.`);
      }
      alvo.tags = alvo.tags.map(nome => nome === origem ? tag : nome);
      tags.set(tag, { ...tagOriginal, name: tag, 'x-displayName': titulo });
      divididas.add(operacao);
    }
    for (const [id, operacao] of operacoes) {
      if (operacao.tags?.includes(origem)) falhar(`falta dividir ${origem} em ${id}.`);
    }
    tags.delete(origem);
  }
}

export function organizarContrato(contrato, config, perfil) {
  if (perfil === 'endpoints') return contrato;
  const plano = config.perfis[perfil];
  const falhar = mensagem => { throw new Error(`Perfil Redoc "${perfil}": ${mensagem}`); };
  if (!Array.isArray(plano?.grupos) || !plano.grupos.length) falhar('informe uma lista de grupos.');

  const vista = structuredClone(contrato);
  const tags = new Map();
  for (const tag of vista.tags ?? []) {
    if (!texto(tag?.name) || tags.has(tag.name)) falhar(`tag inválida ou duplicada: ${tag?.name}.`);
    tags.set(tag.name, tag);
  }
  const operacoes = new Map();
  for (const [caminho, item] of Object.entries(vista.paths ?? {})) {
    for (const metodo of metodos) {
      if (item[metodo]) operacoes.set(`${metodo.toUpperCase()} ${caminho}`, item[metodo]);
    }
  }

  dividirTags(tags, operacoes, plano.dividirTags ?? {}, falhar);
  const agrupadas = new Set();
  const nomesDosGrupos = new Set();
  vista['x-tagGroups'] = plano.grupos.map(grupo => {
    const { nome, tags: nomes } = grupo ?? {};
    if (!texto(nome) || nomesDosGrupos.has(nome)) falhar(`nome de grupo inválido ou duplicado: ${nome}.`);
    if (!Array.isArray(nomes) || !nomes.length) falhar(`informe as tags de "${nome}".`);
    nomesDosGrupos.add(nome);
    for (const tag of nomes) {
      if (!tags.has(tag)) falhar(`tag desconhecida "${tag}" no grupo "${nome}".`);
      if (agrupadas.has(tag)) falhar(`tag "${tag}" agrupada mais de uma vez.`);
      agrupadas.add(tag);
    }
    return { name: nome, tags: [...nomes] };
  });
  for (const tag of tags.keys()) {
    if (!agrupadas.has(tag)) falhar(`tag sem grupo: ${tag}.`);
  }
  for (const [id, operacao] of operacoes) {
    const nomes = operacao.tags;
    if (!Array.isArray(nomes) || nomes.length !== 1 || !agrupadas.has(nomes[0]) || tags.get(nomes[0])['x-traitTag']) {
      falhar(`${id} precisa ter exatamente uma tag visível nos grupos.`);
    }
  }
  vista.tags = [...tags.values()];
  return vista;
}

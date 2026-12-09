import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from 'yaml';
import { bundle } from '../scripts/bundle.mjs';
import { adicionarIndiceEndpoints } from '../scripts/indice-endpoints.mjs';

const contrato = parse(bundle());

test('as rotas de gestão usam a mesma base HTTP das respectivas coleções', () => {
  for (const [colecao, parametro] of [['/cobv', '{txid}'], ['/rec', '{idRec}']]) {
    const caminho = `${colecao}/${parametro}`;
    const rota = contrato.paths[caminho];
    const servidoresDaColecao = contrato.paths[colecao].servers ?? contrato.servers;
    for (const metodo of ['get', 'put', 'patch']) {
      if (!rota[metodo]) continue;
      assert.deepEqual(rota[metodo].servers ?? rota.servers ?? contrato.servers, servidoresDaColecao);
    }
  }
});

test('o índice agrupa por tag em ordem alfabética e preserva o contrato', () => {
  const original = structuredClone(contrato);
  const vista = adicionarIndiceEndpoints(contrato);
  const posicao = vista.tags.findIndex(tag => tag.name === 'Endpoints');
  assert.equal(vista.tags[posicao - 1].name, 'WebhookCobV');
  const [indice] = vista.tags.splice(posicao, 1);
  const etiquetas = /\[<span data-metodo="[a-z]+"[^>]*>([A-Z]+)<\/span> \`(\/[^\`]+)\`\]/g;
  const secoes = [...indice.description.matchAll(/<h3>([^<]+)<\/h3>\n\n([\s\S]*?)(?=\n\n<h3>|$)/g)];
  const grupos = new Map(secoes.map(([, tag, tabela]) => {
    const rotulos = [...tabela.matchAll(etiquetas)].map(([, metodo, caminho]) => `${metodo} ${caminho}`);
    return [tag, rotulos.sort()];
  }));
  const esperados = new Map();
  for (const [caminho, item] of Object.entries(original.paths)) {
    for (const [metodo, operacao] of Object.entries(item)) {
      const tag = operacao?.tags?.[0];
      if (!tag) continue;
      if (!esperados.has(tag)) esperados.set(tag, []);
      esperados.get(tag).push(`${metodo.toUpperCase()} ${caminho}`);
    }
  }
  for (const rotulos of esperados.values()) rotulos.sort();
  const ordemAlfabetica = [...esperados.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  assert.deepEqual([...grupos.keys()], ordemAlfabetica);
  assert.deepEqual(grupos, esperados);
  assert.ok(indice.description.includes('#/cobv/paths/~1cobv~1{txid}/get'));
  assert.deepEqual(vista, original);
  assert.deepEqual(contrato, original);
});

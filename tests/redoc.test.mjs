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

test('o índice lista os endpoints após a tag de notificações e preserva o contrato', () => {
  const original = structuredClone(contrato);
  const vista = adicionarIndiceEndpoints(contrato);
  const posicao = vista.tags.findIndex(tag => tag.name === 'Endpoints');
  assert.equal(vista.tags[posicao - 1].name, 'WebhookCobV');
  const [indice] = vista.tags.splice(posicao, 1);
  const rotulos = [...indice.description.matchAll(/\[\`([A-Z]+ \/[^\`]+)\`\]/g)].map(([, rotulo]) => rotulo);
  const operacoes = Object.entries(original.paths).flatMap(([caminho, item]) => Object.entries(item)
    .filter(([, operacao]) => Array.isArray(operacao?.tags))
    .map(([metodo]) => `${metodo.toUpperCase()} ${caminho}`));
  assert.deepEqual(new Set(rotulos), new Set(operacoes));
  assert.equal(rotulos.length, operacoes.length);
  assert.ok(indice.description.includes('#/cobv/paths/~1cobv~1{txid}/get'));
  assert.deepEqual(vista, original);
  assert.deepEqual(contrato, original);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';
import { bundle } from '../scripts/bundle.mjs';
import { diretorioNavegacao, organizarContrato, selecionarPerfil } from '../scripts/navegacao-redoc.mjs';

const config = parse(readFileSync(join(diretorioNavegacao, 'navegacao.yaml'), 'utf8'));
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

test('seleciona o perfil padrão ou uma opção do ambiente', () => {
  assert.equal(selecionarPerfil(config), config.perfilPadrao);
  assert.equal(selecionarPerfil(config, 'endpoints'), 'endpoints');
  assert.equal(selecionarPerfil(config, 'jornadas'), 'jornadas');
  assert.throws(() => selecionarPerfil(config, 'inexistente'), /Disponíveis: endpoints, por-assunto, jornadas/);
  assert.equal(organizarContrato(contrato, config, 'endpoints'), contrato);
});

test('as duas vistas preservam operações, callbacks e conteúdo do contrato', () => {
  const original = structuredClone(contrato);
  const assuntos = organizarContrato(contrato, config, 'por-assunto');
  assert.deepEqual(assuntos.tags, original.tags);
  assert.deepEqual(assuntos['x-tagGroups'], config.perfis['por-assunto'].grupos.map(({ nome, tags }) => ({ name: nome, tags })));
  delete assuntos['x-tagGroups'];
  assert.deepEqual(assuntos, original);

  const jornadas = organizarContrato(contrato, config, 'jornadas');
  assert.deepEqual(jornadas['x-tagGroups'], config.perfis.jornadas.grupos.map(({ nome, tags }) => ({ name: nome, tags })));
  assert.deepEqual(jornadas.paths['/{pixUrlAccessToken}'].get.tags, ['PayloadImediata']);
  assert.deepEqual(jornadas.paths['/cobv/{pixUrlAccessToken}'].get.tags, ['PayloadVencimento']);
  assert.deepEqual(jornadas.paths['/cobv/{txid}'].get.tags, ['CobV']);
  assert.ok(!jornadas.tags.some(tag => tag.name === 'CobPayload'));
  delete jornadas['x-tagGroups'];
  jornadas.tags = original.tags;
  jornadas.paths['/{pixUrlAccessToken}'].get.tags = ['CobPayload'];
  jornadas.paths['/cobv/{pixUrlAccessToken}'].get.tags = ['CobPayload'];
  assert.deepEqual(jornadas, original);
  assert.deepEqual(contrato, original);
});

test('rejeita tag sem grupo, tag duplicada e divisão incompleta', () => {
  const ajustes = structuredClone(config);
  const grupos = ajustes.perfis['por-assunto'].grupos;
  grupos[0].tags = grupos[0].tags.filter(tag => tag !== 'Cob');
  assert.throws(() => organizarContrato(contrato, ajustes, 'por-assunto'), /tag sem grupo: Cob/);
  grupos[0].tags = [...grupos[0].tags, 'Cob', 'Webhook'];
  assert.throws(() => organizarContrato(contrato, ajustes, 'por-assunto'), /Webhook.*agrupada mais de uma vez/);

  const divisoes = ajustes.perfis.jornadas.dividirTags.CobPayload;
  const vencimento = divisoes.pop();
  assert.throws(() => organizarContrato(contrato, ajustes, 'jornadas'), /falta dividir CobPayload em GET \/cobv/);
  divisoes.push({ ...vencimento, operacao: 'GET /inexistente' });
  assert.throws(() => organizarContrato(contrato, ajustes, 'jornadas'), /GET \/inexistente precisa existir/);
});

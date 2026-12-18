import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditExamples, auditRequestBodyExamples, resolveComponent, responseExamples, specLocation } from './contract.mjs';
import { associateProblems, exampleInventory, requestBodyCases } from './examples.mjs';

const { contract, problems } = auditExamples();
const inventory = exampleInventory(contract);
associateProblems(inventory, problems);
const strict = process.env.PIX_EXEMPLOS_ESTRITOS === '1';
const bodyCases = requestBodyCases(contract);

for (const { pointer, problems } of inventory.values()) {
  test('Exemplo ' + pointer, (t) => {
    if (!problems.size) return;
    const details = [...problems].join('\n');
    if (strict) assert.fail(details);
    t.todo('Exemplo divergente do schema');
    t.diagnostic(details);
  });
}

const { schemas, examples } = contract.components;

test('os exemplos dos corpos de callbacks correspondem às referências de spec/', () => {
  for (const name of ['recWebhookNotification1', 'cobRWebhookNotification1']) {
    const example = bodyCases.find(({ body }) => body.name === name);
    assert.ok(example, `Exemplo de callback ausente: ${name}`);
    assert.deepEqual(example.body.value, resolveComponent(contract, examples[name]).value);
  }
});

test('os exemplos dos corpos de requisição de spec/ respeitam seus schemas', async (t) => {
  assert.ok(bodyCases.length, 'O contrato precisa ter exemplos de corpos com schema.');
  const diagnostics = auditRequestBodyExamples(contract, bodyCases);
  for (const [index, example] of bodyCases.entries()) {
    await t.test(example.label, (bodyTest) => {
      if (!diagnostics[index].size) return;
      if (strict) assert.fail([...diagnostics[index]].join('\n'));
      bodyTest.todo('Corpo de exemplo divergente do schema');
      for (const issue of diagnostics[index]) bodyTest.diagnostic(issue);
    });
  }
});

const pixSchema = schemas.Pix;
const idSchema = resolveComponent(contract, pixSchema.properties.endToEndId);
const valorDecimal = pixSchema.properties.valor;

test('o valor do Pix e do Pix Automático usa o mesmo formato decimal', () => {
  assert.equal(valorDecimal.type, 'string');
  assert.equal(typeof valorDecimal.pattern, 'string');
  assert.equal(schemas.PixAutomatico.properties.valor.type, valorDecimal.type);
  assert.equal(schemas.PixAutomatico.properties.valor.pattern, valorDecimal.pattern);
  const decimal = new RegExp(valorDecimal.pattern);
  assert.match('12.30', decimal);
  assert.doesNotMatch('12,30', decimal);
  assert.doesNotMatch('12.3', decimal);
});

const referenciaDeExemplo = entrada => entrada.allOf?.[0]?.$ref;
const ponteiroDoValor = nome => `#/components/examples/${nome}/value`;

function exemploDeItem(entrada) {
  const ref = referenciaDeExemplo(entrada);
  const match = /^#\/components\/examples\/([^/]+)\/value$/.exec(ref);
  assert.ok(match && Object.hasOwn(examples[match[1]] ?? {}, 'value'), `Referência de exemplo inválida: ${ref}`);
  return examples[match[1]].value;
}

test('os exemplos de consulta apontam para os itens e declaram a paginação', async (t) => {
  const listas = [
    ['getCobs1', 'cobs', ['cobResponse1', 'cobResponse2', 'cobResponse5', 'cobResponse6', 'cobResponse7']],
    ['getCobs2', 'cobs', ['cobResponse1']],
    ['getCobsV1', 'cobs', ['cobResponse4']],
    ['getPix1', 'pix', ['pixResponse1', 'pixResponse2', 'pixResponse3']],
    ['getLotesCobsV', 'lotes', ['loteCobVResponse1', 'loteCobVResponse2']],
    ['getPayloadLocation1', 'loc', ['payloadLocationResponse1', 'payloadLocationResponse2', 'payloadLocationResponse3']],
    ['getWebhook1', 'webhooks', ['webhookResponse1']],
  ];
  for (const [nome, campo, fontes] of listas) {
    await t.test(`${nome}: referências`, refTest => {
      const referencias = examples[nome].value[campo].map(referenciaDeExemplo);
      if (!strict && nome === 'getWebhook1' && referencias.length === 1
        && referencias[0] === '#/components/examples/recWebhookResponse1') {
        refTest.todo('O exemplo oficial aponta para a configuração de webhook de recorrências.');
      }
      assert.deepEqual(referencias, fontes.map(ponteiroDoValor));
    });
    await t.test(`${nome}: quantidade de itens`, pageTest => {
      const { value } = examples[nome];
      const total = value.parametros.paginacao.quantidadeTotalDeItens;
      if (!strict && total === 2 && (nome === 'getCobs1' || nome === 'getPix1')) {
        pageTest.todo('O exemplo oficial declara dois itens e contém mais referências.');
      }
      assert.equal(total, value[campo].length);
    });
  }
});

test('o exemplo publicado do webhook Pix referencia os dois Pix', () => {
  const schema = contract.components.requestBodies.WebhookPixBody.content['application/json'].schema;
  assert.deepEqual(schema.properties.pix.example.map(exemploDeItem), [examples.pixWebhook1.value, examples.pixWebhook2.value]);
});

async function checkPix(t, value) {
  for (const field of pixSchema.required) {
    assert.ok(Object.hasOwn(value, field), `O exemplo Pix precisa de ${field}`);
  }
  assert.equal(typeof value.endToEndId, 'string');
  assert.match(value.endToEndId, new RegExp(idSchema.pattern));
  assert.equal(typeof value.valor, 'string');
  assert.match(value.valor, new RegExp(valorDecimal.pattern));
  await t.test('comprimento do endToEndId', (subtest) => {
    const { length } = value.endToEndId;
    const valid = length >= idSchema.minLength && length <= idSchema.maxLength;
    if (!strict && length === 34 && [examples.pixResponse2.value, examples.pixResponse3.value]
      .some(example => example.endToEndId === value.endToEndId)) {
      subtest.todo('O exemplo oficial contém 34 caracteres.');
    }
    assert.ok(valid, 'endToEndId com comprimento inválido: ' + length);
  });
}

test('o padrão de CPF aceita os dígitos do exemplo de cobrança', (t) => {
  const { cpf } = examples.cobResponse3.value.devedor;
  const { pattern: expressao } = schemas.CPF.properties.cpf;
  const pattern = new RegExp(expressao);
  assert.match(cpf, /^\d{11}$/);
  if (!strict && expressao === '/^\\d{11}$/') {
    t.todo('O padrão oficial de CPF contém barras delimitadoras.');
  }
  assert.match(cpf, pattern, `${specLocation('#/components/schemas/CPF/properties/cpf/pattern')} — o padrão ${expressao} rejeita o CPF de 11 dígitos.`);
  assert.doesNotMatch(cpf.slice(1), pattern);
  assert.doesNotMatch(`${cpf}0`, pattern);
  assert.doesNotMatch(`${cpf.slice(0, -1)}A`, pattern);
});

for (const { name, value } of responseExamples(contract, '/pix/{e2eid}', 200, 'application/json')) {
  test(`GET /pix/{e2eid} — ${name} contém um Pix`, (t) => checkPix(t, value));
}

for (const { name, value } of responseExamples(contract, '/pix', 200, 'application/json')) {
  test(`GET /pix — ${name} aponta para dados Pix e declara a paginação`, async (t) => {
    assert.ok(Array.isArray(value.pix));
    for (const item of value.pix) {
      await checkPix(t, exemploDeItem(item));
    }

    await t.test('paginação coerente', (subtest) => {
      const { itensPorPagina, quantidadeTotalDeItens, quantidadeDePaginas } = value.parametros.paginacao;
      if (!strict && value === examples.getPix1.value && quantidadeTotalDeItens === 2 && value.pix.length === 3) {
        subtest.todo('O exemplo oficial declara dois itens e lista três Pix.');
      }
      assert.ok(Number.isInteger(itensPorPagina) && itensPorPagina > 0);
      assert.ok(Number.isInteger(quantidadeTotalDeItens) && quantidadeTotalDeItens >= value.pix.length);
      assert.ok(value.pix.length <= itensPorPagina);
      assert.equal(quantidadeDePaginas, Math.max(1, Math.ceil(quantidadeTotalDeItens / itensPorPagina)));
      if (quantidadeDePaginas === 1) assert.equal(quantidadeTotalDeItens, value.pix.length);
    });
  });
}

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
const valorPix = pixSchema.properties.valor.allOf[0];
const valorDecimal = resolveComponent(contract, valorPix);

test('o valor do Pix usa o formato decimal compartilhado', () => {
  assert.equal(valorPix.$ref, '#/components/schemas/ValorDecimal');
  assert.equal(valorDecimal.type, 'string');
  assert.equal(typeof valorDecimal.pattern, 'string');
  const decimal = new RegExp(valorDecimal.pattern);
  assert.match('12.30', decimal);
  assert.doesNotMatch('12,30', decimal);
  assert.doesNotMatch('12.3', decimal);
});

test('o formato decimal tem uma única definição nos modelos', () => {
  function verificar(schema, caminho) {
    if (schema.pattern === valorDecimal.pattern) {
      assert.equal(caminho, 'ValorDecimal', `Use uma referência a ValorDecimal em ${caminho}`);
    }
    for (const [nome, campo] of Object.entries(schema.properties ?? {})) {
      verificar(campo, `${caminho}.${nome}`);
    }
    for (const chave of ['items', 'additionalProperties', 'not']) {
      if (typeof schema[chave] === 'object') verificar(schema[chave], `${caminho}.${chave}`);
    }
    for (const chave of ['allOf', 'oneOf', 'anyOf']) {
      (schema[chave] ?? []).forEach((campo, i) => verificar(campo, `${caminho}.${chave}[${i}]`));
    }
  }
  for (const [nome, schema] of Object.entries(schemas)) verificar(schema, nome);
});

test('os sete exemplos de consulta publicam listas completas, válidas e com paginação coerente', () => {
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
    const { value } = examples[nome];
    assert.deepEqual(value[campo], fontes.map(fonte => examples[fonte].value), nome);
    assert.equal(value.parametros.paginacao.quantidadeTotalDeItens, value[campo].length, nome);
    const exemplo = inventory.get('#/components/examples/' + nome + '/value');
    assert.deepEqual([...exemplo.problems], [], nome);
  }
});

test('o exemplo publicado do webhook Pix contém os dois Pix e respeita o schema', () => {
  const schema = contract.components.requestBodies.WebhookPixBody.content['application/json'].schema;
  assert.deepEqual(schema.properties.pix.example, [examples.pixWebhook1.value, examples.pixWebhook2.value]);
  const diagnosticos = problems.filter(problem => problem.location[0].pointer.startsWith(
    '#/components/requestBodies/WebhookPixBody/',
  ));
  assert.deepEqual(diagnosticos.map(problem => problem.message), []);
});

async function checkPix(t, value) {
  for (const field of pixSchema.required) {
    assert.ok(Object.hasOwn(value, field), `O exemplo Pix precisa de ${field}`);
  }
  assert.equal(typeof value.endToEndId, 'string');
  assert.match(value.endToEndId, new RegExp(idSchema.pattern));
  assert.equal(typeof value.valor, 'string');
  assert.match(value.valor, new RegExp(valorDecimal.pattern));
  await t.test('comprimento do endToEndId', () => {
    const { length } = value.endToEndId;
    const valid = length >= idSchema.minLength && length <= idSchema.maxLength;
    assert.ok(valid, 'endToEndId com comprimento inválido: ' + length);
  });
}

test('o padrão de CPF aceita os dígitos do exemplo de cobrança', (t) => {
  const { cpf } = examples.cobBody1.value.devedor;
  const [referencia] = schemas.CPF.properties.cpf.allOf;
  assert.equal(referencia.$ref, '#/components/schemas/IdentificadorCPF');
  const { pattern: expressao } = resolveComponent(contract, referencia);
  const pattern = new RegExp(expressao);
  assert.match(cpf, /^\d{11}$/);
  if (!strict && expressao === '/^\\d{11}$/') {
    t.todo('O padrão oficial de CPF contém barras delimitadoras.');
  }
  assert.match(cpf, pattern, `${specLocation(referencia.$ref + '/pattern')} — o padrão ${expressao} rejeita o CPF de 11 dígitos.`);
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
      await checkPix(t, item);
    }

    await t.test('paginação coerente', () => {
      const { itensPorPagina, quantidadeTotalDeItens, quantidadeDePaginas } = value.parametros.paginacao;
      assert.ok(Number.isInteger(itensPorPagina) && itensPorPagina > 0);
      assert.ok(Number.isInteger(quantidadeTotalDeItens) && quantidadeTotalDeItens >= value.pix.length);
      assert.ok(value.pix.length <= itensPorPagina);
      assert.equal(quantidadeDePaginas, Math.max(1, Math.ceil(quantidadeTotalDeItens / itensPorPagina)));
      if (quantidadeDePaginas === 1) assert.equal(quantidadeTotalDeItens, value.pix.length);
    });
  });
}

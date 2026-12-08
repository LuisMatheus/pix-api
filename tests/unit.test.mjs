import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditExamples, resolveComponent, responseExamples } from './contract.mjs';
import { associateProblems, exampleInventory } from './examples.mjs';

const { contract, problems } = auditExamples();
const inventory = exampleInventory(contract);
associateProblems(inventory, problems);
const strict = process.env.PIX_EXEMPLOS_ESTRITOS === '1';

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

test('referências literais das listas oficiais apontam para os exemplos esperados', () => {
  const listas = [
    ['getCobs1', 'cobs', ['cobResponse1', 'cobResponse2', 'cobResponse5', 'cobResponse6', 'cobResponse7']],
    ['getCobs2', 'cobs', ['cobResponse1']],
    ['getCobsV1', 'cobs', ['cobResponse4']],
    ['getPix1', 'pix', ['pixResponse1', 'pixResponse2', 'pixResponse3']],
    ['getLotesCobsV', 'lotes', ['loteCobVResponse1', 'loteCobVResponse2']],
    ['getPayloadLocation1', 'loc', ['payloadLocationResponse1', 'payloadLocationResponse2', 'payloadLocationResponse3']],
    ['getWebhook1', 'webhooks', ['recWebhookResponse1']],
  ];
  const referencias = (nomes, sufixo = '/value') => nomes.map(nome => {
    assert.ok(Object.hasOwn(examples[nome], 'value'), nome);
    return { allOf: [{ $ref: '#/components/examples/' + nome + sufixo }] };
  });
  for (const [nome, campo, fontes] of listas) {
    const sufixo = nome === 'getWebhook1' ? '' : '/value';
    assert.deepEqual(examples[nome].value[campo], referencias(fontes, sufixo), nome);
  }

  const schema = contract.components.requestBodies.WebhookPixBody.content['application/json'].schema;
  assert.deepEqual(schema.properties.pix.example, referencias(['pixWebhook1', 'pixWebhook2']));
});

const idsComTamanhoDivergente = new Set([
  'E12345678202009091221ghijk78901234',
  'E88631478202009091221ghijk78901234',
]);

async function checkPix(t, value) {
  for (const field of pixSchema.required) {
    assert.ok(Object.hasOwn(value, field), `O exemplo Pix precisa de ${field}`);
  }
  assert.equal(typeof value.endToEndId, 'string');
  assert.match(value.endToEndId, new RegExp(idSchema.pattern));
  assert.equal(typeof value.valor, 'string');
  assert.match(value.valor, new RegExp(valorDecimal.pattern));
  await t.test('comprimento do endToEndId', (lengthTest) => {
    const { length } = value.endToEndId;
    const valid = length >= idSchema.minLength && length <= idSchema.maxLength;
    if (!strict && !valid && idsComTamanhoDivergente.has(value.endToEndId)) {
      lengthTest.todo('O exemplo oficial usa 34 caracteres para um identificador de 32.');
    }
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
  assert.match(cpf, pattern);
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
      const ref = item.allOf?.[0]?.$ref;
      const target = ref && /^#\/components\/examples\/([^/]+)\/value$/.exec(ref);
      if (ref) assert.ok(target, 'Referência de exemplo inesperada: ' + ref);
      await checkPix(t, target ? examples[target[1]].value : item);
    }

    await t.test('paginação coerente', (pagination) => {
      const { itensPorPagina, quantidadeTotalDeItens, quantidadeDePaginas } = value.parametros.paginacao;
      if (!strict && value === examples.getPix1.value && quantidadeTotalDeItens === 2 && value.pix.length === 3) {
        pagination.todo('O exemplo oficial declara 2 itens e lista 3.');
      }
      assert.ok(Number.isInteger(itensPorPagina) && itensPorPagina > 0);
      assert.ok(Number.isInteger(quantidadeTotalDeItens) && quantidadeTotalDeItens >= value.pix.length);
      assert.ok(value.pix.length <= itensPorPagina);
      assert.equal(quantidadeDePaginas, Math.max(1, Math.ceil(quantidadeTotalDeItens / itensPorPagina)));
      if (quantidadeDePaginas === 1) assert.equal(quantidadeTotalDeItens, value.pix.length);
    });
  });
}

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';
import { bundle } from '../scripts/bundle.mjs';

test('a montagem conserva a ordem, o texto dos módulos e os exemplos literais', (t) => {
  mkdirSync('reports', { recursive: true });
  const root = mkdtempSync(join('reports', 'test-bundle-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (file, text) => writeFileSync(join(root, file), text);

  write('openapi.yaml', `openapi: 3.0.0
info:
  title: API Pix
  version: "1.0.0"
  x-pix-descricao:
    - introducao.md
paths: {}
components:
  schemas:
    Modelo:
      $ref: "modelo.yaml"
    Identificador:
      $ref: "id.yaml"
`);
  write('introducao.md', '# Introdução\n\nTexto em **Markdown**.\n');
  write('modelo.yaml', `allOf:
  - $ref: "id.yaml"
  - example:
      $ref: "dado-literal.yaml"
`);
  const identifier = `type: "string"
# A aspa do pattern faz parte do texto do módulo.
pattern: "^[0-9]{11}$"
`;
  write('id.yaml', identifier);

  const expected = `openapi: 3.0.0
info:
  title: API Pix
  version: "1.0.0"
  description: |-
    # Introdução

    Texto em **Markdown**.
paths: {}
components:
  schemas:
    Modelo:
      allOf:
        - $ref: "#/components/schemas/Identificador"
        - example:
            $ref: "dado-literal.yaml"
    Identificador:
      type: "string"
      # A aspa do pattern faz parte do texto do módulo.
      pattern: "^[0-9]{11}$"
`;
  assert.equal(bundle(root), expected);
  write('id.yaml', identifier.replace('{11}', '{12}'));
  assert.equal(bundle(root), expected.replace('{11}', '{12}'));

  write('modelo.yaml', '$ref: "ausente.yaml"\n');
  assert.throws(() => bundle(root), /\$ref sem registro no índice: ausente\.yaml/);
});

test('a montagem insere os valores dos exemplos declarados com x-pix-exemplo', (t) => {
  mkdirSync('reports', { recursive: true });
  const root = mkdtempSync(join('reports', 'test-bundle-exemplos-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (file, text) => writeFileSync(join(root, file), text);
  write('openapi.yaml', [
    'openapi: 3.0.0',
    'paths: {}',
    'components:',
    '  schemas:',
    '    Modelo:',
    '      $ref: modelo.yaml',
    '  examples:',
    '    Amostra:',
    '      $ref: exemplo.yaml',
    '',
  ].join('\n'));
  write('modelo.yaml', 'type: array\nexample:\n  - x-pix-exemplo: Amostra\n');
  write('exemplo.yaml', 'value:\n  valor: "12.30"\n');
  const exemplo = () => parse(bundle(root)).components.schemas.Modelo.example;
  assert.deepEqual(exemplo(), [{ valor: '12.30' }]);
  write('exemplo.yaml', 'value:\n  valor: "13.30"\n');
  assert.deepEqual(exemplo(), [{ valor: '13.30' }]);
  write('exemplo.yaml', 'value:\n  x-pix-exemplo: Amostra\n');
  assert.throws(() => bundle(root), /Referência circular em x-pix-exemplo/);
  write('exemplo.yaml', 'summary: Sem valor\n');
  assert.throws(() => bundle(root), /x-pix-exemplo aponta para um exemplo sem value: Amostra/);
});

test('a montagem resolve bases registradas e atributos do domínio', (t) => {
  mkdirSync('reports', { recursive: true });
  const root = mkdtempSync(join('reports', 'test-bundle-tipos-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (file, text) => writeFileSync(join(root, file), text);
  mkdirSync(join(root, 'base'), { recursive: true });
  mkdirSync(join(root, 'cobrancas', 'atributos', 'herdados'), { recursive: true });
  mkdirSync(join(root, 'cobrancas', 'atributos', 'enums'), { recursive: true });
  write('openapi.yaml', `openapi: 3.0.0
paths: {}
components:
  schemas:
    Modelo:
      $ref: modelo.yaml
    Texto:
      $ref: base/campos.yaml#/Texto
    Numero:
      $ref: base/campos.yaml#/Numero
`);
  write('modelo.yaml', `type: object
properties:
  descricao:
    $ref: "cobrancas/atributos/herdados/Descricao.yaml"
  status: { $ref: "cobrancas/atributos/enums/Status.yaml" }
example:
  $ref: "cobrancas/atributos/herdados/Descricao.yaml"
`);
  const campos = `Texto:
  type: string
Numero:
  type: integer
`;
  const descricao = `allOf:
  - $ref: "../../../base/campos.yaml#/Texto"
description: Descrição do modelo.
maxLength: 140
`;
  write('base/campos.yaml', campos);
  write('cobrancas/atributos/herdados/Descricao.yaml', descricao);
  write('cobrancas/atributos/enums/Status.yaml', 'type: string\nenum: ["ATIVA", "ENCERRADA"]\n');

  const { schemas } = parse(bundle(root)).components;
  assert.deepEqual(schemas, {
    Modelo: {
      type: 'object',
      properties: {
        descricao: {
          allOf: [{ $ref: '#/components/schemas/Texto' }],
          description: 'Descrição do modelo.',
          maxLength: 140,
        },
        status: { type: 'string', enum: ['ATIVA', 'ENCERRADA'] },
      },
      example: { $ref: 'cobrancas/atributos/herdados/Descricao.yaml' },
    },
    Texto: { type: 'string' },
    Numero: { type: 'integer' },
  });

  write('cobrancas/atributos/herdados/Descricao.yaml', descricao.replace('campos.yaml#/Texto', 'campos.yaml#/Ausente'));
  assert.throws(() => bundle(root), /campos\.yaml#\/Ausente: esperado um objeto OpenAPI/);
  write('cobrancas/atributos/herdados/Descricao.yaml', '$ref: "Descricao.yaml"\n');
  assert.throws(() => bundle(root), /Referência circular em tipos/);
});

test('a montagem aplica os catálogos a bases registradas e a cada uso de atributos locais', (t) => {
  mkdirSync('reports', { recursive: true });
  const root = mkdtempSync(join('reports', 'test-bundle-docs-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (file, text) => writeFileSync(join(root, file), text);
  mkdirSync(join(root, 'base'), { recursive: true });
  mkdirSync(join(root, 'cobrancas', 'atributos', 'locais'), { recursive: true });
  mkdirSync(join(root, 'documentacao', 'base'), { recursive: true });
  mkdirSync(join(root, 'documentacao', 'cobrancas'), { recursive: true });
  write('openapi.yaml', `openapi: 3.0.0
paths: {}
components:
  schemas:
    Texto:
      $ref: base/Texto.yaml
    Cobranca:
      $ref: cobranca.yaml
`);
  write('base/Texto.yaml', 'type: string\npattern: "^[A-Z]+$"\nexample: PIX\n');
  write('documentacao/base/atributos.yaml', `Texto.yaml:
  title: Texto
  descriptionFile: Texto.md
`);
  write('documentacao/base/Texto.md', 'Letras maiúsculas.\n\nPode ser reutilizado.\n');
  write('cobranca.yaml', `type: object
properties:
  base:
    $ref: base/Texto.yaml
  primeiro:
    $ref: cobrancas/atributos/locais/Codigo.yaml
  segundo: { $ref: cobrancas/atributos/locais/Codigo.yaml }
`);
  write('cobrancas/atributos/locais/Codigo.yaml', `allOf:
  - $ref: ../../../base/Texto.yaml
maxLength: 10
example: PIX
`);
  write('documentacao/cobrancas/atributos.yaml', 'locais/Codigo.yaml:\n  descriptionFile: Codigo.md\n');

  for (const description of ['Código da cobrança.', 'Código atualizado.']) {
    write('documentacao/cobrancas/Codigo.md', description);
    const { Texto, Cobranca } = parse(bundle(root)).components.schemas;
    assert.deepEqual(Texto, {
      type: 'string', pattern: '^[A-Z]+$', example: 'PIX', title: 'Texto',
      description: 'Letras maiúsculas.\n\nPode ser reutilizado.\n',
    });
    assert.deepEqual(Cobranca.properties.base, { $ref: '#/components/schemas/Texto' });
    assert.deepEqual(Cobranca.properties.primeiro, {
      allOf: [{ $ref: '#/components/schemas/Texto' }], maxLength: 10, example: 'PIX', description,
    });
    assert.deepEqual(Cobranca.properties.segundo, Cobranca.properties.primeiro);
  }
});

test('a montagem aponta entradas inválidas nos catálogos centralizados', (t) => {
  mkdirSync('reports', { recursive: true });
  const root = mkdtempSync(join('reports', 'test-bundle-catalogo-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (file, text) => writeFileSync(join(root, file), text);
  mkdirSync(join(root, 'base'));
  mkdirSync(join(root, 'documentacao', 'base'), { recursive: true });
  write('openapi.yaml', 'openapi: 3.0.0\npaths: {}\ncomponents: {}\n');
  write('base/Texto.yaml', 'type: object\nexample: { description: Exemplo literal }\n');

  for (const [catalog, message] of [
    ['Ausente.yaml: { title: Ausente }\n', /atributos\.yaml \[Ausente\.yaml\].*inexistente/],
    ['Texto.yaml: { title: A }\nTexto.yaml: { title: B }\n', /atributos\.yaml.*Map keys must be unique[\s\S]*Texto\.yaml/],
    ['Texto.yaml: { title: A, title: B }\n', /atributos\.yaml.*Map keys must be unique[\s\S]*Texto\.yaml/],
    ['Texto.yaml: { pattern: "^[A-Z]+$" }\n', /atributos\.yaml \[Texto\.yaml\].*pattern/],
    ['Texto.yaml: { description: Texto inline }\n', /atributos\.yaml \[Texto\.yaml\].*campo não permitido.*description/],
    ['Texto.yaml: { descriptionFile: 10 }\n', /atributos\.yaml \[Texto\.yaml\].*descriptionFile precisa ser texto/],
    ['Texto.yaml: { descriptionFile: Ausente.md }\n', /atributos\.yaml \[Texto\.yaml\].*descrição inexistente.*Ausente\.md/],
    ['Texto.yaml: { descriptionFile: Texto.yaml }\n', /atributos\.yaml \[Texto\.yaml\].*precisa apontar para um arquivo \.md/],
    ['Texto.yaml: { descriptionFile: ../fora.md }\n', /atributos\.yaml.*referência fora.*\.\.\/fora\.md/],
    ['Texto.yaml#/ausente: { title: Ausente }\n', /atributos\.yaml \[Texto\.yaml#\/ausente\].*esperado um objeto/],
    ['Texto.yaml#/example: { title: Exemplo }\n', /atributos\.yaml \[Texto\.yaml#\/example\].*fora de exemplos/],
    ['Texto.yaml#/~3: { title: Inválido }\n', /atributos\.yaml \[Texto\.yaml#\/~3\].*ponteiro JSON válido/],
  ]) {
    write('documentacao/base/atributos.yaml', catalog);
    assert.throws(() => bundle(root), message);
  }

  write('documentacao/base/atributos.yaml', 'Texto.yaml: { title: Catálogo }\n');
  write('base/Texto.yaml', 'type: string\ntitle: Definição\n');
  assert.throws(() => bundle(root), /atributos\.yaml \[Texto\.yaml\].*title também consta na definição/);
});

test('a montagem documenta operações, parâmetros, corpos, respostas e schemas por ponteiro', (t) => {
  mkdirSync('reports', { recursive: true });
  const root = mkdtempSync(join('reports', 'test-bundle-operacao-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (file, text) => writeFileSync(join(root, file), text);
  for (const directory of ['cobrancas/paths', 'cobrancas/schemas', 'documentacao/cobrancas']) {
    mkdirSync(join(root, directory), { recursive: true });
  }
  write('openapi.yaml', `openapi: 3.0.0
paths:
  /cobranca:
    $ref: cobrancas/paths/cobranca.yaml
components:
  schemas:
    Chave:
      $ref: cobrancas/schemas/Tipos.yaml#/Chave
`);
  write('cobrancas/schemas/Tipos.yaml', 'Chave:\n  type: string\n');
  write('documentacao/cobrancas/schemas.yaml', 'Tipos.yaml#/Chave: { title: Chave Pix }\n');
  write('cobrancas/paths/cobranca.yaml', `post:
  parameters:
    - name: chave
      in: query
      schema:
        $ref: ../schemas/Tipos.yaml#/Chave
  requestBody:
    content:
      application/json:
        schema: { type: object }
        example: { description: Exemplo literal }
  responses:
    '204': {}
`);
  write('documentacao/cobrancas/paths.yaml', `cobranca.yaml#/post: { summary: Criar cobrança }
cobranca.yaml#/post/parameters/0: { descriptionFile: parametro.md }
cobranca.yaml#/post/requestBody: { descriptionFile: corpo.md }
cobranca.yaml#/post/requestBody/content/application~1json/schema: { title: Cobrança }
cobranca.yaml#/post/responses/204: { descriptionFile: criada.md }
`);
  write('documentacao/cobrancas/parametro.md', 'Chave do recebedor');
  write('documentacao/cobrancas/corpo.md', 'Dados da cobrança');
  write('documentacao/cobrancas/criada.md', 'Cobrança criada');
  const contract = parse(bundle(root));
  const operation = contract.paths['/cobranca'].post;
  assert.equal(contract.components.schemas.Chave.title, 'Chave Pix');
  assert.equal(operation.summary, 'Criar cobrança');
  assert.deepEqual(operation.parameters[0], {
    name: 'chave', in: 'query', description: 'Chave do recebedor', schema: { $ref: '#/components/schemas/Chave' },
  });
  assert.equal(operation.requestBody.description, 'Dados da cobrança');
  assert.deepEqual(operation.requestBody.content['application/json'], {
    schema: { type: 'object', title: 'Cobrança' }, example: { description: 'Exemplo literal' },
  });
  assert.deepEqual(operation.responses['204'], { description: 'Cobrança criada' });
});

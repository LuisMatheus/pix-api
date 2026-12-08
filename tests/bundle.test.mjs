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

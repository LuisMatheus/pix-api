import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { LineCounter, parse, parseDocument } from 'yaml';
import { bundle, publicEntries, specRoot } from '../scripts/bundle.mjs';

const cli = 'node_modules/@redocly/cli/bin/cli.js';
const mediaRules = [
  '  no-invalid-media-type-examples:',
  '    severity: error',
  '    allowAdditionalProperties: true',
];

export function loadContract() {
  return parse(bundle());
}

const sourceIndex = join(specRoot, 'openapi.yaml');
const sources = new Map();
let modules;

function readSource(file) {
  if (!sources.has(file)) {
    const lines = new LineCounter();
    const document = parseDocument(readFileSync(file, 'utf8'), { lineCounter: lines });
    sources.set(file, { document, lines });
  }
  return sources.get(file);
}

export function specLocation(pointer) {
  modules ??= new Map(publicEntries(readSource(sourceIndex).document).map(({ pointer, value }) =>
    [pointer, value.get('$ref')]));
  const keys = pointer.slice(2).split('/');
  const prefix = '#/' + keys.slice(0, keys[0] === 'paths' ? 2 : 3).join('/');
  const ref = modules.get(prefix);
  const [file, fragment] = ref?.split('#') ?? [];
  const source = file ? join(specRoot, file) : sourceIndex;
  const suffix = file ? (fragment ? decodeURIComponent(fragment) : '') + pointer.slice(prefix.length) : pointer.slice(1);
  const path = suffix ? suffix.slice(1).split('/').map(key => key.replaceAll('~1', '/').replaceAll('~0', '~')) : [];
  const { document, lines } = readSource(source);
  let node = document.getIn(path, true);
  // Um valor expandido pelo bundle pode só existir na fonte até o nó da referência.
  while (!node?.range && path.length) {
    path.pop();
    node = document.getIn(path, true);
  }
  const name = relative(process.cwd(), source);
  return node?.range ? `${name}:${lines.linePos(node.range[0]).line}` : name;
}

export function formatExampleProblem(pointer, field, message) {
  const source = pointer && specLocation(pointer);
  const detail = message.replace(/^Example value must conform to the schema: /, '');
  return [source, field, detail].filter(Boolean).join(' — ');
}

function lintExamples(document, rules) {
  mkdirSync('reports', { recursive: true });
  const directory = mkdtempSync(join('reports', 'test-exemplos-'));
  try {
    const output = join(directory, 'openapi.yaml');
    writeFileSync(output, document);
    const config = join(directory, 'redocly.yaml');
    writeFileSync(config, ['rules:', ...rules, ''].join('\n'));
    const args = [cli, 'lint', output, '--config', config, '--format', 'json', '--max-problems', '10000'];
    const report = join(directory, 'examples.json');
    const descriptor = openSync(report, 'w');
    try {
      execFileSync(process.execPath, args, { stdio: ['ignore', descriptor, 'inherit'] });
    } catch (error) {
      if (error.status !== 1) throw error;
    } finally {
      closeSync(descriptor);
    }
    const { problems } = JSON.parse(readFileSync(report, 'utf8'));
    assert.ok(Array.isArray(problems), 'O Redocly precisa retornar o relatório de exemplos.');
    return problems;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export function auditExamples() {
  const yaml = bundle();
  const problems = lintExamples(yaml, [
    '  no-invalid-schema-examples: error',
    '  no-invalid-parameter-examples: error',
    ...mediaRules,
  ]);
  return { contract: parse(yaml), problems };
}

export function auditRequestBodyExamples(contract, cases) {
  const requestBodies = Object.fromEntries(cases.map(({ body }, index) => [
    `Body${index}`,
    { content: { [body.type]: { schema: body.schema, example: body.value } } },
  ]));
  const document = {
    openapi: contract.openapi,
    info: { title: 'Exemplos de corpos de requisição', version: contract.info.version },
    paths: {},
    components: { schemas: contract.components.schemas, examples: contract.components.examples, requestBodies },
  };
  const diagnostics = cases.map(() => new Set());
  for (const problem of lintExamples(JSON.stringify(document), mediaRules)) {
    const pointer = problem.location[0].pointer;
    const match = /^#\/components\/requestBodies\/Body(\d+)\//.exec(pointer);
    assert.ok(match, 'Diagnóstico sem corpo de requisição: ' + pointer);
    const index = Number(match[1]);
    const { sourcePointer, wrapper } = cases[index].body;
    const path = pointer.slice(pointer.indexOf('/example') + '/example'.length);
    const suffix = wrapper && (path === wrapper || path.startsWith(wrapper + '/')) ? path.slice(wrapper.length) : path;
    diagnostics[index].add(formatExampleProblem(sourcePointer && sourcePointer + suffix, path, problem.message));
  }
  return diagnostics;
}

export function resolveComponent(contract, entry) {
  if (!entry.$ref) return entry;
  const match = /^#\/components\/([^/]+)\/([^/]+)$/.exec(entry.$ref);
  assert.ok(match, `Referência de componente inesperada: ${entry.$ref}`);
  const [, group, key] = match;
  const component = contract.components[group]?.[key];
  assert.ok(component, `Componente ausente: ${entry.$ref}`);
  return component;
}

export function responseExamples(contract, path, status, mediaType) {
  const response = resolveComponent(contract, contract.paths[path].get.responses[status]);
  const examples = Object.entries(response.content[mediaType].examples);
  assert.ok(examples.length, `GET ${path} ${status} precisa de pelo menos um exemplo`);
  return examples.map(([name, entry]) => {
    const example = resolveComponent(contract, entry);
    assert.ok(Object.hasOwn(example, 'value'), `Exemplo sem value: ${name}`);
    return { name, value: example.value };
  });
}

import assert from 'node:assert/strict';
import { formatExampleProblem, resolveComponent } from './contract.mjs';

const hasExample = item => Object.hasOwn(item, 'example');
const methods = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];
const escape = key => key.replaceAll('~', '~0').replaceAll('/', '~1');
const child = (pointer, key) => pointer + '/' + escape(key);

export function namedExamples(contract, examples = {}) {
  return Object.entries(examples).map(([name, entry]) => {
    const example = resolveComponent(contract, entry);
    assert.ok(Object.hasOwn(example, 'value'), 'Exemplo sem value: ' + (entry.$ref ?? name));
    return { name, value: example.value };
  });
}

export function exampleInventory(contract) {
  const inventory = new Map();
  function add(pointer, value) {
    inventory.set(pointer, { pointer, value, problems: new Set() });
  }

  for (const { name, value } of namedExamples(contract, contract.components.examples)) {
    add(child('#/components/examples', name) + '/value', value);
  }

  function visit(node, pointer) {
    if (node === null || typeof node !== 'object' || pointer === '#/components/examples') return;
    for (const [key, value] of Object.entries(node)) {
      const location = child(pointer, key);
      if (key === 'example' && !pointer.endsWith('/properties')) {
        add(location, value);
      } else if (key === 'examples' && !pointer.endsWith('/properties')) {
        for (const example of namedExamples(contract, value)) {
          if (!value[example.name].$ref) add(child(location, example.name) + '/value', example.value);
        }
      } else {
        visit(value, location);
      }
    }
  }

  visit(contract, '#');
  return inventory;
}

export function associateProblems(inventory, problems) {
  for (const problem of problems) {
    const location = problem.location[0].pointer;
    let pointer = location;
    while (pointer && !inventory.has(pointer)) pointer = pointer.slice(0, pointer.lastIndexOf('/'));
    assert.ok(pointer, 'Diagnóstico sem exemplo: ' + location + ' — ' + problem.message);
    inventory.get(pointer).problems.add(formatExampleProblem(location, location.slice(pointer.length), problem.message));
  }
}

function directExamples(contract, entry) {
  if (entry.examples) return namedExamples(contract, entry.examples);
  if (hasExample(entry)) return [{ name: 'example', value: entry.example }];
  const schema = entry.schema && resolveComponent(contract, entry.schema);
  return schema && hasExample(schema) ? [{ name: 'schema.example', value: schema.example }] : [];
}

function mediaExamples(contract, content = {}) {
  return Object.entries(content).flatMap(([type, media]) => {
    return directExamples(contract, media).map(example => ({ ...example, type }));
  });
}

const exemplosDeNotificacao = {
  '#/components/requestBodies/WebhookCobBody': ['cobs', 'cobResponse2'],
  '#/components/requestBodies/WebhookCobVBody': ['cobsv', 'cobResponse4'],
};

function requestBodyExamples(contract, entry, label, compose = false) {
  const body = resolveComponent(contract, entry);
  const fixtures = Object.entries(body.content ?? {}).flatMap(([type, media]) => {
    const mediaPointer = entry.$ref && child(entry.$ref + '/content', type);
    const schemaPointer = media.schema?.$ref ?? (mediaPointer && mediaPointer + '/schema');
    let examples = directExamples(contract, media).map(example => {
      const value = example.value;
      const isReference = value && typeof value === 'object' && Object.keys(value).length === 1;
      const match = isReference && /^(#\/components\/examples\/[^/]+)\/value$/.exec(value.$ref);
      if (match) {
        const [sourcePointer, ref] = match;
        const [resolved] = namedExamples(contract, { [ref.split('/').at(-1)]: { $ref: ref } });
        return { ...resolved, sourcePointer };
      }
      if (media.examples) {
        const ref = media.examples[example.name].$ref;
        const pointer = ref ?? (mediaPointer && child(mediaPointer + '/examples', example.name));
        return { ...example, sourcePointer: pointer && pointer + '/value' };
      }
      const pointer = hasExample(media) ? mediaPointer : schemaPointer;
      return { ...example, sourcePointer: pointer && pointer + '/example' };
    });
    if (!examples.length && !compose) return [];
    if (!examples.length && media.schema) {
      const schema = resolveComponent(contract, media.schema);
      const properties = Object.entries(schema.properties ?? {}).flatMap(([name, entry]) => {
        const property = resolveComponent(contract, entry);
        return hasExample(property) ? [[name, property.example]] : [];
      });
      if (properties.length) {
        examples = [{ name: 'properties.example', value: Object.fromEntries(properties), sourcePointer: schemaPointer }];
      }
    }
    if (!examples.length && Object.hasOwn(exemplosDeNotificacao, entry.$ref)) {
      const [field, name] = exemplosDeNotificacao[entry.$ref];
      const [example] = namedExamples(contract, { [name]: contract.components.examples[name] });
      const sourcePointer = child('#/components/examples', name) + '/value';
      examples = [{ name, value: { [field]: [example.value] }, sourcePointer, wrapper: '/' + field + '/0' }];
    }
    assert.ok(examples.length, `Corpo sem exemplo em spec/: ${label} (${type})`);
    return examples.map(example => ({ ...example, type, schema: media.schema }));
  });
  if (compose) assert.ok(fixtures.length, 'Corpo sem tipo de mídia em spec/: ' + label);
  return fixtures;
}

function* operations(contract) {
  function* visit(path, item, parent) {
    for (const method of methods) {
      const operation = item[method];
      if (!operation) continue;
      const verb = method.toUpperCase();
      const label = [parent, verb + ' ' + path].filter(Boolean).join(' → ');
      yield { path, method: verb, item, operation, label };

      for (const callback of Object.values(operation.callbacks ?? {})) {
        for (const [expression, callbackItem] of Object.entries(resolveComponent(contract, callback))) {
          const callbackPath = expression.replace(/^\{\$request\.body#[^}]+\}/, '');
          assert.ok(callbackPath.startsWith('/'), 'Expressão de callback sem caminho local: ' + expression);
          yield* visit(callbackPath, resolveComponent(contract, callbackItem), label);
        }
      }
    }
  }

  for (const [path, item] of Object.entries(contract.paths)) yield* visit(path, resolveComponent(contract, item));
}

const bodyLabel = ({ name, type }) => 'requisição ' + type + ' ' + name;

export function requestBodyCases(contract) {
  const cases = [];
  for (const { operation, label } of operations(contract)) {
    if (!operation.requestBody) continue;
    for (const body of requestBodyExamples(contract, operation.requestBody, label, true)) {
      if (body.schema) cases.push({ label: label + ' — ' + bodyLabel(body), body });
    }
  }
  return cases;
}

export function requestCases(contract) {
  const cases = [];
  for (const { path, method, item, operation, label } of operations(contract)) {
    const parameters = new Map();
    for (const entry of [...(item.parameters ?? []), ...(operation.parameters ?? [])]) {
      const param = resolveComponent(contract, entry);
      parameters.set(param.in + ':' + param.name, param);
    }

    const fixtures = operation.requestBody ? requestBodyExamples(contract, operation.requestBody, label) : [];
    const bodies = fixtures.map(({ name, value, type }) => ({ name, value, type }));
    const responses = Object.entries(operation.responses).map(([status, entry]) =>
      [status, resolveComponent(contract, entry)]);
    const firstSuccess = responses.find(([status]) => /^2[0-9]{2}$/.test(status));
    assert.ok(firstSuccess, 'Operação sem resposta de sucesso: ' + label);
    const [success] = firstSuccess;
    const [defaultBody] = bodies;
    function add(detail, options) {
      cases.push({ label: label + ' — ' + detail, path, method, parameters, ...options });
    }

    for (const body of bodies) {
      add(bodyLabel(body), { body, status: Number(success) });
    }

    for (const param of parameters.values()) {
      for (const example of directExamples(contract, param)) {
        add('parâmetro ' + param.name + ' ' + example.name, {
          param, value: example.value, body: defaultBody, status: Number(success),
        });
      }
    }

    for (const [status, response] of responses) {
      // The contract only exposes examples for explicit HTTP status codes.
      if (!/^[1-5][0-9]{2}$/.test(status)) continue;
      for (const payload of mediaExamples(contract, response.content)) {
        add('resposta ' + status + ' ' + payload.type + ' ' + payload.name, {
          body: defaultBody, status: Number(status), payload,
        });
      }
      for (const [header, entry] of Object.entries(response.headers ?? {})) {
        for (const example of directExamples(contract, resolveComponent(contract, entry))) {
          add('cabeçalho ' + status + ' ' + header + ' ' + example.name, {
            body: defaultBody, status: Number(status), header, value: example.value,
          });
        }
      }
    }
  }
  return cases;
}

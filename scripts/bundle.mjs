import { globSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMap, isScalar, isSeq, parseDocument, stringify, visit } from 'yaml';

export const specRoot = fileURLToPath(new URL('../spec/', import.meta.url));

function readYaml(file, text = readFileSync(file, 'utf8')) {
  const document = parseDocument(text);
  if (document.errors.length) {
    throw new Error(`${file}: ${document.errors.map(error => error.message).join('\n')}`);
  }
  return { text, document };
}

export function replaceRanges(text, edits) {
  for (const { start, end, replacement } of edits.sort((a, b) => b.start - a.start)) {
    text = text.slice(0, start) + replacement + text.slice(end);
  }
  return text;
}

function specFile(root, source, ref) {
  if (!ref || /^[a-z][a-z+.-]*:/i.test(ref) || isAbsolute(ref) || /[#?\\]/.test(ref)) {
    throw new Error(`${source}: caminho de arquivo inválido: ${ref}`);
  }
  const target = resolve(dirname(source), ref);
  const path = relative(root, target);
  if (path === '..' || path.startsWith('..' + sep)) {
    throw new Error(`${source}: referência fora de spec/: ${ref}`);
  }
  return target;
}

function isDocumentationSlot(node) {
  return isScalar(node) && node.value === '' && node.comment?.trim() === '@documentacao';
}

function documentationFields(pairs, definition, entry) {
  const fields = {};
  for (const { key, value } of pairs) {
    const name = key?.value;
    if (!['title', 'summary', 'description'].includes(name)) {
      throw new Error(`${entry}: campo não permitido na documentação: ${name}.`);
    }
    if (definition.has(name) && !isDocumentationSlot(definition.get(name, true))) {
      throw new Error(`${entry}: ${name} também consta na definição.`);
    }
    if (!isScalar(value) || typeof value.value !== 'string') throw new Error(`${entry}: ${name} precisa ser texto.`);
    fields[name] = value.value;
  }
  return fields;
}

function documentedModules(root) {
  const sources = new Map();
  const docs = resolve(root, 'documentacao');
  for (const path of globSync('**/*.yaml', { cwd: docs }).sort()) {
    const file = resolve(docs, path);
    const mirror = readYaml(file);
    const { contents } = mirror.document;
    if (!isMap(contents)) throw new Error(`${file}: esperado um mapa de documentação.`);
    const target = resolve(root, path);
    if (!statSync(target, { throwIfNoEntry: false })?.isFile()) throw new Error(`${file}: definição inexistente: ${target}.`);
    if (!contents.items.length) continue;
    const source = readYaml(target);
    const rootFields = [];
    const entries = new Map([['', rootFields]]);
    for (const { key, value } of contents.items) {
      const pointer = key?.value;
      if (typeof pointer !== 'string' || !pointer.startsWith('#')) {
        rootFields.push({ key, value });
        continue;
      }
      const entry = `${file} [${pointer}]`;
      if (!pointer.startsWith('#/') || /~(?![01])/.test(pointer)) {
        throw new Error(`${entry}: informe um ponteiro JSON válido.`);
      }
      if (!isMap(value) || !value.items.length) {
        throw new Error(`${entry}: esperado um mapa com title, summary ou description.`);
      }
      entries.set(pointer.slice(1), value.items);
    }

    const edits = [];
    for (const [fragment, pairs] of entries) {
      if (!pairs.length) continue;
      const entry = `${file} [#${fragment}]`;
      const definition = documentationTarget(source.document.contents, pointerPath(fragment));
      if (!isMap(definition) || definition.has('$ref')) {
        throw new Error(`${entry}: esperado um objeto da definição fora de exemplos e sem $ref.`);
      }
      const fields = documentationFields(pairs, definition, entry);
      for (const pair of pairs) {
        const name = pair.key.value;
        const slot = definition.items.find(item => item.key?.value === name && isDocumentationSlot(item.value));
        if (!slot) continue;
        const start = slot.key.range[0];
        const width = start - lineStart(source.text, start);
        const replacement = reindent(mirror.text, pair.key.range[0], pair.value.range[2], width);
        edits.push({ start, end: afterLine(source.text, slot.value.range[1]), replacement });
        delete fields[name];
      }
      if (Object.keys(fields).length) edits.push(documentationEdit(source.text, definition, fields));
    }
    sources.set(target, readYaml(target, replaceRanges(source.text, edits)));
  }
  return sources;
}

function moduleTarget(root, source, ref) {
  const hash = ref.indexOf('#');
  const file = specFile(root, source, hash === -1 ? ref : ref.slice(0, hash));
  const fragment = hash === -1 ? '' : decodeURIComponent(ref.slice(hash + 1));
  if (hash !== -1 && !fragment.startsWith('/')) {
    throw new Error(`${source}: indique um ponteiro JSON válido em ${ref}.`);
  }
  return { file, fragment, id: fragment ? file + '#' + fragment : file };
}

function escapePointer(key) {
  return key.replaceAll('~', '~0').replaceAll('/', '~1');
}

function pointerPath(pointer) {
  return pointer ? pointer.slice(1).split('/').map(key => key.replaceAll('~1', '/').replaceAll('~0', '~')) : [];
}

const namedMaps = new Set(['properties', 'patternProperties', 'responses', 'content', 'headers', 'callbacks',
  'links', 'encoding', 'variables', 'mapping', 'scopes']);

function documentationTarget(node, path) {
  let named = false;
  for (const key of path) {
    if (!named && (['example', 'examples', 'default', 'enum'].includes(key) || key.startsWith('x-'))) return;
    const nextIsNamed = !named && namedMaps.has(key);
    if (isMap(node)) node = node.items.find(pair => String(pair.key?.value) === key)?.value;
    else if (isSeq(node) && /^(0|[1-9]\d*)$/.test(key)) node = node.items[Number(key)];
    else return;
    named = nextIsNamed;
  }
  if (!named) return node;
}

export function publicEntries(document) {
  const groups = [[['paths'], document.get('paths')]];
  const components = document.get('components');
  if (!isMap(components)) throw new Error('components precisa ser um mapa.');
  for (const { key, value } of components.items) {
    groups.push([['components', key.value], value]);
  }
  return groups.flatMap(([prefix, group]) => {
    if (!isMap(group)) throw new Error(`${prefix.join('/')}: esperado um mapa.`);
    return group.items.map(({ key, value }) => ({
      pointer: '#/' + [...prefix, key.value].map(escapePointer).join('/'),
      key,
      value,
    }));
  });
}

// Em exemplos, defaults e extensões, um objeto pode conter um $ref literal.
export function referenceEdits(document, pointer, transform, editExample) {
  const edits = [];
  visit(document, {
    Pair(_index, pair, ancestors) {
      const name = pair.key?.value;
      const keys = ancestors.flatMap(node => node.key ? [node.key.value] : []);
      const parent = keys.at(-1);
      const exampleValue = (keys.length === 0 && pointer.startsWith('#/components/examples/'))
        || keys.at(-2) === 'examples';
      const namedMap = ['properties', 'patternProperties', 'examples', 'headers', 'links',
        'callbacks', 'scopes', 'variables', 'mapping'].includes(parent);
      if (!namedMap && (name === 'example' || (name === 'value' && exampleValue))) {
        const edit = editExample?.(pair);
        if (edit) edits.push(edit);
        return visit.SKIP;
      }
      if (!namedMap && (['default', 'enum'].includes(name) || name?.startsWith('x-'))) {
        return visit.SKIP;
      }
      if (name === '$ref' && !namedMap) {
        const { value } = pair;
        if (!isScalar(value) || typeof value.value !== 'string') {
          throw new Error(`${pointer}: $ref precisa ser um escalar de texto.`);
        }
        const edit = transform?.(value, pair, ancestors.at(-1));
        if (edit) edits.push(edit);
      }
    },
  });
  return edits;
}

function lineStart(text, index) {
  return text.lastIndexOf('\n', index - 1) + 1;
}

function afterLine(text, index) {
  const newline = text.indexOf('\n', index);
  return newline === -1 ? text.length : newline + 1;
}

function indent(text, width) {
  return text.replace(/^(?=[^\r\n])/gm, ' '.repeat(width));
}

function reindent(text, start, end, width = 0) {
  const prefix = ' '.repeat(start - lineStart(text, start));
  const lines = text.slice(start, end).split('\n');
  const spaces = ' '.repeat(width);
  return lines.map((line, index) => index && line && line.startsWith(prefix) ? spaces + line.slice(prefix.length) : line).join('\n');
}

function documentationEdit(text, definition, fields) {
  if (definition.flow) {
    const start = definition.range[0] + 1;
    const replacement = JSON.stringify(fields).slice(1, -1) + (definition.items.length ? ', ' : '');
    return { start, end: start, replacement };
  }
  const start = definition.items[0].key.range[0];
  const width = start - lineStart(text, start);
  const replacement = indent(stringify(fields, { lineWidth: 0 }), width).slice(width) + ' '.repeat(width);
  return { start, end: start, replacement };
}

function readModule({ file, fragment }, source = readYaml(file)) {
  const path = pointerPath(fragment);
  const node = fragment ? source.document.getIn(path, true) : source.document.contents;
  if (!isMap(node)) throw new Error(`${file}${fragment ? '#' + fragment : ''}: esperado um objeto OpenAPI.`);
  if (!fragment) return source;

  const [start, end] = node.range;
  const text = reindent(source.text, start, end);
  return { text, document: parseDocument(text) };
}

function quote(ref, node) {
  if (node.type === 'QUOTE_SINGLE') return "'" + ref.replaceAll("'", "''") + "'";
  return JSON.stringify(ref);
}

function expandirExemplo(valor, exemplos, visitados = []) {
  if (Array.isArray(valor)) {
    return valor.map(item => expandirExemplo(item, exemplos, visitados));
  }
  if (valor === null || typeof valor !== 'object') return valor;

  if (Object.hasOwn(valor, 'x-pix-exemplo')) {
    const nome = valor['x-pix-exemplo'];
    if (typeof nome !== 'string' || Object.keys(valor).length !== 1) {
      throw new Error('x-pix-exemplo deve ser a única chave do objeto e conter o nome do exemplo.');
    }
    if (!Object.hasOwn(exemplos, nome) || !Object.hasOwn(exemplos[nome] ?? {}, 'value')) {
      throw new Error('x-pix-exemplo aponta para um exemplo sem value: ' + nome);
    }
    if (visitados.includes(nome)) {
      throw new Error('Referência circular em x-pix-exemplo: ' + [...visitados, nome].join(' → '));
    }
    return expandirExemplo(exemplos[nome].value, exemplos, [...visitados, nome]);
  }

  return Object.fromEntries(
    Object.entries(valor).map(([chave, item]) => [chave, expandirExemplo(item, exemplos, visitados)]),
  );
}

function materializarExemplos(text) {
  if (!text.includes('x-pix-exemplo')) return text;

  const document = parseDocument(text);
  const exemplos = document.getIn(['components', 'examples'], true)?.toJSON() ?? {};
  const edits = referenceEdits(document, '#', undefined, ({ key, value }) => {
    if (!value?.range) return;
    const [start, end] = value.range;
    if (!text.slice(start, end).includes('x-pix-exemplo')) return;
    const original = value.toJSON();
    const composto = expandirExemplo(original, exemplos);
    if (JSON.stringify(original) === JSON.stringify(composto)) return;
    const line = lineStart(text, start);
    const inline = line === lineStart(text, key.range[0]) || value.flow;
    const width = start - line;
    const replacement = inline
      ? JSON.stringify(composto)
      : indent(stringify(composto, { lineWidth: 0 }), width).slice(width);
    return { start, end, replacement };
  });
  return replaceRanges(text, edits);
}

export function bundle(root = specRoot) {
  const entry = resolve(root, 'openapi.yaml');
  const documented = documentedModules(root);
  const { text, document } = documented.get(entry) ?? readYaml(entry);
  const modules = publicEntries(document).map(({ pointer, key, value }) => {
    const ref = isMap(value) && value.items.length === 1 && value.get('$ref', true);
    if (value?.flow || !isScalar(ref) || typeof ref.value !== 'string') {
      throw new Error(`${pointer}: informe um único $ref para o arquivo YAML do módulo.`);
    }
    const target = moduleTarget(root, entry, ref.value);
    if (!target.file.endsWith('.yaml')) {
      throw new Error(`${pointer}: informe um único $ref para o arquivo YAML do módulo.`);
    }
    return { pointer, target, key, ref };
  });
  const pointers = new Map();
  for (const { pointer, target } of modules) {
    if (pointers.has(target.id)) throw new Error(`Módulo registrado mais de uma vez: ${target.id}`);
    pointers.set(target.id, pointer);
  }

  function renderModule(module, pointer, trail = []) {
    const { file, id } = module;
    if (trail.includes(id)) {
      throw new Error(`Referência circular em tipos: ${[...trail, id].map(path => relative(root, path)).join(' → ')}`);
    }
    const { text: fragment, document: node } = readModule(module, documented.get(file));
    visit(node, {
      Scalar(_key, scalar) {
        if (isDocumentationSlot(scalar)) throw new Error(`${file}: campo @documentacao sem texto no YAML de documentação.`);
      },
    });
    const refs = referenceEdits(node, pointer, (scalar, pair, map) => {
      if (scalar.value.startsWith('#/')) return;
      const target = moduleTarget(root, file, scalar.value);
      const registered = pointers.get(target.id);
      if (registered) {
        const [start, end] = scalar.range;
        return { start, end, replacement: quote(registered, scalar) };
      }
      const directories = relative(root, dirname(target.file)).split(sep);
      const isAttribute = directories[0] === 'base' || directories.includes('atributos');
      if (!isAttribute || !target.file.endsWith('.yaml')) {
        throw new Error(`${file}: $ref sem registro no índice: ${scalar.value}`);
      }
      if (map.items.length !== 1) {
        throw new Error(`${file}: use um $ref sem outras chaves para incluir o tipo ${scalar.value}.`);
      }

      const content = renderModule(target, pointer, [...trail, id]);
      if (map.flow) {
        const [start, end] = map.range;
        return { start, end, replacement: JSON.stringify(parseDocument(content).toJSON()) };
      }
      const [start] = pair.key.range;
      const width = start - lineStart(fragment, start);
      return {
        start,
        end: afterLine(fragment, scalar.range[1]),
        replacement: indent(content, width).slice(width),
      };
    });
    const rendered = replaceRanges(fragment, refs);
    return rendered.endsWith('\n') ? rendered : rendered + '\n';
  }

  const edits = modules.map(({ pointer, target, key, ref }) => {
    const start = lineStart(text, ref.range[0]);
    if (start === lineStart(text, key.range[0])) {
      throw new Error(`${pointer}: escreva o $ref na linha abaixo da chave do módulo.`);
    }
    const width = key.range[0] - lineStart(text, key.range[0]) + 2;
    return {
      start,
      end: afterLine(text, ref.range[1]),
      replacement: indent(renderModule(target, pointer), width),
    };
  });
  const description = document.getIn(['info', 'x-pix-descricao'], true);
  if (description) {
    if (document.hasIn(['info', 'description'])) {
      throw new Error('Declare info.description ou info.x-pix-descricao.');
    }
    if (!isSeq(description) || description.items.some(node => typeof node?.value !== 'string')) {
      throw new Error('info.x-pix-descricao precisa listar os arquivos Markdown em ordem.');
    }
    const markdown = description.items.map(({ value }) => {
      const content = readFileSync(specFile(root, entry, value), 'utf8');
      return content.endsWith('\n') ? content : content + '\n';
    }).join('');
    const key = document.get('info').items.find(item => item.value === description).key;
    edits.push({
      start: lineStart(text, key.range[0]),
      end: description.range[1],
      // Linhas em branco do Markdown já guardam o espaçamento do bloco original.
      replacement: '  description: |-\n' + markdown.replace(/^(?=[^\r\n]*\S)/gm, '    '),
    });
  }
  return materializarExemplos(replaceRanges(text, edits));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const output = process.argv[2] ?? 'openapi.yaml';
  const content = bundle();
  const directory = mkdtempSync(resolve(dirname(output), '.pix-bundle-'));
  const temporary = resolve(directory, 'openapi.yaml');
  try {
    writeFileSync(temporary, content);
    renameSync(temporary, output);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  console.log(`Contrato gerado em ${output}.`);
}

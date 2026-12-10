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

function documentationFields(value, definition, file, entry) {
  if (!isMap(value) || !value.items.length) {
    throw new Error(`${entry}: esperado um mapa com title, summary ou descriptionFile.`);
  }
  const fields = {};
  for (const { key, value: text } of value.items) {
    const name = key?.value;
    if (!['title', 'summary', 'descriptionFile'].includes(name)) {
      throw new Error(`${entry}: campo não permitido no catálogo: ${name}.`);
    }
    if (!isScalar(text) || typeof text.value !== 'string') {
      throw new Error(`${entry}: ${name} precisa ser texto.`);
    }
    const field = name === 'descriptionFile' ? 'description' : name;
    if (definition.has(field)) throw new Error(`${entry}: ${field} também consta na definição.`);
    if (name === 'descriptionFile') {
      if (!text.value.endsWith('.md')) throw new Error(`${entry}: descriptionFile precisa apontar para um arquivo .md.`);
      const markdown = specFile(dirname(file), file, text.value);
      if (!statSync(markdown, { throwIfNoEntry: false })?.isFile()) {
        throw new Error(`${entry}: arquivo de descrição inexistente: ${text.value}.`);
      }
      fields.description = readFileSync(markdown, 'utf8');
    } else {
      fields[field] = text.value;
    }
  }
  return fields;
}

function documentedModules(root) {
  const sources = new Map();
  const entries = new Set();
  const docs = resolve(root, 'documentacao');
  const catalogs = globSync('**/*.yaml', { cwd: docs });
  for (const path of catalogs.sort()) {
    const file = resolve(docs, path);
    const directory = resolve(root, path === 'base/atributos.yaml' ? 'base' : path.slice(0, -'.yaml'.length));
    const { contents } = readYaml(file).document;
    if (!isMap(contents)) throw new Error(`${file}: esperado um mapa de caminhos de definições.`);

    for (const { key, value } of contents.items) {
      const name = key?.value;
      const entry = `${file} [${name}]`;
      if (typeof name !== 'string') throw new Error(`${entry}: o caminho da definição precisa ser texto.`);
      const hash = name.indexOf('#');
      const filename = hash === -1 ? name : name.slice(0, hash);
      const fragment = hash === -1 ? '' : name.slice(hash + 1);
      if (!filename.endsWith('.yaml') || /[?:\\]/.test(filename)
          || filename.split('/').some(part => !part || part === '.' || part === '..')) {
        throw new Error(`${entry}: informe o caminho relativo de uma definição YAML.`);
      }
      const target = resolve(directory, filename);
      if (hash !== -1 && (!fragment.startsWith('/') || /~(?![01])/.test(fragment))) {
        throw new Error(`${entry}: informe um ponteiro JSON válido.`);
      }
      const id = target + '#' + fragment;
      if (entries.has(id)) throw new Error(`${entry}: localização documentada em mais de um catálogo.`);
      entries.add(id);

      if (!sources.has(target)) {
        if (!statSync(target, { throwIfNoEntry: false })?.isFile()) throw new Error(`${entry}: definição inexistente.`);
        sources.set(target, { ...readYaml(target), edits: [] });
      }
      const source = sources.get(target);
      const definition = documentationTarget(source.document.contents, pointerPath(fragment));
      if (!isMap(definition) || definition.has('$ref')) {
        throw new Error(`${entry}: esperado um objeto da definição fora de exemplos e sem $ref.`);
      }
      const fields = documentationFields(value, definition, file, entry);
      source.edits.push(documentationEdit(source.text, definition, fields));
    }
  }
  for (const [file, source] of sources) {
    sources.set(file, readYaml(file, replaceRanges(source.text, source.edits)));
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
  const prefix = ' '.repeat(start - lineStart(source.text, start));
  const lines = source.text.slice(start, end).split('\n');
  const text = lines.map((line, index) => index > 0 && line.startsWith(prefix) ? line.slice(prefix.length) : line).join('\n');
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
  const { text, document } = readYaml(entry);
  const documented = documentedModules(root);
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

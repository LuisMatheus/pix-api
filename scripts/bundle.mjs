import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMap, isScalar, isSeq, parseDocument, visit } from 'yaml';

export const specRoot = fileURLToPath(new URL('../spec/', import.meta.url));

function readYaml(file) {
  const text = readFileSync(file, 'utf8');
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

function escapePointer(key) {
  return key.replaceAll('~', '~0').replaceAll('/', '~1');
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
export function referenceEdits(document, pointer, transform) {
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
      if (!namedMap && (['example', 'default', 'enum'].includes(name)
        || (name === 'value' && exampleValue) || name?.startsWith('x-'))) {
        return visit.SKIP;
      }
      if (name === '$ref' && !namedMap) {
        const { value } = pair;
        if (!isScalar(value) || typeof value.value !== 'string') {
          throw new Error(`${pointer}: $ref precisa ser um escalar de texto.`);
        }
        const replacement = transform(value);
        if (replacement !== undefined) {
          const [start, end] = value.range;
          edits.push({ start, end, replacement });
        }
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

function quote(ref, node) {
  if (node.type === 'QUOTE_SINGLE') return "'" + ref.replaceAll("'", "''") + "'";
  return JSON.stringify(ref);
}

export function bundle(root = specRoot) {
  const entry = resolve(root, 'openapi.yaml');
  const { text, document } = readYaml(entry);
  const modules = publicEntries(document).map(({ pointer, key, value }) => {
    const ref = isMap(value) && value.items.length === 1 && value.get('$ref', true);
    if (value?.flow || !isScalar(ref) || typeof ref.value !== 'string' || !ref.value.endsWith('.yaml')) {
      throw new Error(`${pointer}: informe um único $ref para o arquivo YAML do módulo.`);
    }
    return { pointer, file: specFile(root, entry, ref.value), key, ref };
  });
  const pointers = new Map();
  for (const { pointer, file } of modules) {
    if (pointers.has(file)) throw new Error(`Módulo registrado mais de uma vez: ${file}`);
    pointers.set(file, pointer);
  }
  const edits = modules.map(({ pointer, file, key, ref }) => {
    const { text: fragment, document: node } = readYaml(file);
    if (!isMap(node.contents)) throw new Error(`${file}: esperado um objeto OpenAPI.`);
    const refs = referenceEdits(node, pointer, scalar => {
      if (scalar.value.startsWith('#/')) return;
      const target = pointers.get(specFile(root, file, scalar.value));
      if (!target) throw new Error(`${file}: $ref sem registro no índice: ${scalar.value}`);
      return quote(target, scalar);
    });
    const start = lineStart(text, ref.range[0]);
    if (start === lineStart(text, key.range[0])) {
      throw new Error(`${pointer}: escreva o $ref na linha abaixo da chave do módulo.`);
    }
    const width = key.range[0] - lineStart(text, key.range[0]) + 2;
    const rendered = replaceRanges(fragment, refs);
    return {
      start,
      end: afterLine(text, ref.range[1]),
      replacement: indent(rendered.endsWith('\n') ? rendered : rendered + '\n', width),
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
  return replaceRanges(text, edits);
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

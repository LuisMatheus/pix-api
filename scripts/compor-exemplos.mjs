function expandir(valor, exemplos, visitados = []) {
  if (Array.isArray(valor)) {
    return valor.map(item => expandir(item, exemplos, visitados));
  }
  if (valor === null || typeof valor !== 'object') return valor;

  if (Object.hasOwn(valor, 'x-pix-exemplo')) {
    const nome = valor['x-pix-exemplo'];
    if (typeof nome !== 'string' || Object.keys(valor).length !== 1) {
      throw new Error('x-pix-exemplo deve ser a única chave do objeto e conter o nome do exemplo.');
    }
    const exemplo = Object.hasOwn(exemplos, nome) ? exemplos[nome] : undefined;
    if (exemplo == null || !Object.hasOwn(exemplo, 'value')) {
      throw new Error(`x-pix-exemplo aponta para um exemplo sem value: ${nome}`);
    }
    if (visitados.includes(nome)) {
      throw new Error(`Referência circular em x-pix-exemplo: ${[...visitados, nome].join(' → ')}`);
    }
    return expandir(exemplo.value, exemplos, [...visitados, nome]);
  }

  return Object.fromEntries(
    Object.entries(valor).map(([chave, item]) => [chave, expandir(item, exemplos, visitados)]),
  );
}

function materializar() {
  const valores = [];
  const coletar = campo => no => {
    if (Object.hasOwn(no, campo)) valores.push({ no, campo });
  };
  const coletarExample = coletar('example');

  return {
    Example: coletar('value'),
    Schema: coletarExample,
    MediaType: coletarExample,
    Parameter: coletarExample,
    Header: coletarExample,
    Root: {
      leave(raiz) {
        const exemplos = raiz.components?.examples ?? {};
        for (const { no, campo } of valores) {
          no[campo] = expandir(no[campo], exemplos);
        }
      },
    },
  };
}

export default function comporExemplos() {
  return {
    id: 'exemplos-pix',
    decorators: { oas3: { materializar } },
  };
}

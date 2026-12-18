# Testes do contrato OpenAPI

As suítes leem os exemplos de `spec/` por meio do mesmo montador usado em `npm run bundle`. Execute os comandos na raiz do projeto depois de instalar as dependências com `npm ci --ignore-scripts`.

```bash
npm test
npm run test:unit
npm run test:request
```

`npm test` executa ambas as suítes. Para incluir um exemplo, declare-o em `example` ou `examples` no OpenAPI ou referencie-o a partir de `components.examples`. Os casos são descobertos a cada execução, incluindo exemplos de cobrança, Pix Automático, webhooks e respostas de erro.

O relatório começa com o resumo. Em seguida, lista falhas e pendências (`TODO`) com o motivo, o arquivo e a linha do teste. As divergências dos exemplos também indicam onde olhar em `spec/`. Os testes aprovados aparecem só na contagem.

Para rodar as mesmas suítes pelo Docker, execute os comandos abaixo na raiz. O script instala as dependências no container temporário.

```bash
./scripts/docker-tools.sh test
./scripts/docker-tools.sh test:unit
./scripts/docker-tools.sh test:request
```

## Arquivos da suíte

| Arquivo | O que verifica ou fornece |
| --- | --- |
| [bundle.test.mjs](bundle.test.mjs) | Preservação da ordem, da formatação e dos exemplos ao montar o contrato. |
| [redoc.test.mjs](redoc.test.mjs) | Índice de endpoints, preservação do contrato e servidores das rotas de gestão. |
| [unit.test.mjs](unit.test.mjs) | Validação dos exemplos de requisição e resposta, além das regras de CPF, Pix, valores e paginação. |
| [request.test.mjs](request.test.mjs) | Transporte HTTP de exemplos de operações e callbacks. |
| [contract.mjs](contract.mjs) e [examples.mjs](examples.mjs) | Carregamento do contrato, resolução de referências e descoberta dos casos exercitados pelas suítes. |
| [reporter.mjs](reporter.mjs) | Resumo dos testes e detalhes de falhas e pendências. |

Para localizar outros comandos do projeto, veja o [guia dos scripts](../scripts/README.md).

## Testes unitários

O Redocly valida os exemplos de `requestBodies` e `responses` contra os respectivos schemas. A suíte também verifica os corpos montados a partir de exemplos de propriedades ou de dados de cobrança usados em callbacks. A saída informa o caminho do exemplo e marca divergências como `TODO`. A suíte confere as referências dos sete exemplos de consulta e do callback de Pix, além de CPF, identificador Pix, valor e paginação. Entre as pendências oficiais da 2.11.0 estão a expressão de CPF com barras delimitadoras e exemplos com divergências de paginação ou comprimento do `endToEndId`.

Para reprovar a execução quando um exemplo divergir do schema, ative o modo estrito.

```bash
PIX_EXEMPLOS_ESTRITOS=1 npm run test:unit
PIX_EXEMPLOS_ESTRITOS=1 ./scripts/docker-tools.sh test:unit
```

Use também `npm run check:bundle` para conferir se o `openapi.yaml` corresponde às fontes e `npm run lint` para rodar as regras ativas do [Redocly](../redocly.yaml). Nos pull requests, o oasdiff compara o contrato com a base do PR no [quality gate](../.github/workflows/quality-gate.yml).

## Testes de requisição

Usam um servidor simulado em `127.0.0.1`. O cliente e o servidor trafegam somente os valores dos exemplos completos declarados em `spec/`, seguindo as referências quando houver. A suíte confere método, caminho, parâmetros, cabeçalhos e a serialização dos exemplos, incluindo respostas de erro. Nos exemplos de QR, o servidor assina o payload como JWS e o cliente verifica a assinatura e o conteúdo.

Para validar as respostas de uma implementação real, execute testes de integração em homologação com os dados e as credenciais desse ambiente.

Os testes da implementação da PSP ficam no repositório [pix-psp](https://github.com/LuisMatheus/pix-psp/tree/main/tests).

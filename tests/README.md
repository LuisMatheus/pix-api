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
| [unit.test.mjs](unit.test.mjs) | Conformidade dos exemplos com os esquemas e regras de CPF, Pix, valores e paginação. |
| [request.test.mjs](request.test.mjs) | Validação dos corpos de requisição e transporte HTTP de exemplos de operações e callbacks. |
| [contract.mjs](contract.mjs) e [examples.mjs](examples.mjs) | Carregamento do contrato, resolução de referências e descoberta dos casos exercitados pelas suítes. |
| [reporter.mjs](reporter.mjs) | Resumo dos testes e detalhes de falhas e pendências. |

Para localizar outros comandos do projeto, veja o [guia dos scripts](../scripts/README.md).

## Testes unitários

O Redocly valida cada exemplo associado a um schema. A saída informa o caminho do exemplo e marca divergências como `TODO`. Os sete exemplos compostos de consulta e o callback de Pix têm verificações específicas que reprovam a suíte se houver divergência. A suíte também verifica CPF, identificador Pix, valor e paginação. A expressão de CPF com barras delimitadoras permanece registrada como `TODO`.

Para reprovar a execução quando um exemplo divergir do schema, ative o modo estrito.

```bash
PIX_EXEMPLOS_ESTRITOS=1 npm run test:unit
PIX_EXEMPLOS_ESTRITOS=1 ./scripts/docker-tools.sh test:unit
```

Use também `npm run check:bundle` para conferir se o `openapi.yaml` corresponde às fontes e `npm run lint` para rodar as regras ativas do [Redocly](../redocly.yaml). Nos pull requests, o oasdiff compara o contrato com a base do PR no [quality gate](../.github/workflows/quality-gate.yml).

## Testes de requisição

Usam um servidor simulado em `127.0.0.1` para testar o transporte dos exemplos associados a operações e callbacks. Conferem método, caminho, parâmetros, cabeçalhos e corpos declarados, incluindo respostas de erro. Nos exemplos de QR, o servidor assina o payload como JWS e o cliente verifica a assinatura e o conteúdo. Exemplos parciais de propriedades e exemplos sem operação são exercitados na suíte unitária.

Cada tipo de mídia dos `requestBodies` tem seus exemplos validados contra o schema pelo Redocly e enviados ao servidor local. A suíte usa exemplos de `spec/`, segue as referências e monta os corpos a partir dos exemplos das propriedades quando o contrato os fornece dessa forma. Os callbacks de cobrança imediata e com vencimento usam dados dos exemplos de cobrança em seus respectivos corpos.

Divergências nos exemplos de corpo aparecem como `TODO` por padrão. Use `PIX_EXEMPLOS_ESTRITOS=1 npm run test:request` para reprová-las.

Para validar as respostas de uma implementação real, execute testes de integração em homologação com os dados e as credenciais desse ambiente.

Os testes da implementação da PSP ficam no repositório [pix-psp](https://github.com/LuisMatheus/pix-psp/tree/main/tests).

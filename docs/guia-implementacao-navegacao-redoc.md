# Guia de implementação dos perfis de navegação do Redoc

Os perfis foram implementados. Use o [mapa de navegação](redoc/navegacao.yaml) para editar as vistas. O padrão é `endpoints`, com o menu da branch `estudo/estrutura-por-tags`. As etapas abaixo registram o plano original e os testes da transformação.

Implemente uma forma de escolher a organização do menu do Redoc editando um arquivo YAML. A primeira entrega deve oferecer dois perfis. Em `endpoints`, o leitor encontra as operações pelas tags atuais da API. Em `jornadas`, ele começa por uma tarefa, como “Cobrança com vencimento”, e encontra no mesmo grupo a cobrança, seu payload, os lotes e seu webhook.

## Como a solução deve funcionar

Gere **um HTML por execução**. A pessoa que mantém o projeto escolhe o perfil antes do build. Deixe `endpoints` como padrão inicial para conservar os links de navegação existentes. O usuário pode experimentar `jornadas` na prévia e publicar esse perfil depois, mudando uma linha da configuração. Esta entrega dispensa um seletor no navegador.

Use o contrato recebido por [scripts/build-docs.mjs](../scripts/build-docs.mjs) como entrada. Para `endpoints`, envie essa entrada diretamente ao Redoc. Para `jornadas`, transforme uma cópia em memória e envie a cópia ao mesmo comando `redocly build-docs`. O Redoc aceita `x-tagGroups` na raiz para agrupar tags e `x-displayName` para seus rótulos. Uma tag ausente dos grupos pode desaparecer do menu. A ordem dos grupos e de suas tags vem das listas no YAML. [Extensões do Redoc CE](https://redocly.com/docs/redoc/redoc-vendor-extensions) · [Agrupamento de tags](https://redocly.com/docs/platform/content/api-docs/openapi-extensions/x-tag-groups)

O contrato para download é sempre a entrada original. A pasta `spec/`, seus caminhos, o montador e os arquivos `openapi.yaml`, `spec.yaml` e `spec.json` ficam fora das alterações de navegação. O código de apresentação também deve funcionar quando a entrada for o artefato baixado pelo workflow do Pages.

## 1. Crie o mapa de navegação

Crie `docs/redoc/navegacao.yaml` com o conteúdo abaixo. `endpoints` é o perfil nativo. As chaves sob `perfis` identificam perfis configurados. As tags nas listas são os nomes técnicos do OpenAPI.

```yaml
perfilPadrao: endpoints
perfis:
  jornadas:
    dividirTags:
      CobPayload:
        - operacao: "GET /{pixUrlAccessToken}"
          tag: PayloadImediata
          titulo: Payload da cobrança imediata
        - operacao: "GET /cobv/{pixUrlAccessToken}"
          tag: PayloadVencimento
          titulo: Payload da cobrança com vencimento
    grupos:
      - nome: Cobrança imediata
        tags: [Cob, PayloadImediata, WebhookCob]
      - nome: Cobrança com vencimento
        tags: [CobV, PayloadVencimento, LoteCobV, WebhookCobV]
      - nome: Pix Automático
        tags: [Rec, SolicRec, PayloadLocationRec, RecPayload, CobR, WebhookRec, WebhookCobR]
      - nome: Pix recebido e devoluções
        tags: [Pix, Webhook]
      - nome: Locations compartilhadas
        tags: [PayloadLocation]
```

A tag oficial `CobPayload` atende duas jornadas. As regras acima atribuem um destino a cada uma de suas operações. Já as rotas de `/loc` atendem às duas modalidades de cobrança e aparecem uma única vez em “Locations compartilhadas”. Para mudar um grupo de posição ou transferir uma tag inteira entre jornadas, basta editar `grupos`.

## 2. Implemente a transformação e valide o mapa

Crie `scripts/navegacao-redoc.mjs`. Separe a transformação pura do acesso a disco para que os testes possam passar um objeto pequeno à função. Use Node.js e a dependência `yaml` do projeto.

1. Selecione o perfil por `process.env.PIX_DOCS_PERFIL ?? config.perfilPadrao`. Aceite `endpoints` ou uma chave declarada em `perfis`. Para um nome desconhecido, retorne erro com os nomes disponíveis.
2. No perfil configurado, faça `structuredClone(contrato)`. Percorra os métodos `get`, `put`, `post`, `delete`, `options`, `head`, `patch` e `trace` diretamente em `paths`. Indexe cada operação por método em maiúsculas, um espaço e o caminho literal. A revisão atual contém 57 operações e nenhuma declara `operationId`. Consulte as chaves literais em `spec/openapi.yaml`. Neste ramo, a gestão usa `/api/cobv/{txid}` e o payload público usa `/cobv/{pixUrlAccessToken}`. Os callbacks acompanham a operação que os registra.
3. Para cada entrada em `dividirTags`, confira a existência da operação e da tag de origem nessa operação. Substitua a tag de origem pelo destino apenas nessa operação da cópia. Crie a declaração da nova tag copiando os metadados da origem e atribuindo `name: tag` e `x-displayName: titulo`. Remova a declaração antiga depois de conferir que todas as operações da origem foram classificadas.
4. Atribua `vista['x-tagGroups'] = grupos.map(({ nome, tags }) => ({ name: nome, tags }))`. Valide nomes duplicados, colisão de tag nova com uma existente, regra de divisão repetida ou sem alvo e tags ausentes ou repetidas nos grupos. Cada operação deve pertencer a exatamente uma seção visível. Se uma mudança futura no contrato criar uma ambiguidade, mostre o perfil, a operação ou a tag envolvida e encerre o build com erro.
5. Preserve a ordem interna das operações e os campos das tags reaproveitadas. Na cópia, os únicos campos que podem mudar são `tags` da raiz, `x-tagGroups` da raiz e `tags` das operações selecionadas. Descrições das operações, exemplos, referências, parâmetros, permissões, callbacks e componentes devem passar por comparação profunda.

## 3. Ligue os perfis à geração, prévia e publicação

| Local | Alteração a executar |
| --- | --- |
| [Build](../scripts/build-docs.mjs) | Preserve os argumentos posicionais `[contrato] [diretório]`. Para perfis configurados, grave a cópia como JSON em um diretório temporário exclusivo em `reports/` e passe o caminho ao Redoc. Limpe esse diretório em `finally`. Continue copiando o **arquivo de entrada original** para `<diretório>/openapi.yaml`. Gere `index.html` e `.nojekyll` como hoje. |
| [Prévia](../scripts/preview-docs.mjs) | Observe também o diretório `docs/redoc/` para detectar gravações e substituições de arquivo pelo editor. Reutilize o agendamento e a fila de recompilação existentes. Publique a nova versão em memória quando o build terminar com sucesso. Em caso de erro, mantenha a última página válida e permita a recuperação ao salvar a correção. |
| [Docker](../scripts/docker-tools.sh) | Encaminhe `PIX_DOCS_PERFIL` ao container e disponibilize o diretório de configuração por link para `/input/docs/redoc` na área de ferramentas. A prévia precisa observar o diretório real montado para enxergar as edições feitas no host. |
| [GitHub Pages](../.github/workflows/publish-docs.yml) | Mantenha o fluxo que baixa o artefato e chama `npm run build:docs`. A seleção vem de `perfilPadrao`. O botão de download deve apontar para o `openapi.yaml` publicado sob o caminho do projeto no Pages. |
| [Release](../.github/workflows/release.yml) | Mantenha a cópia de `site/index.html` para `spec.html`. O download oferecido por esse HTML deve apontar para o asset `spec.yaml` da mesma tag. O YAML e o JSON da release continuam derivados do contrato canônico. |

Configure o download nativo do Redoc com `openapi.downloadUrls`. Passe a URL absoluta do destino ao build pelo ambiente nos workflows e na prévia. No Pages deste fork, o destino é `https://luismatheus.github.io/pix-api/openapi.yaml`. Na release, construa a URL com o repositório, a tag codificada e `spec.yaml`. Na prévia, use `http://localhost:8000/openapi.yaml`. Para um build local aberto diretamente em disco, use o arquivo vizinho `openapi.yaml` e teste o clique. Se gerar uma configuração temporária do Redoc para esse fim, preserve as opções de apresentação existentes e use a mesma versão do CLI e a mesma CDN do projeto. [Opções de download do Redoc](https://redocly.com/docs/redoc/config)

## 4. Teste antes de entregar

No protótipo feito sobre a revisão `b15fedb`, o CLI `2.82.0` gerou um HTML com os cinco rótulos de jornada na navegação pré-renderizada. A tabela representa a revisão usada para conferir o primeiro build. Para contratos futuros, calcule a cobertura a partir de `paths`.

| Jornada | Caminhos | Operações |
| --- | ---: | ---: |
| Cobrança imediata | 4 | 9 |
| Cobrança com vencimento | 6 | 12 |
| Pix Automático | 13 | 24 |
| Pix recebido e devoluções | 5 | 8 |
| Locations compartilhadas | 3 | 4 |
| **Total** | **31** | **57** |

- **Transformação.** Crie `tests/navegacao-redoc.test.mjs` usando `node:test`. Confira a ordem dos cinco grupos, o destino dos dois payloads, as 57 operações, os cinco callbacks e a integridade do objeto original. Teste também um perfil desconhecido, uma operação inexistente e uma tag órfã ou duplicada. Inclua o arquivo na execução de `test:unit`.
- **Build.** Execute os comandos abaixo na raiz. Eles usam diretórios distintos para que as duas saídas possam ser inspecionadas lado a lado. O `cmp` deve retornar zero nas duas comparações.

```sh
set -eu
npm run check:bundle
npm run lint:structure
node --test tests/navegacao-redoc.test.mjs
PIX_DOCS_PERFIL=endpoints npm run build:docs -- openapi.yaml reports/redoc/endpoints
PIX_DOCS_PERFIL=jornadas npm run build:docs -- openapi.yaml reports/redoc/jornadas
cmp openapi.yaml reports/redoc/endpoints/openapi.yaml
cmp openapi.yaml reports/redoc/jornadas/openapi.yaml
git diff --exit-code HEAD -- spec/ openapi.yaml
```

- **Navegação real.** Na vista padrão, abra um link de operação já existente. Na vista de jornadas, abra cada grupo e siga os links dos dois payloads e de um webhook com callback. Inspecione o menu renderizado. Uma busca por texto no arquivo inteiro também encontra o JSON embutido e pode passar mesmo quando uma tag desapareceu do menu.
- **Atualização automática.** Com `npm run preview:docs`, altere somente `perfilPadrao` de `endpoints` para `jornadas`. Confira a mudança em `http://localhost:8000/` e compare os bytes servidos em `/openapi.yaml`. Troque a ordem de dois grupos e repita o teste usando `./scripts/docker-tools.sh preview:docs`. Restaure o mapa após o teste.
- **Artefatos.** Verifique o destino do botão de download na prévia, no HTML preparado para Pages e em uma cópia local da release. Confirme a igualdade dos bytes do YAML baixado com a entrada. Abra `spec.html` e confira o menu usando os scripts da CDN já adotada pelo projeto.

Ao concluir, atualize a seção de documentação do [README](../readme.md) com o caminho do mapa, um exemplo de reordenação e o comando `PIX_DOCS_PERFIL=jornadas npm run preview:docs`. Entregue o resultado dos testes e identifique o perfil configurado como padrão.

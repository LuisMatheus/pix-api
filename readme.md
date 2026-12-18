[![Gerar OpenAPI](https://github.com/LuisMatheus/pix-api/actions/workflows/generate-openapi.yml/badge.svg?branch=master)](https://github.com/LuisMatheus/pix-api/actions/workflows/generate-openapi.yml)
[![Publicar Redoc](https://github.com/LuisMatheus/pix-api/actions/workflows/publish-docs.yml/badge.svg?branch=master)](https://github.com/LuisMatheus/pix-api/actions/workflows/publish-docs.yml)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://www.apache.org/licenses/LICENSE-2.0)

# [Especificação da API Pix](https://luismatheus.github.io/pix-api/)

* O presente repositório define as especificações funcionais em formato OpenAPI 3.0 referentes à API Pix.

* Os aspectos de segurança da API Pix transcendem o escopo deste repositório. Maiores detalhes sobre segurança podem ser encontrados no __[Manual de Padrões Para Iniciação do Pix](https://www.bcb.gov.br/estabilidadefinanceira/pix?modalAberto=regulamentacao_pix)__ e no __[Manual de Segurança do Pix](https://www.bcb.gov.br/estabilidadefinanceira/pix?modalAberto=regulamentacao_pix)__. 

# Link para visualização da API Pix

O branch `master` da API pode ser visualizado __[aqui](https://luismatheus.github.io/pix-api/)__.

# Release atual: 2.11.0

* A release atual da API Pix pode ser encontrada neste __[link](https://github.com/bacen/pix-api/releases/tag/2.11.0)__.
* Na atualização para 2.11.0, o bundle foi comparado byte a byte com o `openapi.yaml` servido pelo Swagger oficial do Banco Central. [Contrato em produção](https://bacen.github.io/pix-api/openapi.yaml)

O `openapi.yaml` gerado corresponde ao arquivo da tag oficial `2.11.0`. O lint estrutural tem exceções pontuais para os três servidores de payload que declaram `endpointOpcional` na URL. [Especificação oficial](https://github.com/bacen/pix-api/blob/2.11.0/openapi.yaml) · [Exceções do Redocly](.redocly.lint-ignore.yaml)

## PSP de referência

O laboratório e seus testes estão no repositório [pix-psp](https://github.com/LuisMatheus/pix-psp). Para usá-lo com o contrato deste projeto, informe o caminho do `openapi.yaml` em `PIX_OPENAPI` ao iniciar o Docker Compose no `pix-psp`.

## Desenvolvimento do contrato

As fontes do contrato ficam em `spec/`. Edite os módulos e gere o `openapi.yaml` da raiz antes de abrir o pull request. O arquivo da raiz é versionado para manter o endereço público do contrato e permitir a revisão do conteúdo publicado.

O comando `npm run bundle` insere os fragmentos na ordem de `spec/openapi.yaml`, converte as referências entre arquivos em ponteiros internos e reúne cada definição com seus textos em `spec/documentacao/`.

```text
spec/
  openapi.yaml
  base/
    bancario/
    consulta/
    datas/
    enums/
    identificacao/
    locations/
    valores/
  cobrancas/
    comum/
    imediata/
    vencimento/
    recorrente/
    lote/
      atributos/
        enums/
        herdados/
        locais/
  recorrencias/
    identidade/
    payload/
    solicitacoes/
  locations/
    cobranca/
    recorrencia/
  pix-recebidos/
    devolucoes/
  webhooks/
  tributos/
  comum/
  documentacao/
    base/bancario/PrestadorDoServicoDeSaque.yaml
    cobrancas/imediata/
      atributos/herdados/Saque.yaml
      paths/cob.yaml
      requestBodies/CobBody.yaml
      schemas/CobValor.yaml
```

Abra `spec/openapi.yaml` no VS Code e siga os `$ref` relativos para navegar até cada arquivo. A rota `/cobv/{txid}` fica em `spec/cobrancas/vencimento/paths/cobv-txid.yaml`. Modelos de cobrança como `CobSolicitada` e `CobVSolicitada` reutilizam `CobBase` de `cobrancas/comum/` com `allOf`. Os callbacks ficam ao lado das operações que os registram.

Para adicionar um modelo ou uma operação, crie o arquivo YAML no domínio e registre um único `$ref` para ele na chave pública correspondente em `spec/openapi.yaml`. Em `info.x-pix-descricao`, a ordem dos arquivos Markdown define o texto de abertura publicado no Redoc.

Guarde cada tipo compartilhado em um arquivo de `spec/base/<assunto>/`. Enums compartilhados ficam em `spec/base/enums/`. [PrestadorDoServicoDeSaque.yaml](spec/base/bancario/PrestadorDoServicoDeSaque.yaml)

Dentro de cada domínio, use `atributos/locais/` para definições próprias, `atributos/herdados/` para especializações de outros tipos e `atributos/enums/` para enums locais. Procure manter até três definições por cadeia de herança. [InicioConsultaLote.yaml](spec/cobrancas/lote/atributos/herdados/InicioConsultaLote.yaml)

Edite regras como `type`, `pattern`, `default` e `required` nos arquivos de definição. Os exemplos continuam nos arquivos que já os declaram. Cada definição tem um YAML de documentação com o mesmo nome e caminho em `spec/documentacao/`. Esse arquivo reúne os títulos, resumos e descrições da definição. [Definição de `/cob`](spec/cobrancas/imediata/paths/cob.yaml) · [Documentação de `/cob`](spec/documentacao/cobrancas/imediata/paths/cob.yaml)

Para documentar o objeto inteiro, escreva `title`, `summary` e `description` diretamente no YAML de documentação. Para um objeto interno, use `#` seguido de um ponteiro JSON. Por exemplo, `"#/post/responses/201"` identifica a resposta `201` do `POST /cob`. Parâmetros em listas usam índices a partir de zero. Ao reordenar uma lista, atualize os índices na documentação. Em nomes com `/` ou `~`, use `~1` ou `~0`, respectivamente.

Uma linha como `description: '' # @documentacao` reserva a posição do campo no contrato gerado. Edite o texto no YAML de documentação. O bundle insere o campo ali com as aspas e o estilo de quebra de linha do YAML de documentação.

```yaml
"#/post":
  summary: Criar cobrança imediata.
  description: Cria uma cobrança com o `txid` definido pelo PSP.
"#/post/responses/201":
  description: Cobrança imediata criada
```

Modelos, rotas e corpos de requisição compõem seus campos por `$ref` relativos. O bundle insere as definições sem registro no ponto de uso. Registre em `spec/openapi.yaml` os tipos que têm entrada própria em `components.schemas`. [ParametrosConsultaLote.yaml](spec/cobrancas/lote/schemas/ParametrosConsultaLote.yaml)

### Execução local (padrão)

O fluxo padrão é executar os comandos diretamente no terminal, na raiz do repositório. Use npm 10 ou superior, Git e a versão do Node.js definida em [`.node-version`](.node-version). O Docker e os workflows usam essa versão.

O [guia dos scripts](scripts/README.md) descreve os arquivos e os comandos disponíveis.

Prepare as dependências:

```bash
npm ci --ignore-scripts
```

Depois de editar `spec/`, gere o contrato, confira a montagem e gere a documentação:

```bash
npm run bundle
npm run check:bundle
npm run lint:structure
npm run build:docs
```

Inclua o `openapi.yaml` regenerado no mesmo PR das alterações em `spec/`. As dependências locais ficam em `node_modules/`, os relatórios em `reports/` e a documentação em `site/`. Essas pastas estão no `.gitignore`.

Para visualizar a documentação local, execute:

```bash
npm run preview:docs
```

Abra [http://localhost:8000](http://localhost:8000). A prévia gera a documentação diretamente de `spec/` e recarrega a página quando você salva uma alteração. Se a compilação falhar, o erro aparece no terminal e o navegador continua exibindo a última versão válida. Para encerrar, pressione `Ctrl+C`.

No VS Code, use `spec/openapi.yaml` para navegar pelas definições e abra o `openapi.yaml` da raiz no 42Crunch para visualizar o contrato completo após rodar `npm run bundle`.

O Redoc usa o mesmo gerador da publicação. Os scripts do Redoc são carregados pela CDN da Redocly. Para atualizar o `openapi.yaml` versionado, execute `npm run bundle`.

O menu segue a ordem das tags do contrato. A entrada **Endpoints** reúne as operações após **Gerenciamento de notificações de cobranças com vencimento**. O download disponibiliza o YAML original.

`check:bundle` confere se o arquivo da raiz corresponde aos módulos atuais em `spec/`.

Se preferir gerar o contrato pelo Docker, execute `./scripts/docker-tools.sh bundle`. O script usa as dependências de `package-lock.json` em um container temporário e grava o `openapi.yaml` no computador.

Para visualizar pelo Docker, execute na raiz:

```bash
./scripts/docker-tools.sh preview:docs
```

Abra [http://localhost:8000](http://localhost:8000). O container acompanha as alterações de `spec/`. O contrato em uso pela prévia fica disponível em [http://localhost:8000/openapi.yaml](http://localhost:8000/openapi.yaml).

### Editar exemplos de listas no VS Code

Os arquivos `pixResponse1.yaml`, `pixResponse2.yaml` e `pixResponse3.yaml` em `spec/pix-recebidos/examples/` descrevem exemplos individuais. A lista `getPix1.yaml` segue o formato oficial e referencia os itens por `allOf` e `$ref` em `components.examples`. Os testes de contrato conferem essas referências e registram divergências do exemplo oficial como `TODO`. [getPix1.yaml](spec/pix-recebidos/examples/getPix1.yaml)

Rode `npm run bundle` para publicar os dados completos no YAML e `npm run test:unit` para verificar os exemplos das consultas.

### Validação do contrato e pendências existentes

O [guia de testes](tests/README.md) descreve as validações de contrato e quando adicionar testes de requisição.

O quality gate verifica a estrutura, as referências e as variáveis de servidor usando `npm run lint:structure`. Em PRs, o oasdiff também compara a compatibilidade com a base. Para executar as regras adicionais do Redocly localmente:

```bash
npm run lint
```

Os dois perfis de lint emitem avisos `no-identical-paths` para os pares de rotas de gestão e de QR Code em `/cobv` e `/rec`. As chaves seguem o YAML do Bacen. A validação estrita do padrão OpenAPI rejeita os dois pares, mesmo que as URLs completas usem bases distintas. O lint adicional também verifica escopos OAuth2. A configuração em `redocly.yaml` desativa três regras relativas a propriedades obrigatórias sem definição e a exemplos nos modelos e nos corpos das mensagens.

O Redocly aplica três exceções pontuais à regra `no-undefined-server-variable` porque as URLs oficiais de QR Code usam `endpointOpcional` sem declarar a variável. [Exceções do lint](.redocly.lint-ignore.yaml)

Para executar essas regras, `npm run lint` executa diretamente o Redocly com as regras habilitadas em `redocly.yaml`, salva o relatório em `reports/lint.json` e retorna erro se elas identificarem erros no contrato. Para exibir os resultados no terminal, execute `npm run lint:full`.

Nos workflows, a opção `run_lint` é desativada por padrão. Marque **Executar lint do contrato com Redocly** na execução manual pelo GitHub para ativá-la. A estrutura e a correspondência com as fontes são verificadas em toda execução do quality gate.

Para retomar uma regra, altere sua severidade de `off` para `error` em `redocly.yaml`. Os erros identificados por ela passarão a reprovar o lint, inclusive os já existentes no contrato.

### Geração automática e publicação

`quality-gate.yml` confere o arquivo gerado, valida a estrutura e executa as demais regras de lint quando `run_lint` estiver habilitado. Nos PRs, o `oasdiff` gera um relatório de compatibilidade em português, disponível no resumo da execução e no artefato `contract-reports`. Esse relatório apoia a aprovação do gestor; mudanças de compatibilidade são revisadas conforme o versionamento e as regras da API Pix.

A comparação usa o commit exato da base do PR. Se ele não estiver no checkout, o workflow busca apenas esse commit, com profundidade 1 e sem tags.

O quality gate também gera o Redoc e confere o contrato para download nas execuções manuais e nos PRs que alteram o contrato publicado, o gerador do Redoc ou suas dependências. O resultado fica no diretório `redoc/` do artefato `contract-reports`.

A cada push na `master`, `generate-openapi.yml` gera o `openapi.yaml`, disponibiliza o artefato `openapi-contract` e grava um commit com o arquivo atualizado, quando houver diferenças. A validação estrutural é obrigatória. As demais regras são executadas quando `run_lint` estiver habilitado na execução manual. O push do contrato usa o `GITHUB_TOKEN` com permissão de escrita, sem aprovação do gestor, e é recusado se a branch remota avançar durante a execução.

A publicação fica em `publish-docs.yml`. Após uma execução de **Gerar OpenAPI** na `master` terminar com sucesso, o evento `workflow_run` inicia esse workflow separado. Ele usa o mesmo commit das ferramentas da geração e baixa o artefato `openapi-contract` daquela execução, gera o Redoc e publica na branch `gh-pages`. Uma geração que falhar ou for cancelada não publica a documentação. A página está disponível em [https://luismatheus.github.io/pix-api/](https://luismatheus.github.io/pix-api/).

O commit automático feito com `GITHUB_TOKEN` não dispara outro workflow de push. A publicação é encadeada pela conclusão da geração, evitando depender desse segundo push. [Comportamento do GITHUB_TOKEN](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow#triggering-a-workflow-from-a-workflow).

Você também pode executar **Gerar OpenAPI** manualmente na aba **Actions**, selecionando **Run workflow**. Na branch `master`, o contrato é atualizado automaticamente e a conclusão bem-sucedida também inicia o workflow separado de publicação. Nas demais branches, o contrato é disponibilizado como artefato, sem push nem publicação automática da página. Para republicar a documentação sem gerar novamente o contrato, execute **Publicar documentação Redoc** manualmente na `master`; nesse caso, ele usa o `openapi.yaml` versionado no commit selecionado.

### Releases do fork

O workflow `release.yml` publica uma release automaticamente quando uma tag `fork-v*` é enviada. O versionamento do fork é independente da versão da API Pix: uma tag como `fork-v1.0.0` não altera `info.version` no contrato nem substitui as tags herdadas do Banco Central.

Antes de criar a tag, aguarde a geração do contrato terminar e atualize sua `master` local. Para publicar uma versão estável do fork:

```bash
git switch master
git pull --ff-only origin master
git tag -a fork-v1.0.0 -m "Release 1.0.0 do fork"
git push origin fork-v1.0.0
```

Escolha uma versão nova a cada release. Para uma pré-release, use uma tag como `fork-v1.1.0-rc.1`; o workflow reconhece o sufixo e marca a release como pré-release. Tags SemVer inválidas são recusadas.

O workflow gera o contrato e exige que ele corresponda ao `openapi.yaml` versionado na tag. Em seguida, publica a especificação com os mesmos nomes de arquivo do projeto original em [Releases do fork](https://github.com/LuisMatheus/pix-api/releases).

- `spec.yaml`: cópia do `openapi.yaml` da versão publicada.
- `spec.json`: o mesmo contrato no formato JSON.
- `spec.html`: documentação Redoc, com os scripts carregados pela CDN da Redocly.
- `changelog.md`: histórico com a seção da versão publicada e o relatório do oasdiff em português.
- `SHA256SUMS`: checksums SHA256 da especificação nos três formatos e do changelog.

O oasdiff compara o contrato da tag atual com o da maior versão SemVer anterior do fork que esteja no histórico do commit publicado. Tags do Banco Central são desconsideradas. Na primeira release do fork, o contrato é registrado como base inicial; nas seguintes, o relatório identifica as alterações, ou informa que não houve mudanças no contrato.

As notas da release incluem esse relatório em português e as notas automáticas do GitHub. A release é preparada como rascunho e publicada depois do envio dos arquivos. Após a publicação, o workflow adiciona a mesma seção ao `changelog.md` da `master` em um commit automático, preservando o histórico existente. Como esse commit acontece depois da criação da tag, a nova seção está no anexo da release e na `master`; o arquivo dentro da tag permanece como estava no momento da marcação.

Se houver falha no envio dos anexos ou no commit do changelog, a execução pode ser repetida: o rascunho é retomado e a seção não é duplicada. Uma release já publicada não é sobrescrita. A gravação do changelog exige que as regras da `master` permitam o push do `github-actions[bot]`, assim como a atualização automática do contrato.

### Aprovação do gestor (opcional)

O fluxo atual de geração funciona sem etapa de aprovação. Para exigir aprovação futuramente, um administrador pode configurar a proteção da `master` no GitHub:

1. Exigir pull request e revisão dos Code Owners.
2. Exigir o check `quality-gate` concluído com sucesso e a branch atualizada.
3. Descartar aprovações quando o conteúdo revisado mudar.
4. Aplicar as regras também a administradores e impedir push direto e force push.

O `.github/CODEOWNERS` atribui contrato e automações a `@LuisMatheus`, que precisa ter acesso de escrita. Essas regras de aprovação dependem da configuração do GitHub. Ao exigi-las, a atualização automática por push direto também precisa ser revista. No GitHub Pages, mantenha a publicação pela branch `gh-pages`, pasta `/`.

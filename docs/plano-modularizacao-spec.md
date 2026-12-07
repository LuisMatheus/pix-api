# Plano de modularização da especificação da API Pix

A proposta é organizar `spec/` pelos objetos que o desenvolvedor procura, como cobrança, recorrência e devolução. Quem altera uma cobrança com vencimento deve encontrar sua rota, seus modelos e seus exemplos na mesma pasta. Quem altera uma regra comum às cobranças deve conseguir ver quais modelos dependem dela.

## O que significa atender ao aceite

A referência é o `openapi.yaml` da `master` do Bacen consultada em 4 de dezembro de 2026, no commit `3ebbd6a184519cf8a032f2747b87cce2a3d05e7f`. Fixar a revisão permite repetir a comparação mesmo que a branch avance. O arquivo declara OpenAPI `3.0.0` e API Pix `2.11.0-rc1`. [Arquivo de referência](https://github.com/bacen/pix-api/blob/3ebbd6a184519cf8a032f2747b87cce2a3d05e7f/openapi.yaml)

| Verificação | Resultado medido antes da migração |
| --- | --- |
| O bundle atual corresponde ao `openapi.yaml` do fork? | Sim. Ambos têm 418.869 bytes. |
| O bundle atual é idêntico ao do Bacen? | Não. O oficial tem 408.924 bytes. A primeira diferença está na linha 4, nas aspas de `info.version`. Há diferenças de conteúdo também. |
| O oficial passa nas regras `struct` e `no-unresolved-refs` do Redocly 2.82.0? | Sim. A estrutura é reconhecida e as referências OpenAPI são resolvidas. |
| O oficial passa no perfil `spec` do mesmo Redocly? | Não. Há duas colisões de rotas e três usos da variável de servidor `endpointOpcional` sem declaração. |
| O oficial passa nas regras atuais deste projeto? | Não. Em `PUT /webhookcobv`, a operação exige `webhookcobV.write` e o esquema OAuth2 declara `webhookcobv.write`. |

**A fidelidade byte a byte é viável. A validade integral exige uma correção na referência oficial.** Por exemplo, `/cobv/{txid}` e `/cobv/{pixUrlAccessToken}` têm a mesma forma. O mesmo ocorre com `/rec/{idRec}` e `/rec/{recUrlAccessToken}`. A OpenAPI 3.0.0 proíbe esse caso. Proponho comprovar a fidelidade e a resolução dos módulos nesta revisão e manter o aceite de conformidade integral em aberto até existir uma revisão oficial que satisfaça os dois critérios. [Regra de caminhos na OpenAPI 3.0.0](https://spec.openapis.org/oas/v3.0.0.html#paths-object)

## Como organizar os arquivos

Hoje há 19 pastas numeradas, além de `compartilhado/`. A ordem dessas pastas acompanha a apresentação do manual. Na estrutura proposta, o índice `spec/openapi.yaml` continua definindo a ordem pública das rotas, tags e componentes. A localização de cada arquivo passa a indicar quem é responsável por ele.

```text
spec/
  openapi.yaml
  documentacao/
  comum/
    identificacao/
    paginacao/
    erros/
    seguranca/
  tributos/
  cobrancas/
    comum/
      schemas/CobBase.yaml
    imediata/
      schemas/CobSolicitada.yaml
    vencimento/
      paths/cobv-txid.yaml
      schemas/CobVSolicitada.yaml
      examples/
    recorrente/
    lote/
  recorrencias/
    identidade/
    solicitacoes/
  locations/
    cobranca/
    recorrencia/
  pix-recebidos/
    devolucoes/
  webhooks/
    pix/
    recorrencia/
    cobranca-imediata/
    cobranca-vencimento/
    cobranca-recorrente/
```

Cada domínio ganha `paths/`, `schemas/`, `requestBodies/`, `responses/`, `parameters/` ou `examples/` conforme precisar. Por exemplo, a rota de criação de uma CobV e seu exemplo ficam em `cobrancas/vencimento/`. A configuração de uma URL de cobrança fica em `locations/cobranca/`. Já a operação que devolve o payload da cobrança usa o modelo de cobrança e fica com a respectiva modalidade.

**Exemplo de composição.** `CobSolicitada` e `CobVSolicitada` já reutilizam `CobBase` por meio de `allOf`. A cobrança com vencimento exige `devedor` e usa `CobVValor`. A imediata pode omitir `devedor` e usa `CobValor`. Colocar a base em `cobrancas/comum/` torna essa relação visível e preserva as diferenças de cada operação. O mesmo critério vale para campos com nomes parecidos, como `valor`. Eles só devem compartilhar um modelo quando tiverem o mesmo significado e as mesmas restrições. [Modelos de cobrança no contrato oficial](https://github.com/bacen/pix-api/blob/3ebbd6a184519cf8a032f2747b87cce2a3d05e7f/openapi.yaml#L8178-L8296)

Um modelo reutilizado mantém um único arquivo e um nome público estável. Por exemplo, `RecId` pertence a `recorrencias/identidade/`. Solicitações e locations de recorrência podem referenciá-lo diretamente. Novas pastas organizam a autoria. Introduzir um novo `allOf`, mudar a ordem de um `oneOf` ou criar um componente público adicional já seria uma alteração no contrato publicado.

## Como gerar o YAML idêntico

O Redocly atual lê os arquivos e escreve novamente o documento inteiro. Mesmo com modelos equivalentes, isso muda aspas, espaços e ordem de chaves. Além disso, um decorador do fork expande exemplos como `getPix1`. O oficial mantém um objeto com `allOf` e `$ref` dentro dos dados desse exemplo. Essas diferenças precisam ser tratadas na fonte. [Exemplo oficial](https://github.com/bacen/pix-api/blob/3ebbd6a184519cf8a032f2747b87cce2a3d05e7f/openapi.yaml#L4716-L4736)

Proponho um montador pequeno em Node.js para a saída YAML. O Redocly continua responsável pela validação e pelo Redoc.

1. **Na importação da revisão oficial**, localizar os limites de cada rota e componente com um analisador de YAML que exponha a posição dos nós no texto. Extrair os trechos com suas aspas, comentários, espaços, quebras de linha e ordem. O índice mantém as chaves públicas e as referências relativas aos módulos.
2. **Na edição**, abrir `spec/openapi.yaml` no VS Code e navegar por referências relativas normais. Por exemplo, o schema em `cobrancas/vencimento/schemas/` pode apontar para `../../comum/schemas/CobBase.yaml`. O índice associa esse arquivo à chave pública `#/components/schemas/CobBase`.
3. **No bundle**, percorrer o índice em ordem, inserir cada trecho no seu lugar e traduzir referências entre arquivos para os ponteiros públicos. Preservar os demais bytes, inclusive o conteúdo dos blocos Markdown. Tratar os dados de `example` e de `Example.value` como dados literais. O montador deve falhar se faltar um arquivo ou se dois módulos reivindicarem a mesma chave.
4. **Na comparação**, usar o arquivo do Bacen apenas como referência externa de teste. O bundle deve funcionar offline, partindo somente das fontes e das dependências instaladas, inclusive quando ainda não existe um `openapi.yaml` na raiz.

**Piloto realizado.** Em uma cópia de trabalho isolada, extraí `CobBase` e `CobBaseCopiaCola` para arquivos YAML com uma referência relativa entre eles. O Redocly resolveu os módulos. Duas montagens reproduziram os 408.924 bytes oficiais. Ao alterar `chave.maxLength` de 77 para 78 no fragmento, apenas esse valor mudou na saída. O piloto cobre esses dois modelos. A implementação completa ainda precisa cobrir rotas, callbacks, exemplos, corpos de requisição e descrições.

## Ordem de implementação

| Etapa | Trabalho | Como verificar |
| --- | --- | --- |
| 1. Reconciliar o fork | Listar as diferenças de conteúdo em relação à revisão fixada e registrar quais correções do fork sairiam do artefato, incluindo exemplos expandidos, o escopo OAuth2 e o campo obrigatório de `RecNotification`. | Cada diferença tem origem identificada e uma decisão explícita antes de substituir a saída publicada. |
| 2. Construir a primeira versão fiel | Importar todos os trechos oficiais, implementar o montador e expô-lo por `npm run bundle`. Começar com o índice completo antes de mover famílias inteiras. | O primeiro bundle completo já passa no `cmp`. Uma cópia de teste sem o arquivo gerado na raiz também passa. |
| 3. Mover um domínio por vez | Começar por cobranças imediatas e com vencimento. Seguir com Pix e devoluções, recorrências e solicitações, CobR, lotes, locations e webhooks. Mover textos e componentes comuns com seus consumidores. | A cada mudança, refazer o bundle, conferir as referências e repetir o `cmp`. Abrir um consumidor no 42Crunch e seguir o `$ref` até o arquivo movido. |
| 4. Unificar os consumidores | Fazer `check:bundle`, prévia, testes, Docker e workflows consumirem a mesma montagem. A release deve derivar `spec.json` e `spec.html` do YAML aceito. Rever os caminhos em `redocly.yaml` e o papel dos dois decoradores atuais. | Editar um fragmento e observar a prévia atualizar. Gerar os três artefatos de release e verificar o conteúdo. Rodar o bundle duas vezes e comparar os bytes. |
| 5. Fechar o aceite | Rodar a comparação independente e as verificações estruturais. Rodar também o perfil `spec` e as regras do projeto sobre o arquivo oficial e o gerado. | Registrar o SHA-256, o resultado do `cmp` e os diagnósticos de cada perfil. Qualquer divergência de bytes reprova a fidelidade. |

## Como repetir a comparação

Na raiz do projeto, com as dependências instaladas, estes comandos comparam o resultado do fluxo normal com a revisão oficial. A etapa `cmp` deve terminar com código zero.

```sh
set -eu
revisao=3ebbd6a184519cf8a032f2747b87cce2a3d05e7f
esperado=cf191845044a5edd38c00b0e099924e8daceacfe53502abaa6a5b238bed41eb4
referencia=reports/aceite-spec/bacen.yaml
mkdir -p reports/aceite-spec
curl -fsSL "https://raw.githubusercontent.com/bacen/pix-api/$revisao/openapi.yaml" -o "$referencia"
printf '%s  %s\n' "$esperado" "$referencia" | sha256sum --check -
npm run bundle
cmp "$referencia" openapi.yaml
npm run lint:structure
sha256sum openapi.yaml
```

O download faz parte da conferência inicial e pode ser reutilizado nas repetições desse teste. Para adotar uma nova revisão do Bacen, atualizar o commit e o hash juntos e repetir a análise das diferenças.

## Resultado da implementação

Em 7 de dezembro de 2026, a `master` do Bacen continuava no commit de referência. A migração distribuiu 31 rotas e 289 componentes em 320 arquivos YAML, com as três seções de abertura em Markdown.

- O bundle local e o Docker reproduziram os 408.924 bytes oficiais. Duas execuções numa cópia iniciada sem `openapi.yaml` na raiz produziram o mesmo resultado. O oasdiff também retornou que não havia mudanças em relação ao Bacen.
- A prévia abriu o contrato oficial e recompilou após uma alteração em `CobBase.yaml`. Os artefatos `spec.yaml`, `spec.json` e `spec.html` foram gerados e verificados localmente.
- A validação de estrutura e de referências do artefato passou. Ao conferir os arquivos de autoria, o Redocly apontou dois erros de resolução em dados de exemplo de webhooks que contêm `$ref` literal no original. A navegação na extensão 42Crunch fica para conferência no VS Code.
- Em relação ao fork anterior, a reprodução exata traz de volta as barras em padrões de CPF, a grafia `webhookcobV.write`, a entrada `atualizacao"` em `RecNotification.required` e os `$ref` literais em exemplos. O relatório local do oasdiff registra as mudanças que a ferramenta identifica. O perfil `spec` do Redocly e as regras adicionais do projeto continuam a apontar as inconsistências da revisão oficial.

# Como reutilizar o formato de valor na API Pix

O Pix recebido informa `"valor": "12.30"`. Uma cobrança pode informar `"valor": {"original": "12.30"}`. Nos dois casos, o texto `"12.30"` usa a mesma regra. No segundo, a regra se aplica a `original` dentro do objeto. Esse é o critério para decidir onde usar [ValorDecimal](../spec/comum/valores/schemas/ValorDecimal.yaml).

## Como reproduzir a extração a partir da versão anterior

1. Parta da revisão `c81afdb` em uma branch de trabalho. Guarde o contrato para a comparação com `mkdir -p reports` e `git show c81afdb:openapi.yaml > reports/antes-valor.yaml`.
2. Procure `rg -n 'pattern:.*1,10' spec --glob '**/schemas/*.yaml'`. Confira o tipo e a expressão de cada resultado. O nome do campo sozinho deixaria de fora `original`, `final` e outros decimais.
3. Crie `spec/comum/valores/schemas/ValorDecimal.yaml` com estas duas linhas:

   ```yaml
   type: string
   pattern: '\d{1,10}\.\d{2}'
   ```

4. Em `spec/openapi.yaml`, dentro de `components.schemas`, registre `ValorDecimal` com `$ref: "comum/valores/schemas/ValorDecimal.yaml"`. Aplique o procedimento abaixo a cada propriedade encontrada e compare o resultado com a tabela de contagens. Se um teste consultava `properties.valor.pattern`, faça-o resolver a referência para ler o padrão no componente.

## Como editar ou adicionar um campo

1. **Encontre a propriedade em `spec/`.** Abra o arquivo do modelo e localize o campo sob `properties`. Confira o tipo e o `pattern` atuais. Se o campo reúne subcampos, examine cada um individualmente. Se você está criando um modelo, confira também os exemplos de JSON do domínio.
2. **Compare a regra com a base.** `ValorDecimal` contém `type: string` e o padrão `\d{1,10}\.\d{2}`. Por exemplo, `"12.30"` corresponde ao padrão e `"12,30"` não. A expressão original procura um trecho dentro do texto. Adicionar `^` e `$` passaria a exigir que o texto inteiro correspondesse ao padrão e alteraria a validação dos 39 campos.
3. **Referencie a base no arquivo do modelo.** Substitua o `type` e o `pattern` repetidos por um `allOf` com o `$ref` relativo àquele arquivo. Mantenha ali o título, a descrição e qualquer regra específica. O nome da propriedade e a lista `required` do objeto continuam onde estão. Veja a declaração real em [Pix.yaml](../spec/pix-recebidos/schemas/Pix.yaml).

   ```yaml
   valor:
     allOf:
       - $ref: "../../comum/valores/schemas/ValorDecimal.yaml"
     title: "Valor do Pix."
     description: "Valor do Pix."
   ```

   Na OpenAPI 3.0, `allOf` permite combinar a regra referenciada com os dados locais. Um `$ref` direto com `description` ao lado pode fazer a ferramenta ignorar a descrição. A unidade e a fórmula de cálculo pertencem ao campo que as usa. Por exemplo, a modalidade determina se `valorPerc` representa um valor fixo ou percentual. [CobVValor.yaml](../spec/cobrancas/vencimento/schemas/CobVValor.yaml)

4. **Confira o índice.** `ValorDecimal` já está registrado em `components.schemas` no [índice de fontes](../spec/openapi.yaml). Ao extrair outro componente, crie o arquivo e registre-o uma vez. O montador usa esse índice para converter os caminhos relativos em referências como `#/components/schemas/ValorDecimal`.
5. **Gere e confira os resultados.** Na primeira execução, use Node.js 22 e instale as dependências com `npm ci --ignore-scripts`. Na raiz do repositório, execute o bloco abaixo. O primeiro comando atualiza o `openapi.yaml` versionado. O segundo confirma que ele corresponde às fontes. Os dois seguintes validam referências, estrutura e regras ativas do projeto. Por último, os testes exercitam os exemplos e o Redoc gera o HTML de cada perfil.

   ```bash
   npm run bundle
   npm run check:bundle
   npm run lint:structure
   npm run lint:full
   npm test
   for perfil in endpoints por-assunto jornadas; do
     PIX_DOCS_PERFIL="$perfil" npm run build:docs -- openapi.yaml "reports/redoc-$perfil" || exit 1
     cmp openapi.yaml "reports/redoc-$perfil/openapi.yaml" || exit 1
   done
   ```

   Abra `reports/redoc-endpoints/index.html`, procure **Consultar Pix** e expanda a resposta de sucesso. Confira se `valor` e `valorLiquido` exibem as respectivas descrições. Em uma cobrança com vencimento, expanda o objeto `valor` para consultar `original`. Para revisar a mudança, confira no diff tanto os módulos de `spec/` quanto o `openapi.yaml` gerado.

## Onde a regra é usada

São **39 declarações em 22 arquivos de modelos**. A contagem considera cada definição de propriedade uma vez. Um mesmo modelo pode aparecer em várias operações. Para listar cada uso com sua linha no código, execute `rg -n 'ValorDecimal\.yaml' spec --glob '**/schemas/*.yaml'`.

| Nome no JSON | Declarações |
| --- | ---: |
| `valor` | 18 |
| `original` | 6 |
| `valorPerc` | 5 |
| `valorLiquido` | 2 |
| `multa`, `juros`, `abatimento`, `desconto`, `final`, `valorRec`, `valorMinimoRecebedor`, `valorLiquidoEstimado` | 1 cada |

Ao procurar apenas pelo nome `valor`, aparecem 31 propriedades. Além dos 18 decimais, há 11 objetos, como o que organiza os dados da recorrência, e dois campos de texto livre. Estes últimos guardam a informação adicional da cobrança e o conteúdo que causou uma violação. Aplicar o padrão decimal a esses textos rejeitaria conteúdo previsto pela API. [Recorrência](../spec/recorrencias/schemas/RecBase.yaml) · [Informação adicional](../spec/cobrancas/comum/schemas/CobBase.yaml) · [Violação](../spec/comum/erros/schemas/Violacao.yaml)

## Outros campos já compartilhados

As contagens abaixo consideram propriedades declaradas nos modelos, inclusive dentro de objetos e listas. Exemplos, parâmetros de operação e referências que reutilizam um modelo já contado ficam fora.

| Campo | Usos nos modelos | Definição compartilhada |
| --- | ---: | --- |
| `convenio` | 7 | Texto de até 60 caracteres. [Convenio](../spec/recorrencias/schemas/Convenio.yaml) |
| `prestadorDoServicoDeSaque` | 6 | ISPB do facilitador, com oito letras maiúsculas ou dígitos. [PrestadorDoServicoDeSaque](../spec/comum/identificacao/schemas/PrestadorDoServicoDeSaque.yaml) |
| `documentoFiscal` | 5 | Objeto de tributo com a propriedade obrigatória `chaveDeAcesso`. [DocumentoFiscal](../spec/tributos/schemas/DocumentoFiscal.yaml) |

Para reproduzir essa extração, parta de `e6a2b52`. Compare o bloco inteiro de cada campo com as demais ocorrências. Copie uma das definições idênticas para o arquivo compartilhado e registre-o em `components.schemas`. Substitua cada bloco por um `$ref` direto, como em [TributoCompleto](../spec/tributos/schemas/TributoCompleto.yaml). Use `allOf` quando precisar manter anotações ou regras locais. Os parâmetros de consulta `convenio` continuam com a descrição específica de filtro.

Ao comparar os contratos, resolva as 18 novas referências e retire os três componentes recém-registrados da cópia usada na comparação. O documento expandido deve ter o mesmo conteúdo de `e6a2b52:openapi.yaml`.

## Candidatos para uma próxima extração

| Candidato | Declarações | O que compartilhar |
| --- | ---: | --- |
| `webhookUrl` | 10 | Compartilhar `type: string` e `format: uri`. Há quatro versões da declaração completa, com diferenças nos textos e exemplos. [WebhookSolicitado](../spec/webhooks/pix/schemas/WebhookSolicitado.yaml) |
| `inicio` e `fim` | 8 de cada | Todos usam `string` com `format: date-time`. O projeto já possui modelos de início e fim que descrevem filtros pela data de criação. Confira se esse significado se aplica a cada consulta antes de reutilizar a descrição. [Inicio](../spec/comum/consulta/schemas/Inicio.yaml) · [Fim](../spec/comum/consulta/schemas/Fim.yaml) · [Consulta de Pix](../spec/pix-recebidos/schemas/ParametrosConsultaPix.yaml) |

## O que foi conferido nesta branch

Na comparação com a revisão `c81afdb`, substituir a referência de volta pela definição de `ValorDecimal` reproduziu exatamente o esquema anterior de cada um dos 39 campos, inclusive as descrições. As 39 propriedades também aceitaram e rejeitaram os mesmos dados em 429 comparações. O `oasdiff` pode mostrar a remoção do `pattern` local e a inclusão de `allOf` ao comparar essas revisões. A regra que ele mostra como removida do campo está no componente referenciado.

Para validar o contrato em arquivo único, também foram corrigidos problemas da revisão inicial:

| Ajuste | Efeito para quem usa a API |
| --- | --- |
| Duas rotas de gestão passaram a incluir `/api` na chave de `paths`. Seus servidores de produção e homologação passaram a conter apenas a origem. | Por exemplo, `https://pix.example.com/api/cobv/{txid}` continua com o mesmo endereço. Um leitor de YAML ou gerador de SDK deve usar as novas chaves `/api/cobv/{txid}` e `/api/rec/{idRec}` e respeitar os servidores definidos nelas. Os dois pares de rotas ficaram distintos das rotas públicas de QR. |
| Os três servidores públicos de QR passaram a declarar a variável `endpointOpcional`. | O prefixo padrão é vazio. Quem usa um prefixo como `qr/v2` pode continuar enviando o mesmo valor. |
| O escopo de `PUT /webhookcobv` passou a usar a grafia registrada no OAuth2. | Use `webhookcobv.write` com o `v` minúsculo ao solicitar o escopo. |
| A lista de campos obrigatórios de `RecNotification` passou a usar `atualizacao`. O exemplo e o valor padrão de `expiracao` passaram a ser inteiros. | O nome obrigatório coincide com o campo do JSON e a expiração segue expressa em segundos. |
| O modelo `CobVGerada` passou a declarar `location`, que já era obrigatório. | A declaração documenta o campo e preserva os tipos aceitos anteriormente. O objeto `loc` continua disponível. |

O contrato gerado passou pelo Redocly com o perfil `spec` e pelo `openapi-spec-validator`. A comparação das rotas cobriu 57 operações e 5 callbacks. Nos três perfis do Redoc, a verificação conferiu as operações, os esquemas e as tags do HTML, além da igualdade byte a byte do YAML oferecido para download.

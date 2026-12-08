# Scripts da API Pix

Execute os comandos na raiz do repositório. Para o fluxo local, use Node.js 22 e instale as dependências com `npm ci --ignore-scripts`.

| Arquivo | Comando ou uso | Função |
| --- | --- | --- |
| [bundle.mjs](bundle.mjs) | `npm run bundle` | Monta o `openapi.yaml`, converte as referências dos módulos registrados e insere no ponto de uso os tipos de `spec/tipos/` sem registro. |
| [check-bundle.mjs](check-bundle.mjs) | `npm run check:bundle` | Compara a montagem com o `openapi.yaml` versionado, byte a byte. |
| [build-docs.mjs](build-docs.mjs) | `npm run build:docs` | Gera `site/index.html` e copia o contrato para download em `site/openapi.yaml`. |
| [preview-docs.mjs](preview-docs.mjs) | `npm run preview:docs` | Serve o Redoc localmente e recompila quando algum arquivo em `spec/` muda. |
| [navegacao-redoc.mjs](navegacao-redoc.mjs) | Usado pelo build do Redoc | Aplica os perfis definidos no [mapa de navegação](../spec/redoc/navegacao.yaml) ao HTML. |
| [docker-tools.sh](docker-tools.sh) | `./scripts/docker-tools.sh --help` | Executa geração, prévia, changelog, lint ou testes em um container temporário. |
| [changelog.mjs](changelog.mjs) | `./scripts/docker-tools.sh changelog` | Monta o contrato atual e imprime o relatório do oasdiff. |
| [release-changelog.mjs](release-changelog.mjs) | [Workflow de release](../.github/workflows/release.yml) | Valida a tag do fork, compara o contrato com o da versão anterior via oasdiff e prepara as notas e o changelog. |

## Visualizar a documentação

```bash
npm run preview:docs
PIX_DOCS_PERFIL=jornadas npm run build:docs
```

A prévia fica em [http://localhost:8000](http://localhost:8000). Encerre com `Ctrl+C`. O perfil padrão é `endpoints`. Use `PIX_DOCS_PERFIL` para escolher `jornadas` ou `por-assunto`. O YAML disponibilizado para download é o contrato completo, com as tags originais.

Com Docker, execute `./scripts/docker-tools.sh preview:docs` para abrir a mesma prévia. O container fica em execução até você interromper o comando.

## Ver alterações do contrato

```bash
./scripts/docker-tools.sh changelog
./scripts/docker-tools.sh changelog --watch
```

Os comandos comparam o contrato montado a partir de `spec/` com o `openapi.yaml` do commit `HEAD` no momento em que o comando começa. Edite as fontes e consulte o resultado direto no terminal, mesmo antes de rodar o bundle.

Com `--watch`, o container permanece ativo, recalcula a comparação ao salvar alterações em `spec/` e imprime quando o relatório muda. Encerre com `Ctrl+C`. Reinicie o comando para usar um novo commit como base. O histórico de releases em `changelog.md` é atualizado pelo workflow de release.

Consulte também o [guia de testes](../tests/README.md).

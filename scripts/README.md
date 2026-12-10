# Scripts da API Pix

Execute os comandos na raiz do repositório. Para o fluxo local, use a versão do Node.js em [`.node-version`](../.node-version) e instale as dependências com `npm ci --ignore-scripts`.

| Arquivo | Comando ou uso | Função |
| --- | --- | --- |
| [bundle.mjs](bundle.mjs) | `npm run bundle` | Monta o `openapi.yaml`, resolve referências e reúne títulos, resumos e descrições Markdown a partir dos catálogos em `spec/documentacao/`. |
| [check-bundle.mjs](check-bundle.mjs) | `npm run check:bundle` | Compara a montagem com o `openapi.yaml` versionado, byte a byte. |
| [build-docs.mjs](build-docs.mjs) | `npm run build:docs` | Gera `site/index.html` e copia o contrato para download em `site/openapi.yaml`. |
| [preview-docs.mjs](preview-docs.mjs) | `npm run preview:docs` | Serve o Redoc localmente e recompila quando algum arquivo em `spec/` muda. |
| [indice-endpoints.mjs](indice-endpoints.mjs) | Usado pelo build do Redoc | Gera o índice de endpoints a partir do contrato. |
| [docker-tools.sh](docker-tools.sh) | `./scripts/docker-tools.sh --help` | Executa geração, prévia, changelog, lint ou testes em um container temporário. |
| [changelog.mjs](changelog.mjs) | `./scripts/docker-tools.sh changelog` | Monta o contrato atual e imprime o relatório do oasdiff. |
| [oasdiff.mjs](oasdiff.mjs) | `node scripts/oasdiff.mjs <base.yaml> <atual.yaml>` | Baixa e verifica o binário Linux do oasdiff e compara os dois contratos com as mesmas opções usadas no quality gate e na release. |
| [release-changelog.mjs](release-changelog.mjs) | [Workflow de release](../.github/workflows/release.yml) | Valida a tag do fork, compara o contrato com o da versão anterior via oasdiff e prepara as notas e o changelog. |

## Visualizar a documentação

```bash
npm run preview:docs
npm run build:docs
```

A prévia fica em [http://localhost:8000](http://localhost:8000). Encerre com `Ctrl+C`. O menu segue a ordem das tags do contrato e inclui o índice **Endpoints**. O download disponibiliza o YAML original.

Com Docker, execute `./scripts/docker-tools.sh preview:docs` para abrir a mesma prévia. O container fica em execução até você interromper o comando.

## Ver alterações do contrato

```bash
./scripts/docker-tools.sh changelog
./scripts/docker-tools.sh changelog --watch
```

Os comandos comparam o contrato montado a partir de `spec/` com o `openapi.yaml` do commit `HEAD` no momento em que o comando começa. Edite as fontes e consulte o resultado direto no terminal, mesmo antes de rodar o bundle.

Com `--watch`, o container permanece ativo, recalcula a comparação ao salvar alterações em `spec/` e imprime quando o relatório muda. Encerre com `Ctrl+C`. Reinicie o comando para usar um novo commit como base. O histórico de releases em `changelog.md` é atualizado pelo workflow de release.

Consulte também o [guia de testes](../tests/README.md).

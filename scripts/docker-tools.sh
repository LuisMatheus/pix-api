#!/bin/sh
set -eu

if [ "$#" -eq 1 ] && { [ "$1" = "-h" ] || [ "$1" = "--help" ]; }; then
    cat <<EOF
Uso: $0 <comando>

Executa ferramentas do contrato em um container Docker temporário.

Comandos:
  bundle        Gera o openapi.yaml da raiz a partir dos arquivos em spec/.
  check:bundle  Confere se o openapi.yaml corresponde às fontes em spec/.
  changelog [--watch]
                Compara spec/ com o openapi.yaml do último commit e imprime o relatório.
                Com --watch, repete a comparação quando spec/ muda.
  preview:docs  Serve o Redoc em http://localhost:8000 e acompanha spec/.
  lint          Valida as regras ativas e gera um relatório JSON no container.
  lint:full     Exibe no terminal os resultados das regras ativas.
  lint:structure  Confere a estrutura e as referências do contrato.
  test          Executa os testes unitários e de requisição.
  test:unit     Valida os exemplos do contrato e testa regras de CPF e Pix.
  test:request  Testa o transporte HTTP dos exemplos de operações e callbacks.
  -h, --help    Mostra esta ajuda.

Exemplos:
  $0 bundle
  $0 changelog
  $0 changelog --watch
  $0 preview:docs
  $0 lint:full
  $0 test
  PIX_EXEMPLOS_ESTRITOS=1 $0 test:unit

Requisitos: Docker e acesso à imagem Node.js e ao registro npm.
O comando bundle grava o arquivo openapi.yaml na raiz do projeto.
A prévia gera a página dentro do container. Encerre com Ctrl+C.
O relatório JSON de lint é removido junto com o container.
O changelog requer Git no host e acesso ao GitHub para baixar o oasdiff.
PIX_EXEMPLOS_ESTRITOS=1 faz divergências de schema reprovarem os testes unitários.
EOF
    exit 0
fi

command=${1-}
mode=${2-}
if [ "$#" -ne 1 ] && ! { [ "$#" -eq 2 ] && [ "$command" = changelog ] && [ "$mode" = --watch ]; }; then
    echo "Uso: $0 <comando>. Consulte $0 --help." >&2
    exit 2
fi

case "$command" in
    bundle|check:bundle|changelog|preview:docs|lint|lint:full|lint:structure|test|test:unit|test:request) ;;
    *) echo "Comando de contrato desconhecido: $command" >&2; exit 2 ;;
esac

project_dir=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
node_version=$(cat "$project_dir/.node-version")
if [ "$command" = preview:docs ]; then
    set -- --init --publish 127.0.0.1:8000:8000 --env PIX_DOCS_HOST=0.0.0.0
elif [ "$command" = bundle ]; then
    mkdir -p "$project_dir/reports"
    output_dir=$(mktemp -d "$project_dir/reports/bundle-docker.XXXXXX")
    trap 'rm -rf -- "$output_dir"' EXIT
    set -- --mount "type=bind,source=$output_dir,target=/output"
elif [ "$command" = changelog ]; then
    mkdir -p "$project_dir/reports"
    base_dir=$(mktemp -d "$project_dir/reports/changelog-docker.XXXXXX")
    trap 'rm -rf -- "$base_dir"' EXIT
    git -C "$project_dir" show HEAD:openapi.yaml > "$base_dir/base.yaml"
    set -- --init --mount "type=bind,source=$base_dir/base.yaml,target=/base-openapi.yaml,readonly"
else
    set --
fi

docker run --rm "$@" \
    --user "$(id -u):$(id -g)" \
    --env npm_config_cache=/tmp/npm-cache \
    --env PIX_EXEMPLOS_ESTRITOS \
    --mount "type=bind,source=$project_dir,target=/input,readonly" \
    --workdir /tmp \
    "node:${node_version}-bookworm-slim" \
    sh -eu -c '
        tools_dir=$(mktemp -d /tmp/pix-api-tools.XXXXXX)
        cd "$tools_dir"
        cp /input/package.json /input/package-lock.json /input/redocly*.yaml .
        cp /input/.redocly.lint-ignore.yaml .
        cp -R /input/scripts /input/tests .
        ln -s /input/spec spec
        npm ci --ignore-scripts --no-audit --no-fund >&2
        if [ "$1" = preview:docs ]; then
            exec node scripts/preview-docs.mjs
        fi
        if [ "$1" = bundle ]; then
            exec npm run bundle -- /output/openapi.yaml
        fi
        if [ "$1" = changelog ]; then
            exec node scripts/changelog.mjs /base-openapi.yaml "$2"
        fi
        ln -s /input/openapi.yaml openapi.yaml
        exec npm run "$1"
    ' sh "$command" "$mode"

if [ "$command" = bundle ]; then
    mv -- "$output_dir/openapi.yaml" "$project_dir/openapi.yaml"
fi

Endpoint utilizado para criar ou alterar um lote de cobranças com vencimento.

Para o caso de uso de alteração de cobranças, o array a ser atribuído na requisicão
deve ser composto pelas exatas requisições de criação de cobranças que
constaram no array atribuído na requisição originária.

Não se pode utilizar este endpoint para _alterar_ um lote de cobranças com vencimento
agregando ou removendo cobranças já existentes dentro do conjunto de cobranças
criadas na requisição originária do lote.

Em outras palavras, se originalmente criou-se um lote, por exemplo, com as cobranças
[`a`, `b` e `c`], não se pode _alterar_ esse conjunto de cobranças original que o
lote representa para [`a`, `b`, `c`, `d`], ou para [`a`, `b`].
Por outro lado, pode-se alterar, _em lote_ as cobranças [`a`, `b`, `c`],
conforme originalmente constam na requisição originária do lote.

Uma solicitação de __criação__ de cobrança com status "EM_PROCESSAMENTO" ou "NEGADA"
está associada a uma cobrança não _existe_ de fato, portanto não será
listada em `GET /cobv` ou `GET /cobv/{txid}`.

Uma cobrança, uma vez criada via `PUT /cobv/{txid}`,
não pode ser associada a um lote posteriormente.

Uma cobrança, uma vez criada via `PUT /lotecobv/{id}`,
não pode ser associada a um novo lote posteriormente.
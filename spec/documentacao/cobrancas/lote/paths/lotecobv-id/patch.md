Endpoint utilizado para revisar cobranças específicas dentro de um lote de cobranças com vencimento. 

A diferença deste endpoint para o endpoint PUT correlato é que este endpoint admite um array
`cobsv` com menos solicitações de criação ou alteração de cobranças do que o array atribuído na requisição originária do lote.

Não se pode, entretanto, utilizar esse endpoint para agregar ou remover solicitações de
alteração ou criação de cobranças conforme constam na requisição originária do lote.
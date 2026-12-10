Endpoint utilizado para desvincular uma cobrança de uma location.

Se executado com sucesso, a entidade `loc` não apresentará mais um txid,
se apresentava anteriormente à chamada. Adicionalmente, a entidade `cob` ou `cobv` associada ao
txid desvinculado também passará a não mais apresentar um _location_. Esta operação
não altera o `status` da `cob` ou `cobv` em questão.

Estado do registro da cobrança com vencimento. Não se confunde com o estado da cobrança em si, ou seja, não guarda relação com o fato de a cobrança encontrar-se vencida ou expirada, por exemplo.

Os status são assim definidos:
- `ATIVA`: indica que o registro se refere a uma cobrança que foi gerada mas ainda não foi paga nem removida;
- `CONCLUIDA`: indica que o registro se refere a uma cobrança que já foi paga e, por conseguinte, não pode acolher outro pagamento;
- `CONCLUIDA_POR_OUTRO_ARRANJO`: indica que o registro se refere a uma cobrança que já foi paga pelo arranjo de boletos e, por conseguinte, não pode acolher outro pagamento;
- `REMOVIDA_PELO_USUARIO_RECEBEDOR`: indica que o usuário recebedor solicitou a remoção do registro da cobrança;
- `REMOVIDA_PELO_PSP`: indica que o PSP Recebedor solicitou a remoção do registro da cobrança; e
- `REMOVIDA_PELO_PSP_BOLETO`: indica que o PSP Recebedor solicitou a remoção do registro de cobrança, porque o pagamento é possível apenas por boleto.

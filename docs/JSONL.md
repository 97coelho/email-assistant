# Capturas JSONL — esquema 1

UTF-8, um objeto por linha, quebra final de linha. O arquivo representa todas as capturas originais atualmente na coleção; não inclui arquivos binários nem a fila. Limite de importação: 101 MiB; limite dos registros internos: 100 MiB / 1.000 capturas (sem parada em 50 fontes na 0.7.0). A ordem das linhas é a ordem das capturas e é preservada na restauração.

| Campo | Conteúdo |
|---|---|
| `schema_version` | Número `1` |
| `id` | UUID para leitura de e-mail; `attachment-` + SHA-256 para anexo |
| `kind` | `email` ou `attachment` |
| `title` | Título observado ou nome do arquivo |
| `texto_original` | Texto exato retornado pelo extrator, até 500 mil caracteres; não equivale ao MIME original |
| `texto_pesquisavel` | Texto derivado pela limpeza documentada |
| `cleaning` | `version` e `removed`: lista de `{start, end, text, rule}`; índices UTF-16 no texto original, fim exclusivo |
| `sourceUrl` | URL observada ou `null`; não é um identificador estável da mensagem |
| `query` | Pesquisa observada ou `null` |
| `capturedAt` | Horário de coleta, não data de envio |
| `scope` | Limitações da leitura e vínculo informado pelo usuário |
| `textHash` | SHA-256 hexadecimal do texto original em UTF-8 |
| `parentId` | ID da captura de e-mail escolhida para o anexo, ou `null` |
| `fileName`, `fileHash` | Nome e SHA-256 dos bytes do arquivo, ou `null` |
| `containedIn` | ID da captura representante na apresentação consolidada, ou `null` |

Não há remetente/data de envio confiáveis nesta versão. Uma captura pode incluir histórico de conversa. Relações `containedIn` são recalculadas ao importar, usando contenção integral com normalização de espaços, sem comparação semântica. `parentId` mantém o vínculo explicitamente informado; a origem pode estar ausente se foi removida da coleção.

IDs de e-mail identificam uma leitura: coletar novamente cria outra captura e preserva seu horário/origem. Reimportar o mesmo JSONL preserva IDs e não duplica. O ID de anexo usa SHA-256 do JSON compacto `[parentId, title, fileHash, textHash]`, com `null` para desconhecidos. Reimportar o mesmo arquivo com o mesmo vínculo preserva a primeira captura; mudar vínculo, nome, arquivo ou texto cria identidade diferente.

A importação valida hash, texto pesquisável e registro da limpeza da versão conhecida; esquema ou regra desconhecidos são recusados. IDs repetidos com conteúdo diferente também são recusados. Os hashes verificam consistência, não autenticidade. A importação não executa links ou conteúdo dos registros.

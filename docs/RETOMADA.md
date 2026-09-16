# Retomada — próxima etapa após a versão 0.5.0

O usuário pretende continuar no dia seguinte ao salvamento de 16/09/2026. Sua última decisão foi começar pela **persistência da coleção, texto original/pesquisável e exportação JSONL**, antes da integração com Elasticsearch. O pedido atual é somente salvar e pausar.

## Primeiro passo ao retomar

Ler `PROGRESSO.md`, conferir `git status` e o último commit. Preservar amostras TXT reais fora do controle de versão. Continuar a partir da 0.5.0; o commit antigo `2f603cf` é apenas um marco histórico e não deve ser restaurado sobre as mudanças recentes.

## Implementação proposta, ainda pendente

1. Separar o armazenamento das capturas originais da apresentação consolidada. Hoje `emailCollection.add` substitui textos contidos e só guarda seus metadados; persistir apenas esse Map não preservaria todas as leituras originais.
2. Implementar armazenamento durável com esquema versionado, gravação incremental, limites de tamanho e tratamento explícito de falhas. IndexedDB é uma possibilidade técnica, não uma escolha definitiva aprovada. Evitar gravar o acervo inteiro a cada alteração.
3. Salvar coleção, estado da fila e resultados de cada item. Tokens de `content.js` são temporários e não sobrevivem a recarregamento; retomar não pode reutilizá-los cegamente. Será necessário relistar/relocalizar mensagens ou marcar pendentes como exigindo nova listagem. Não prometer retomada automática da sessão Outlook sem validá-la.
4. Criar `texto_original` imutável e `texto_pesquisavel` derivado. Remover assinaturas, disclaimers e rodapés apenas com regras conservadoras, registrando trechos removidos e versão do algoritmo. Contatos, endereços, datas e instruções podem ser informação operacional relevante. Sem resumo por IA nesta etapa.
5. Acrescentar JSONL (um objeto JSON por linha), mantendo TXT. Campos propostos: versão do esquema, ID de captura, tipo, título, textos, URL observada, consulta de origem, horário da coleta, escopo, hash, vínculo explícito ao e-mail para anexos, nome/hash de arquivo e relação entre fontes com conteúdo contido. Dados desconhecidos permanecem nulos/ausentes. Os nomes e IDs usados nos exemplos da conversa eram ilustrativos, não um esquema fechado.
6. Testar restauração após reabrir, falha de armazenamento, exportação/importação estrutural, identidade em reimportações, preservação das origens e limpeza sem perda de informações úteis. Manter os testes existentes de coleta e anexos.

## Etapa posterior: Elasticsearch

Arquitetura proposta: extensão → JSONL → importador Python → Elasticsearch → interface de pesquisa. Ver `VIABILIDADE-ELASTICSEARCH.md` para avaliação e fontes oficiais.

Começar com importação explícita de arquivos, IDs determinísticos, verificação de erros por item e lotes limitados por bytes. Não embutir credenciais do servidor na extensão. O piloto proposto é acumular 500–1.000 fontes e medir qualidade, tempo e recursos; não é um benchmark já realizado.

Mostrar primeiro as fontes mais completas, preservando originais e referências. Relacionar anexos a seus e-mails para pesquisar casos em que o nome do cliente está apenas na mensagem e “vistoria” apenas no arquivo. Filtros por data de envio/remetente dependem de futura extração confiável desses campos.

## Arquivos principais

- `extension/content.js`: listagem, relocalização, leitura e espera por carregamento.
- `extension/batch.js`: execução sequencial, falhas e cancelamento.
- `extension/collection.js`: consolidação por contenção e referências.
- `extension/panel.js`, `panel.html`, `panel.css`: fluxo de seleção/coleta e coleção.
- `extension/attachments.js`, `attachment-worker.js`: leitura local de anexos; manter recusa a arquivos protegidos por senha.
- `extension/tests/`: testes Node e integração Firefox. `panel-fixture.js` é exclusivo do pacote temporário de teste.
- `extension/README.md`: instalação, uso e limites atuais.

Não reintroduzir botões separados de ler/adicionar, nem usar os checkboxes para remoção. O usuário prefere selecionar vários resultados e clicar uma vez em “Coletar selecionados”. Manter o contador e essa ação acessíveis durante a rolagem.

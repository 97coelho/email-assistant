# Retomada — versão 0.8.0

A etapa acordada de persistência da coleção, texto original/pesquisável e exportação JSONL foi implementada em 24/09/2026. Consulte `PROGRESSO.md` e `extension/README.md` antes de continuar. Confira `git status`: o trabalho pode estar apenas no diretório de trabalho, ainda sem commit. Preserve as amostras TXT reais fora do controle de versão.

A 0.7.0 acrescenta janela dedicada: `dedicated.js` duplica a aba do Outlook e configura o painel por janela, usando parâmetros de URL com IDs de aba/janela. `panel.js` valida o vínculo antes/depois das chamadas ao content script, sem focar a janela durante o lote. Não reutiliza tokens da janela original. Retirada parada em 50 fontes; consolidação incremental em `archive.extend`, com limites de 1.000 capturas e 100 MiB mantidos.

A 0.8.0 acrescenta `content-attachments.js`: diagnóstico e obtenção de PDF/DOCX/TXT em controles reconhecidos, usando somente links diretos na mesma origem. A opção de lote é experimental e começa desmarcada. Salva e-mail antes dos anexos, preserva vínculo à captura e registra pendências na fila; não abre menus/visualizadores nem segue redirecionamentos. Sem URLs diretas reconhecidas, orientar importação manual. Nenhum teste foi executado na conta real.

## Próximo trabalho

1. Começar com “Diagnosticar anexos da mensagem aberta” em um e-mail com PDF/DOCX/TXT e então testar a coleta dessa única mensagem com anexos habilitados. Confirmar a extração antes de ampliar. Validar na janela dedicada do Outlook real, usando outra janela em paralelo: três mensagens, um anexo vinculado, fechamento/reabertura do painel e exportação/reimportação JSONL. Testes sintéticos não validam seletores contra uma conta real.
2. Depois implementar o importador Python de JSONL para Elasticsearch, com importação explícita, IDs determinísticos, verificação de erros por item e lotes limitados por bytes. Não colocar credenciais na extensão. A referência do esquema é `docs/JSONL.md`; a avaliação de arquitetura está em `docs/VIABILIDADE-ELASTICSEARCH.md`.
3. Piloto proposto: 500–1.000 fontes acumuladas em lotes menores, medindo qualidade, tempo e recursos. Ainda não foi realizado.

## Decisões e limites

- `archive.js` guarda capturas imutáveis separadas da apresentação `collection.js`. Gravações incrementais usam IndexedDB, esquema 1; fila e captura bem-sucedida são confirmadas na mesma transação.
- `panel.js` só atualiza a coleção após commit. Falhas de gravação bloqueiam trabalho até reabrir; exportações do estado já carregado continuam disponíveis. Uma revisão impede sobrescrita por outro painel desatualizado.
- A coleção é restaurada ao reabrir; pendentes exigem nova listagem. Não reutilizar tokens de `content.js`, nem prometer continuação automática após fechar o painel.
- Manter originais. Limpeza v1 remove somente quatro frases exatas de rodapé móvel; contatos, assinaturas e avisos genéricos não são removidos. Toda remoção registra trecho/posição/versão.
- JSONL preserva todas as capturas, IDs e vínculos. TXT exporta a visão consolidada. Reimportação JSONL não duplica IDs; uma nova leitura de e-mail cria outra captura.
- O vínculo de anexo identifica a captura escolhida, mesmo se o e-mail for depois representado por uma leitura maior. Origem removida pode deixar `parentId` sem registro correspondente; não reassociar silenciosamente.
- Limites: 1.000 capturas originais, 100 MiB serializados e 500 mil caracteres por captura. Limites de PDF/DOCX/TXT permanecem.
- Manter “Coletar selecionados” em um clique, com controles fixos. Checkboxes selecionam mensagens a coletar, não itens a remover.
- Não aceitar arquivos protegidos por senha. Sem OCR, obtenção por menus/visualizadores ou extração confiável de remetente/data de envio. O download de anexos por link direto é experimental.
- Não integrar automaticamente `src/`: é protótipo anterior com provedores externos e truncamento de textos.

## Testes

`npm --prefix extension test`, `python extension/tests/browser_smoke.py` e `python extension/tests/browser_dedicated.py` (Selenium/Firefox/geckodriver). O fixture só entra no pacote temporário de testes. Todos os testes usam dados sintéticos. O banco real do usuário não é usado pelo teste de navegador.

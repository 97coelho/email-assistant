# Estado do projeto — 10/09/2026

## Objetivo e decisões

Desenvolver uma extensão Firefox para pesquisar e coletar e-mails do Outlook usando a sessão aberta, reunir fontes separadas e exportar a coleção em texto. O usuário validou a exportação de três e-mails no arquivo local `pesquisa-emails(1).txt` e pediu ampliar a coleta para além das mensagens visíveis e incluir conteúdo de anexos.

## Implementado

- Extensão em `extension/`, versão 0.3.0, com painel lateral e acesso aos quatro domínios Outlook declarados no manifesto.
- Preparação de pesquisa; o usuário ainda confirma com Enter no próprio Outlook.
- Varredura da lista por rolagem automática, desde o início, até 1.000 linhas ou 500 etapas. Contagem, deduplicação, interrupção e indicação do motivo de encerramento/coleta parcial.
- Espera por atualização de listas virtualizadas; interrupção quando a pesquisa/página muda ou o carregamento não avança. Restaura a posição inicial ao terminar quando aplicável.
- Abertura de um resultado, leitura dos corpos expandidos, prévia e adição manual à coleção.
- Coleção em memória com até 50 fontes, exportada como blocos FONTE 1, FONTE 2 etc., com metadados de origem. Não persiste ao fechar/recarregar o painel.
- Importação local de PDF com texto, DOCX e TXT UTF-8; busca no título/texto sem distinguir caixa ou acentos. Cada arquivo vira uma fonte separada, com vínculo opcional informado pelo usuário a um e-mail da coleção.
- Leitores locais PDF.js e Mammoth em workers, dependências empacotadas em `extension/vendor/`, versões fixadas em package-lock.json e script de reprodução.
- Limites por anexo: 20 MB, 500 mil caracteres, 60 segundos e até 200 páginas para PDF. Erros por arquivo não impedem os demais.

## Validação concluída

- 14 testes locais passaram: `npm --prefix extension test`.
- Teste de integração passou no Firefox 154 com perfil temporário e dados sintéticos: `extension/tests/browser_smoke.py`.
- Integração verificou TXT/DOCX/PDF, arquivos inválidos e sem texto, importação mista, busca, vínculo de origem, deduplicação, exportação e rolagem de lista virtualizada simulada.
- Sintaxe JavaScript, JSON do manifesto e `git diff --check` verificados.
- A exportação de três mensagens da versão anterior foi validada pelo usuário; a nova rolagem ainda não foi validada na conta real.

## Próxima retomada

1. Validar a versão 0.3.0 na conta real do Outlook: exportar a coleção ainda aberta, recarregar a extensão em `about:debugging`, reabrir o painel e usar “Percorrer e coletar resultados” numa pesquisa com várias telas.
2. Conferir contagem, interrupção e abertura de resultados distantes; ajustar seletores/esperas se a interface real exigir. Os seletores são heurísticos e a coleta não garante uma pesquisa exaustiva da conta.
3. Definir e implementar a obtenção automática de anexos diretamente do Outlook. Foi feita uma pergunta sobre obtenção automática versus importação de arquivos baixados, mas não houve resposta explícita. A importação local foi implementada como avanço independente; não considerar isso uma preferência definitiva do usuário.
4. Validar anexos reais e avaliar OCR para PDFs digitalizados/imagens conforme a necessidade.

## Limites e cuidados para a continuidade

- Download automático de anexos ainda NÃO implementado. A busca local só cobre arquivos selecionados pelo usuário; não amplia por si só a indexação da pesquisa nativa do Outlook.
- Sem OCR, leitura de anexos de planilhas ou extração automática em lote dos corpos de todas as mensagens encontradas.
- Fechar/recarregar o painel perde a coleção em memória: exportar antes.
- `src/` contém um protótipo anterior para Thunderbird/g4f, separado da extensão; não foi integrado nem alterado nesta etapa.
- `pesquisa-emails(1).txt` é uma amostra local com conteúdo real de e-mails; preservar localmente e não incluí-la no commit de código.
- Não houve envio de mensagens, publicação, deploy ou acesso automatizado à conta real nesta etapa.

## Referências

- Uso, instalação, limites e testes: `extension/README.md`.
- Coleta e leitura: `extension/content.js`.
- Interface e coleção: `extension/panel.js`, `extension/panel.html`, `extension/panel.css`.
- Anexos: `extension/attachments.js`, `extension/attachment-worker.js`.
- Dependências: `extension/package.json`, `extension/package-lock.json`, `extension/scripts/vendor.cjs`.

O usuário pediu pausar e salvar o progresso em 10/09/2026. Nenhuma nova implementação deve ser inferida desse pedido de pausa.

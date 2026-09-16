# Progresso do projeto — 16/09/2026

## Estado atual

Extensão Firefox **0.5.0** em `extension/`. O usuário pediu salvar e pausar; a próxima etapa foi discutida e aceita, mas ainda não foi implementada. Para retomar, ler também `docs/RETOMADA.md` e `docs/VIABILIDADE-ELASTICSEARCH.md`.

Fluxo implementado: pesquisar no Outlook → **Listar resultados da pesquisa** → selecionar e-mails por checkbox → **Coletar selecionados** → exportar TXT. A extensão abre, espera o corpo carregar, lê e adiciona cada selecionado à coleção, em sequência.

- Listagem por rolagem automática, até 1.000 resultados ou 500 etapas, com indicação de conclusão parcial.
- Botão de coleta fixo, contador de e-mails/anexos, fontes numeradas, seleção de todos, progresso por item e interrupção do lote.
- Falhas individuais não impedem os próximos itens; falhas e itens não processados permanecem selecionados. Mudança de contexto ou limite da coleção interrompem o lote.
- Espera por troca real do corpo e estabilização; mudança de URL isolada não confirma carregamento. Timeout de 20 segundos após abertura, além do tempo de relocalização. Seletores e sinais são heurísticos.
- Consolidação por contenção integral do texto, normalizando espaços e respeitando limites de palavras/números. Mantém texto maior e metadados das origens menores; ainda não arquiva separadamente cada texto original.
- Importação local de PDF com texto, DOCX e TXT UTF-8, pesquisa literal sem diferenciar caixa/acentos, vínculo opcional ao e-mail e remoção individual.
- Até 50 fontes em memória, 500 mil caracteres por fonte. Anexos: até 20 MB, 60 segundos de processamento e 200 páginas por PDF.
- Exportação TXT; não há persistência nem exportação JSONL ainda.

## Próximo trabalho acordado

1. Persistência automática da coleção e do progresso, com retomada após fechar o painel.
2. Preservação de cada leitura original e criação de `texto_original` e `texto_pesquisavel`, com limpeza conservadora de assinaturas, avisos e rodapés. Guardar o que foi removido e a versão da limpeza; não apagar o original.
3. Exportação estruturada JSONL com esquema versionado, identificadores, metadados de origem e vínculo mensagem/anexo, mantendo o TXT.
4. Depois: importador idempotente em lotes, Elasticsearch e interface de pesquisa. Piloto de 500–1.000 fontes, acumuladas em lotes menores, para medir qualidade e recursos.

Não instalar Elasticsearch nem enviar dados reais como parte deste salvamento. Não tratar a análise de viabilidade como implementação concluída.

## Preferências e validações do usuário

- Arquivos protegidos por senha devem continuar sendo recusados; o usuário não pretende importá-los.
- Os checkboxes servem para selecionar e-mails a coletar, não para remover fontes. Não restaurar o fluxo de ler/adicionar em dois botões.
- Preferência por analisar a versão mais completa quando uma mensagem contém integralmente outra, preservando origens.
- Assinaturas têm pouca utilidade para a busca, mas a limpeza deve manter o original para conferência.
- Pesquisa de múltiplos clientes com nomes entre aspas e OR foi validada; agrupamento com AND "vistoria" foi discutido. Essa sintaxe é da pesquisa do Outlook; a busca local nos anexos ainda é literal.
- O usuário relatou 24 resultados e importação correta de um arquivo; dois protegidos por senha foram corretamente recusados.
- A coleta em lote da 0.5.0 passou nos testes sintéticos, mas ainda aguarda validação do usuário na conta real, começando com três mensagens.

## Testes realizados nesta sessão

- **28 testes locais aprovados:** `npm --prefix extension test`.
- **Integração no Firefox aprovada:** `extension/tests/browser_smoke.py`, usando perfil temporário e dados sintéticos. Inclui PDF/DOCX/TXT, arquivos inválidos/sem texto, vínculos, exportação, lista virtualizada, coleta sequencial/consolidação de três mensagens, falha individual, cancelamento e barra fixa.
- Sintaxe JavaScript e `git diff --check` verificados.
- Selenium estava disponível temporariamente em `/tmp/emails-selenium`; esse caminho pode desaparecer. O teste requer Selenium, Firefox e geckodriver, conforme README.

## Exportações e dados locais

`pesquisa-emails(3).txt` e `pesquisa-emails(4).txt` são amostras reais e permanecem fora do commit. Ambas têm três e-mails e um PDF. O e-mail de vistoria de William e o texto do PDF coincidem; os e-mails de Ryan e Danny diferem. Não é possível atribuir as diferenças apenas à consolidação da 0.4. Ter 24 resultados listados não significa exportar 24 fontes.

A amostra `pesquisa-emails(1).txt` foi usada anteriormente, mas não está presente no estado atual. Não recriar nem remover amostras do usuário.

## Limites ainda existentes

- Fechar/recarregar o painel perde a coleção atual: exportar antes até implementar persistência.
- Sem download automático de anexos, OCR, leitura de planilhas ou expansão automática de mensagens recolhidas.
- Uma fonte coletada pode conter histórico de conversa, não necessariamente apenas um e-mail individual.
- Data de coleta não é data de envio; remetente, destinatários e data de envio ainda não são extraídos como campos confiáveis.
- Elasticsearch pesquisará somente os dados importados, não toda a caixa automaticamente.
- `src/` é o protótipo anterior Thunderbird/g4f, separado da extensão. Não integrá-lo automaticamente: há truncamento de corpos e o fluxo usa provedores externos.

## Histórico resumido

- `2f603cf`: marco salvo da versão 0.3.0, com rolagem e importação local de anexos.
- 0.4.0: ações fixas e consolidação por contenção; checkboxes de remoção posteriormente substituídos a pedido do usuário.
- 0.5.0: coleta sequencial dos e-mails selecionados. Código e contexto preparados para novo commit neste salvamento.

Nenhum e-mail foi enviado, nenhum servidor Elasticsearch foi criado e nenhum dado real foi transmitido para indexação nesta sessão.

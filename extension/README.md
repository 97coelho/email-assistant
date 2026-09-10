# Firefox — pesquisa no Outlook (0.3.0)

Painel lateral que prepara pesquisas no Outlook, percorre a lista de resultados por rolagem e reúne textos de mensagens e anexos em uma coleção exportável. Usa a sessão normal da página, sem ler/exportar cookies, chamar Microsoft Graph ou enviar os textos para IA. Não envia e-mails.

## Instalar e atualizar

Requer Firefox 142 ou superior. Em `about:debugging#/runtime/this-firefox`, clique em **Carregar extensão temporária** e selecione `extension/manifest.json`. Abra sua conta no Outlook e o painel **Pesquisa de e-mails** pelo ícone da extensão. Autorize acesso ao site se o Firefox solicitar.

Após atualizar, exporte qualquer coleção ainda aberta, clique em **Recarregar** em `about:debugging` e reabra o painel. A coleção fica na memória e se perde ao fechar/recarregar o painel. A extensão temporária é removida ao reiniciar o Firefox.

Os leitores de documentos já estão incluídos em `vendor/`; não é necessário instalar Node para usar a extensão. Para reproduzir as dependências: `npm --prefix extension ci --ignore-scripts` e `npm --prefix extension run vendor`. Versões e integridade estão no lockfile; licenças estão em `vendor/` e nos diretórios de fontes/CMaps.

## Pesquisa e coleta ampliada

1. Digite um termo e clique em **Preparar pesquisa no Outlook**. Clique no campo do Outlook e pressione **Enter**. A confirmação manual evita depender de eventos sintéticos ignorados pelo site.
2. Confira o termo, os filtros e o escopo de pastas no próprio Outlook. Espere a lista carregar.
3. Clique em **Percorrer e coletar resultados**. A extensão volta ao início da lista, rola em etapas e reúne as linhas que o Outlook carregar. Evite mudar a pesquisa, a pasta, a mensagem selecionada ou rolar manualmente durante a coleta.
4. Acompanhe a contagem. **Interromper coleta** mantém os resultados obtidos. A posição inicial da lista é restaurada ao encerrar, salvo quando a página/pesquisa mudou.
5. Use **Abrir mensagem no Outlook** em um resultado. Isso pode marcar a mensagem como lida, conforme as configurações da conta.

A coleta termina após várias tentativas sem avanço no fim aparente, ao atingir 1.000 linhas/500 etapas ou por interrupção. Informa o motivo, incluindo quando não encontrou um contêiner de rolagem ou quando a lista virtualizada não atualizou após várias tentativas. O fim observado **não garante** que o Outlook retornou todos os e-mails da conta: indexação, filtros, carregamento lento e limites do serviço continuam relevantes. Para grandes listas, divida a pesquisa por datas ou termos.

A extensão coleta a lista atual, inclusive a caixa de entrada se nenhuma pesquisa foi executada. Uma nova coleta substitui a lista de resultados e preserva a coleção de fontes. Sem um identificador de mensagem reconhecido no DOM, a deduplicação usa o texto da linha; mensagens com trechos idênticos podem ser agrupadas. A abertura tenta reencontrar o identificador/texto na posição coletada e depois percorre até 500 etapas.

## Mensagens e coleção

Abra um resultado, espere a mensagem carregar e clique em **Ler mensagem aberta**. Confira a prévia e use **Adicionar leitura à coleção**. Repita para outras mensagens e use **Exportar coleção em texto**. Cada fonte guarda título, URL observada, pesquisa observada, horário, escopo e texto.

Até 50 fontes (mensagens e arquivos), com 500 mil caracteres por fonte. Leituras com a mesma URL e texto são deduplicadas. Históricos citados podem se repetir entre mensagens. A extração lê somente corpos renderizados/expandidos e exclui elementos editáveis; não abre automaticamente mensagens recolhidas nem lê todas as mensagens listadas em lote. Título e seletores são heurísticos; remetente e data não são extraídos como campos separados.

## Pesquisa no conteúdo dos anexos

1. Baixe pelo Outlook os anexos que deseja analisar.
2. Opcionalmente adicione a leitura do e-mail à coleção e escolha-a em **E-mail de origem dos arquivos**. Esse vínculo é informado pelo usuário, não detectado automaticamente.
3. Selecione um ou vários arquivos em **Arquivos de anexos** e clique em **Ler arquivos e adicionar à coleção**.
4. Confira o resultado de cada arquivo e use **Buscar no texto dos anexos importados**. A busca procura uma expressão literal no título/texto sem distinguir maiúsculas ou acentos. Abra **Conferir texto extraído** para ler o conteúdo.
5. Exporte a coleção: cada anexo será uma `FONTE` separada, com seu nome, texto e vínculo informado. Arquivos sem vínculo ficam explicitamente identificados como locais.

Suporta PDF com texto (até 200 páginas), DOCX e TXT UTF-8; até 20 MB por arquivo e 60 segundos de processamento. A leitura ocorre em um worker local com PDF.js e Mammoth empacotados. Arquivos incompatíveis, protegidos, vazios ou ilegíveis geram erro individual e não impedem os demais. Não faz OCR nem interpreta imagens; PDFs sem texto são recusados, e páginas sem texto em PDFs mistos são sinalizadas. A ordem de leitura e tabelas podem perder formatação: confira com o original. Reimportação do mesmo nome/conteúdo/vínculo não duplica a fonte.

Esta versão **não baixa anexos automaticamente** e a busca local cobre somente os arquivos importados. A pesquisa do Outlook permanece sob responsabilidade do serviço. Para localizar mensagens que tenham arquivos, use o filtro **Tem anexos** no Outlook; isso não equivale a extrair ou garantir a indexação do conteúdo de todos os anexos. Referência: [Microsoft — mensagens com anexos](https://support.microsoft.com/en-us/outlook/find-all-messages-with-attachments-in-outlook).

## Validação

Testes locais: `npm --prefix extension test` (Node 22.13 ou superior). Cobrem listas virtualizadas, espera por carregamento, deduplicação, reabertura, cancelamento, pesquisa alterada, limites, extração de corpos e busca em anexos.

Teste de integração no Firefox: instale `selenium` em um ambiente Python, disponibilize `firefox` e `geckodriver` no PATH e rode `python extension/tests/browser_smoke.py`. O teste usa um perfil temporário e arquivos sintéticos; verifica PDF/DOCX/TXT, erros, vínculo de origem, deduplicação, exportação e rolagem em uma lista virtualizada simulada.

Na conta real, valide uma pesquisa com mais de uma tela de resultados, interrompa uma coleta, abra um resultado distante e compare com o Outlook. Teste uma pesquisa sem resultados e mudança de pesquisa durante a coleta. Os seletores do Outlook não são uma API pública e precisam dessa validação em cada interface/conta.

Importe um PDF, um DOCX e um TXT conhecidos, busque uma expressão presente somente dentro de cada documento, confira o texto e exporte junto com a mensagem de origem. Teste também arquivo inválido e PDF digitalizado. Acesso da extensão restrito aos quatro domínios do manifesto; instalações corporativas podem restringir extensões.

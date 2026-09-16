# Firefox — pesquisa no Outlook (0.5.0)

Painel lateral que prepara pesquisas no Outlook, percorre a lista de resultados por rolagem e reúne textos de mensagens e anexos em uma coleção exportável. Usa a sessão normal da página, sem ler/exportar cookies, chamar Microsoft Graph ou enviar os textos para IA. Não envia e-mails.

## Instalar e atualizar

Requer Firefox 142 ou superior. Em `about:debugging#/runtime/this-firefox`, clique em **Carregar extensão temporária** e selecione `extension/manifest.json`. Abra sua conta no Outlook e o painel **Pesquisa de e-mails** pelo ícone da extensão. Autorize acesso ao site se o Firefox solicitar.

Após atualizar, exporte qualquer coleção ainda aberta, clique em **Recarregar** em `about:debugging` e reabra o painel. A coleção fica na memória e se perde ao fechar/recarregar o painel. A extensão temporária é removida ao reiniciar o Firefox.

Os leitores de documentos já estão incluídos em `vendor/`; não é necessário instalar Node para usar a extensão. Para reproduzir as dependências: `npm --prefix extension ci --ignore-scripts` e `npm --prefix extension run vendor`. Versões e integridade estão no lockfile; licenças estão em `vendor/` e nos diretórios de fontes/CMaps.

## Pesquisa e coleta ampliada

1. Digite um termo e clique em **Preparar pesquisa no Outlook**. Clique no campo do Outlook e pressione **Enter**. A confirmação manual evita depender de eventos sintéticos ignorados pelo site.
2. Confira o termo, os filtros e o escopo de pastas no próprio Outlook. Espere a lista carregar.
3. Clique em **Listar resultados da pesquisa**. A extensão volta ao início da lista, rola em etapas e reúne as linhas que o Outlook carregar. Evite mudar a pesquisa, a pasta, a mensagem selecionada ou rolar manualmente durante a coleta.
4. Acompanhe a contagem. **Interromper coleta** mantém os resultados obtidos. A posição inicial da lista é restaurada ao encerrar, salvo quando a página/pesquisa mudou.
5. Marque os checkboxes dos e-mails que deseja ler. **Selecionar todos os resultados listados** marca a lista inteira.
6. Clique em **Coletar selecionados** na barra fixa. A extensão abre o primeiro selecionado, espera o corpo carregar, lê e adiciona à coleção; depois repete com os seguintes, na ordem da lista. Não é necessário clicar em ler ou adicionar para cada e-mail. A abertura pode marcar mensagens como lidas.
7. Acompanhe o progresso e o status individual. **Interromper** preserva fontes já coletadas. Falhas individuais não impedem os itens seguintes; mudança de pesquisa/página ou limite da coleção interrompe o lote. Falhas e itens não processados continuam marcados. Uma nova listagem limpa as seleções, mas preserva a coleção.

A listagem descobre as linhas; só **Coletar selecionados** lê os corpos e cria fontes. “24 resultados listados” não significa “24 e-mails exportados”. A consolidação pode reduzir o número final de fontes mesmo quando todos os selecionados foram processados.

A coleta termina após várias tentativas sem avanço no fim aparente, ao atingir 1.000 linhas/500 etapas ou por interrupção. Informa o motivo, incluindo quando não encontrou um contêiner de rolagem ou quando a lista virtualizada não atualizou após várias tentativas. O fim observado **não garante** que o Outlook retornou todos os e-mails da conta: indexação, filtros, carregamento lento e limites do serviço continuam relevantes. Para grandes listas, divida a pesquisa por datas ou termos.

A extensão coleta a lista atual, inclusive a caixa de entrada se nenhuma pesquisa foi executada. Uma nova coleta substitui a lista de resultados e preserva a coleção de fontes. Sem um identificador de mensagem reconhecido no DOM, a deduplicação usa o texto da linha; mensagens com trechos idênticos podem ser agrupadas. A abertura tenta reencontrar o identificador/texto na posição coletada e depois percorre até 500 etapas.

## Mensagens e coleção

Selecione os e-mails listados e use **Coletar selecionados**. Depois use **Exportar coleção em texto**. Cada fonte guarda título, URL observada, pesquisa observada, horário, escopo e texto. O botão **Abrir mensagem no Outlook** permanece disponível para conferir um resultado individualmente.

Até 50 fontes (mensagens e arquivos), com 500 mil caracteres por fonte. Ao adicionar um e-mail, textos integralmente contidos em outro e-mail são consolidados: permanece o texto mais completo e as origens são preservadas. A comparação ignora apenas espaços/quebras de linha e respeita limites de palavras e números; diferenças em assinaturas, cabeçalhos ou trechos exclusivos podem manter duas fontes. Anexos não são consolidados com e-mails. A extração lê somente corpos renderizados/expandidos e exclui elementos editáveis; não abre automaticamente mensagens recolhidas; a coleta em lote lê somente os resultados selecionados. Título e seletores são heurísticos; remetente e data não são extraídos como campos separados.

## Pesquisa no conteúdo dos anexos

1. Baixe pelo Outlook os anexos que deseja analisar.
2. Opcionalmente colete primeiro o e-mail de origem e escolha-a em **E-mail de origem dos arquivos**. Esse vínculo é informado pelo usuário, não detectado automaticamente.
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

## Navegação e organização da coleção (0.5.0)

“Coletar selecionados”, a interrupção do lote, o contador de e-mails/anexos e o status ficam no topo durante a rolagem. Os checkboxes estão nos resultados e servem para escolher e-mails a coletar. A coleção mantém remoção individual por botão; anexos também podem ser removidos diretamente na seção de pesquisa dos arquivos. Remover da coleção não exclui arquivos nem mensagens no Outlook.

Cada item da coleção mostra seu número de fonte, na mesma ordem da exportação, e seu tipo. Clique no contador para chegar à coleção. Anexos continuam sendo selecionados pelo controle de arquivos e importados separadamente; não são baixados automaticamente pelo lote.

A leitura automática aguarda troca do corpo da mensagem (uma mudança de URL sozinha não basta) e estabilização do texto. Para mensagens já selecionadas, verifica a seleção e estabilização. Se não conseguir confirmar o carregamento em até 20 segundos depois da abertura, informa a falha sem adicionar aquela leitura. A relocalização do resultado antes de abrir também pode levar tempo. Esses sinais são heurísticos e precisam de validação na conta real. Mantenha o painel aberto e não navegue na pesquisa durante o lote.

Ao adicionar um texto mais completo, fontes menores integralmente contidas nele são substituídas; ao adicionar texto já incluído numa fonte existente, não se cria outra fonte. Título, URL, pesquisa, data da coleta e escopo das origens consolidadas acompanham a fonte mantida na exportação. O painel informa a consolidação e permite consultar títulos/URLs em “origem(ns) com texto já incluído”. Uma fonte maior não é considerada mais atual apenas pelo tamanho. Nenhuma comparação semântica ou resumo por IA é feita.

## Contexto de desenvolvimento

O estado de implementação e os testes estão em [PROGRESSO.md](../PROGRESSO.md). A próxima etapa acordada — persistência, textos original/pesquisável e JSONL — está detalhada em [RETOMADA.md](../docs/RETOMADA.md). Esses recursos e a integração Elasticsearch ainda não estão implementados na versão 0.5.0.

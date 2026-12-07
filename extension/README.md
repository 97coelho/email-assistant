# Firefox — pesquisa no Outlook (0.8.0)

Painel lateral que prepara pesquisas no Outlook, percorre a lista de resultados por rolagem e reúne textos de mensagens e anexos em uma coleção exportável. Usa a sessão normal da página, sem ler/exportar cookies, chamar Microsoft Graph ou enviar os textos para IA. Não envia e-mails.

## Instalar e atualizar

Requer Firefox 142 ou superior. Em `about:debugging#/runtime/this-firefox`, clique em **Carregar extensão temporária** e selecione `extension/manifest.json`. Abra sua conta no Outlook e o painel **Pesquisa de e-mails** pelo ícone da extensão. Autorize acesso ao site se o Firefox solicitar.

Antes de atualizar da 0.5.0, exporte qualquer coleção ainda aberta em TXT: aquela versão não tinha persistência. Clique em **Recarregar** em `about:debugging` e reabra o painel. A partir da 0.6.0, as capturas e o progresso são salvos automaticamente neste perfil do Firefox. Aguarde a indicação de salvamento antes de fechar. A extensão temporária é removida ao reiniciar o Firefox; mantenha uma cópia JSONL antes de reiniciar, remover ou reinstalar a extensão. A persistência não substitui um backup exportado.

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

Até 1.000 capturas originais (mensagens e arquivos), com 500 mil caracteres por captura e 100 MiB de registros serializados. A cota do Firefox pode impor um limite menor. Ao adicionar um e-mail, textos integralmente contidos em outro e-mail são consolidados: permanece o texto mais completo e as origens são preservadas. A comparação ignora apenas espaços/quebras de linha e respeita limites de palavras e números; diferenças em assinaturas, cabeçalhos ou trechos exclusivos podem manter duas fontes. Anexos não são consolidados com e-mails. A extração lê somente corpos renderizados/expandidos e exclui elementos editáveis; não abre automaticamente mensagens recolhidas; a coleta em lote lê somente os resultados selecionados. Título e seletores são heurísticos; remetente e data não são extraídos como campos separados.

## Pesquisa no conteúdo dos anexos

1. Baixe pelo Outlook os anexos que deseja analisar.
2. Opcionalmente colete primeiro o e-mail de origem e escolha-a em **E-mail de origem dos arquivos**. Esse vínculo é informado pelo usuário, não detectado automaticamente.
3. Selecione um ou vários arquivos em **Arquivos de anexos** e clique em **Ler arquivos e adicionar à coleção**.
4. Confira o resultado de cada arquivo e use **Buscar no texto dos anexos importados**. A busca procura uma expressão literal no título/texto sem distinguir maiúsculas ou acentos. Abra **Conferir texto extraído** para ler o conteúdo.
5. Exporte a coleção: cada anexo será uma `FONTE` separada, com seu nome, texto e vínculo informado. Arquivos sem vínculo ficam explicitamente identificados como locais.

Suporta PDF com texto (até 200 páginas), DOCX e TXT UTF-8; até 20 MB por arquivo e 60 segundos de processamento. A leitura ocorre em um worker local com PDF.js e Mammoth empacotados. Arquivos incompatíveis, protegidos, vazios ou ilegíveis geram erro individual e não impedem os demais. Não faz OCR nem interpreta imagens; PDFs sem texto são recusados, e páginas sem texto em PDFs mistos são sinalizadas. A ordem de leitura e tabelas podem perder formatação: confira com o original. Reimportação do mesmo nome/conteúdo/vínculo não duplica a fonte.

A busca local cobre somente os anexos cujo texto foi efetivamente extraído. Desde a 0.8.0, há coleta experimental de links diretos, descrita abaixo; os demais anexos precisam ser importados manualmente. A pesquisa do Outlook permanece sob responsabilidade do serviço. Para localizar mensagens que tenham arquivos, use o filtro **Tem anexos** no Outlook; isso não equivale a extrair ou garantir a indexação do conteúdo de todos os anexos. Referência: [Microsoft — mensagens com anexos](https://support.microsoft.com/en-us/outlook/find-all-messages-with-attachments-in-outlook).

## Validação

Testes locais: `npm --prefix extension test` (Node 22.13 ou superior). Cobrem listas virtualizadas, espera por carregamento, deduplicação, reabertura, cancelamento, pesquisa alterada, limites, extração de corpos e busca em anexos.

Teste de integração no Firefox: instale `selenium` em um ambiente Python, disponibilize `firefox` e `geckodriver` no PATH e rode `python extension/tests/browser_smoke.py`. O teste usa um perfil temporário e arquivos sintéticos; verifica PDF/DOCX/TXT, erros, vínculo de origem, deduplicação, exportação e rolagem em uma lista virtualizada simulada.

Na conta real, valide uma pesquisa com mais de uma tela de resultados, interrompa uma coleta, abra um resultado distante e compare com o Outlook. Teste uma pesquisa sem resultados e mudança de pesquisa durante a coleta. Os seletores do Outlook não são uma API pública e precisam dessa validação em cada interface/conta.

Importe um PDF, um DOCX e um TXT conhecidos, busque uma expressão presente somente dentro de cada documento, confira o texto e exporte junto com a mensagem de origem. Teste também arquivo inválido e PDF digitalizado. Acesso da extensão restrito aos quatro domínios do manifesto; instalações corporativas podem restringir extensões.

## Navegação e organização da coleção (0.6.0)

“Coletar selecionados”, a interrupção do lote, o contador de e-mails/anexos e o status ficam no topo durante a rolagem. Os checkboxes estão nos resultados e servem para escolher e-mails a coletar. A coleção mantém remoção individual por botão; anexos também podem ser removidos diretamente na seção de pesquisa dos arquivos. Remover da coleção não exclui arquivos nem mensagens no Outlook.

Cada item da coleção mostra seu número de fonte, na mesma ordem da exportação, e seu tipo. Clique no contador para chegar à coleção. Anexos podem ser importados pelo controle de arquivos ou, na 0.8.0, pelo modo experimental de links diretos durante o lote.

A leitura automática aguarda troca do corpo da mensagem (uma mudança de URL sozinha não basta) e estabilização do texto. Para mensagens já selecionadas, verifica a seleção e estabilização. Se não conseguir confirmar o carregamento em até 20 segundos depois da abertura, informa a falha sem adicionar aquela leitura. A relocalização do resultado antes de abrir também pode levar tempo. Esses sinais são heurísticos e precisam de validação na conta real. Mantenha o painel aberto e não navegue na pesquisa durante o lote.

Ao adicionar um texto mais completo, fontes menores integralmente contidas nele são substituídas na apresentação, preservando as capturas originais no arquivo local; ao adicionar texto já incluído numa fonte existente, não se cria outra fonte. Título, URL, pesquisa, data da coleta e escopo das origens consolidadas acompanham a fonte mantida na exportação. O painel informa a consolidação e permite consultar títulos/URLs em “origem(ns) com texto já incluído”. Uma fonte maior não é considerada mais atual apenas pelo tamanho. Nenhuma comparação semântica ou resumo por IA é feita.

## Contexto de desenvolvimento

O estado de implementação e os testes estão em [PROGRESSO.md](../PROGRESSO.md). O próximo trabalho está em [RETOMADA.md](../docs/RETOMADA.md). Elasticsearch ainda não está integrado.

## Persistência, originais e JSONL (desde 0.6.0)

O painel restaura a coleção ao reabrir. O salvamento usa IndexedDB, em transações que gravam somente capturas novas/removidas e metadados da fila. Uma captura só conta como coletada após confirmação da transação. Falhas de cota/gravação interrompem o trabalho e ficam visíveis em Coleção; reabra o painel para recuperar o último estado salvo. Dois painéis com estados diferentes não podem sobrescrever silenciosamente a coleção: o painel desatualizado deve ser reaberto.

A última listagem mostra os resultados, seleções, falhas e itens interrompidos. **É necessário listar novamente no Outlook para continuar**: os tokens de abertura não são persistidos nem reutilizados. O painel não continua lendo com a janela fechada. Uma nova listagem substitui o histórico da fila; o JSONL exporta capturas, não a fila.

Cada leitura de e-mail cria uma captura com ID próprio, mesmo quando seu texto já está contido em outra fonte. `texto_original` permanece intacto; `texto_pesquisavel` retira apenas linhas exatas “Sent from my iPhone”, “Sent from my iPad”, “Enviado do meu iPhone” e “Enviado do meu iPad”. A versão da regra e os trechos/posições removidos acompanham o registro. Assinaturas, contatos, endereços e avisos genéricos permanecem: ainda não há regra segura para removê-los. Anexos mantêm o texto extraído sem limpeza. Nenhum resumo é produzido.

**Exportar originais em JSONL** guarda uma captura por linha, incluindo as contidas. **Importar JSONL** aceita esse formato, valida esquema/hash/limpeza e mescla tudo em uma transação, sem duplicar IDs existentes. Um ID com conteúdo conflitante recusa toda a importação. TXT continua exportando a apresentação consolidada. Consulte [o esquema](../docs/JSONL.md).

Os anexos usam IDs derivados de nome, hash do arquivo, hash do texto e ID da captura de origem. O vínculo permanece o mesmo quando outra mensagem passa a representar o texto consolidado. Remover uma fonte remove também suas capturas contidas. Anexos vinculados permanecem: seu `parentId` poderá referenciar uma captura removida, sem ser reassociado a outra mensagem. “Limpar coleção” remove todas as capturas; o histórico da fila permanece como registro do último processamento.

Referência técnica: [transações e ciclo de vida do IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB).

## Janela dedicada (0.7.0)

1. Abra o painel na sua aba do Outlook e clique em **Abrir janela dedicada**. A extensão duplica essa aba em outra janela, preservando o contexto de navegação do Firefox. Sua aba original permanece disponível para trabalhar.
2. Na nova janela, abra **Pesquisa de e-mails** pelo ícone da extensão se o painel não abrir automaticamente. A indicação “Janela de coleta vinculada” confirma o modo dedicado.
3. Confira a conta, a pasta e a pesquisa nessa nova janela. Se necessário, prepare a pesquisa e pressione Enter no Outlook. **Liste novamente** os resultados, selecione e clique em **Coletar selecionados**. A seleção/tokens da janela anterior não são transferidos.
4. Volte à sua janela de trabalho. A coleta usa somente a aba vinculada, sem trazer a janela de coleta para frente a cada mensagem. Mantenha a aba do Outlook selecionada na janela dedicada e o painel aberto. Não minimize essa janela: a interface do Outlook e os temporizadores podem ficar mais lentos em segundo plano.
5. Acompanhe o progresso na janela dedicada. **Interromper** mantém as capturas confirmadas. **Mostrar janela de coleta/Mostrar aba de coleta** traz a janela para frente somente quando você clica.

A extensão não para mais em 50 fontes; salva automaticamente cada captura e consolida incrementalmente. Permanecem os limites de 1.000 capturas originais e 100 MiB serializados, sujeitos à cota do Firefox. Não há exportação automática de arquivos nem acervo ilimitado: ao atingir esses limites, exporte JSONL antes de limpar a coleção. A nova versão lê o mesmo banco da 0.6.0.

Fechar/mover a aba dedicada, sair do Outlook ou selecionar outra aba nessa janela interrompe a coleta ao detectar a mudança. A extensão não troca silenciosamente para sua aba de trabalho. Fechar o painel ou a janela também encerra o processamento; os resultados salvos são restaurados, mas pendentes exigem nova listagem. O painel de origem indica a transferência e bloqueia novas mutações até ser reaberto; conduza a coleta pelo painel dedicado.

A sincronização da própria conta continua existindo: abrir mensagens na janela dedicada pode marcá-las como lidas também na janela de trabalho. A primeira pesquisa precisa ser conferida porque duplicar a aba pode não reconstruir todo o estado da interface do Outlook. O teste automático usa um Outlook sintético; valide primeiro três mensagens na sua conta enquanto trabalha na outra janela.

Teste específico: `python extension/tests/browser_dedicated.py`. Usa servidor localhost e perfil temporário; a permissão localhost e os controles de teste só existem no pacote temporário, não no manifesto distribuído. Verifica botão de abertura, painel lateral real, cópia da aba, coleta com outra janela em foco, ausência de mudança na aba original e recusa de continuar após fechamento da aba dedicada.

## PDF, DOCX e TXT durante o lote (0.8.0, experimental)

Na janela dedicada, abra uma mensagem com anexo e clique em **Diagnosticar anexos da mensagem aberta**, na seção Anexos. O diagnóstico não faz downloads; mostra nomes reconhecidos e se há um link direto compatível. Nenhum resultado reconhecido não comprova ausência de anexos. Os seletores ainda precisam ser validados no Outlook real.

Para testar a extração, marque **Coletar também PDF, DOCX e TXT (experimental)**, selecione uma mensagem nos resultados e use **Coletar selecionados**. O e-mail é salvo primeiro; em seguida, cada anexo acessível é obtido e processado localmente. Formatos diferentes são ignorados. O texto e o hash do arquivo ficam vinculados à captura original do e-mail, mesmo que ela seja consolidada com outra fonte. A captura pode conter histórico de conversa; o vínculo descreve o controle encontrado nessa leitura.

O modo inicial reconhece controles de anexos renderizados fora do corpo/editáveis/lista de mensagens. Aceita somente links explícitos de download ou arquivo no mesmo domínio/origem da página, em HTTPS ou blob da própria origem; não lê links comuns dentro do corpo. Não clica em menus, não abre visualizadores e não segue redirecionamentos. Arquivos acessíveis apenas por botões sem URL, menus, OneDrive/SharePoint ou links de outra origem ficam para importação manual. Isso mantém o fluxo testável sem presumir acesso aos mecanismos internos do Outlook.

Limites: 50 anexos reconhecidos por mensagem, 20 MiB por arquivo, 30 segundos para obtenção e 60 segundos para extração; PDF até 200 páginas e texto até 500 mil caracteres. PDFs sem texto exigem OCR, não disponível; arquivos protegidos por senha continuam recusados. Os anexos também contam para as 1.000 capturas/100 MiB da coleção.

Cada item da fila guarda o resultado dos seus anexos: salvos, pendentes ou não extraídos. Falha de arquivo não transforma um e-mail já salvo em falha de leitura e não impede a próxima mensagem. Mudança da mensagem/aba, limite da coleção ou falha de armazenamento interrompem o lote. “Interromper” cancela obtenção/extração quando possível, preservando o que já foi confirmado. Após reabrir o painel, consulte os resultados dos anexos no histórico da fila; não há repetição automática das tentativas pendentes.

A obtenção usa a sessão normal da página, sem ler/exportar cookies ou guardar URLs temporárias de download no relatório. Não pede novas permissões de domínios. Não salva o binário na pasta Downloads; guarda o texto extraído. O JSONL exporta capturas, não a fila de pendências.

`browser_dedicated.py` testa obtenção real por HTTP local e extração de PDF/DOCX/TXT no Firefox, associação aos e-mails, erro individual e diagnóstico sem download. O pacote temporário aceita localhost exclusivamente para esse teste; a extensão distribuída mantém as quatro origens do Outlook. Testes locais também verificam formatos, exclusão de links do corpo, outros domínios, mudança de mensagem/link, páginas de login e limites.

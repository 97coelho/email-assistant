# Viabilidade de exportação ampliada e busca com Elasticsearch

Análise em 16/09/2026, sobre o código local da extensão 0.5.0. Esta é uma proposta; nenhum servidor foi instalado, nenhum índice foi criado e nenhum e-mail foi enviado a serviços externos.

É tecnicamente viável formar um acervo pesquisável de e-mails e anexos com Elasticsearch. O ganho esperado é acumular várias coletas e pesquisar o conjunto sem refazer a busca no Outlook. A capacidade e os tempos reais devem ser medidos num piloto; não foram feitos benchmarks nem dimensionamento de hardware nesta análise.

## Limites encontrados no projeto

- A listagem percorre até 1.000 resultados ou 500 etapas. Isso não significa que seus corpos foram coletados, nem garante que a pesquisa do Outlook seja exaustiva.
- A coleção aceita até 50 fontes e só existe na memória do painel. Cada texto tem limite de 500 mil caracteres.
- A leitura sequencial exige abertura e estabilização da mensagem. Atualmente, a espera mínima de cinco observações espaçadas em 500 ms equivale a cerca de 2,5 segundos por leitura. Extrapolando apenas essa espera, 1.000 leituras levariam aproximadamente 42 minutos, antes de contabilizar rede, rolagem e falhas. Isso é uma estimativa pelo código, não uma medição; hoje o limite de 50 fontes também impede simplesmente armazenar esse lote inteiro.
- O TXT é orientado à leitura humana. Não oferece um esquema versionado de registros, IDs estáveis ou vínculo estruturado entre mensagem e anexo.
- Uma fonte de e-mail pode conter vários corpos expandidos e histórico citado. Não equivale necessariamente a uma mensagem individual. Data da coleta não é data de envio; remetente, destinatários e data de envio não são extraídos como campos confiáveis.
- URLs observadas não são garantidamente identificadores permanentes. Identificação para reimportação precisa combinar escopo da conta, identidade disponível e hash do conteúdo, sem prometer identidade que o DOM não forneça.
- A consolidação atual mantém o texto maior e metadados das origens menores. Não mantém cada texto original como um registro independente.

## Arquitetura proposta

Extensão → exportação JSONL por lotes → importador Python → Elasticsearch → interface de pesquisa.

No primeiro piloto, usar arquivos permite validar o conteúdo antes de indexar e não exige comunicação direta entre extensão e servidor. Uma integração posterior pode enviar lotes a uma API própria com confirmação de recebimento e retomada. As credenciais do Elasticsearch devem permanecer no serviço importador/API, não embutidas na extensão.

Preservar a exportação TXT para uso humano e acrescentar JSONL: um objeto JSON por linha, com quebras de linha do corpo escapadas. JSONL de documentos não é automaticamente uma requisição Bulk; o importador cria também as linhas de ação exigidas pela API.

Campos propostos: versão do esquema; ID da captura; tipo de fonte; título; texto original; URL observada; consulta de origem; horário da coleta; escopo da extração; hash do conteúdo; vínculo explícito ao e-mail para anexos; nome e hash do arquivo; metadados de origens relacionadas. Dados indisponíveis devem permanecer ausentes/nulos. Acrescentar data de envio e participantes somente após extração validada.

Indexar títulos/textos como texto pesquisável, identificadores/hashes/tipos como campos exatos e horários como datas. Validar análise de nomes e acentos com exemplos reais. Manter hash e ID de importação determinísticos para que repetir um arquivo não multiplique registros idênticos; alterações no conteúdo podem formar novas versões da captura.

A API Bulk permite indexação em lotes. O importador deve limitar o tamanho em bytes, verificar o resultado de cada item e retomar falhas; o sucesso HTTP não garante sucesso de todos os itens. A documentação não fixa um tamanho ideal de lote e informa limite HTTP padrão de 100 MB: começar com lotes pequenos e medir, sem usar esse teto como meta.[1]

## Pesquisa e relação com anexos

A expressão `(\"Ryan Willhelm\" OR \"William Groth\" OR \"Danny Hughes\") AND vistoria` pode ser representada com consultas de frase para os nomes, alternativa entre os clientes e exigência do termo vistoria. Em uma consulta bool com cláusula obrigatória, especificar `minimum_should_match: 1` para que os nomes não virem somente critérios opcionais de relevância.[2][3]

Retornar título, trecho correspondente, tipo de fonte, origem e vínculo com anexos. Filtros por data de envio, remetente e processo dependem da disponibilidade e qualidade desses campos. O índice só encontra informação efetivamente importada: não passa a acessar toda a caixa do Outlook.

Um anexo pode conter “vistoria” sem conter o nome do cliente. Para encontrar esse caso, armazenar o vínculo ao e-mail e combinar seus metadados na busca ou agrupar documentos por mensagem. Uma simples consulta isolada ao texto do anexo não resolve automaticamente essa relação. Vínculos ausentes devem ser indicados, não inferidos como fatos.

Podemos indexar diretamente os textos já extraídos por PDF.js/Mammoth; não é necessário processar os arquivos binários de novo. Se futuramente a extração migrar para o servidor, o attachment processor usa Apache Tika e possui limite padrão de 100 mil caracteres extraídos, que deve ser configurado e monitorado para evitar truncamento silencioso.[4] Isso não altera a decisão de recusar arquivos protegidos por senha; OCR também permanece uma etapa separada.

## Duplicação e preservação das fontes

Para o acervo permanente, arquivar as leituras originais antes da consolidação e representar a relação “texto contido em” separadamente. Mostrar por padrão a fonte mais completa, mantendo acesso às demais. Assim, o usuário analisa menos repetições sem perder a origem documental ao filtrar registros individuais.

A comparação atual compara o texto de cada entrada com os anteriores; simplesmente aumentar o limite faz o trabalho crescer aproximadamente de forma quadrática no número de fontes, além do custo de comparar textos grandes. Para um acervo maior, eliminar duplicatas exatas por hash e limitar comparações por conversa ou candidatos relacionados. Elasticsearch pode ajudar a encontrar candidatos, mas não garante contenção literal por si só.

Históricos citados também podem conter múltiplos clientes: a busca por nomes e vistoria na mesma fonte comprova ocorrência textual, não que aquela vistoria pertença necessariamente ao cliente pesquisado. Exibir trechos e origens é essencial para a avaliação do resultado.

## Sequência recomendada

1. Adicionar exportação estruturada e armazenamento persistente de capturas, fila e resultados, com retomada após fechar o painel. Guardar originais antes da consolidação.
2. Criar importador idempotente e índice de teste local; manter o TXT existente e um conversor de compatibilidade para as exportações antigas. O conversor deve sinalizar ambiguidades e não inventar dados faltantes.
3. Acumular inicialmente 500–1.000 fontes em lotes menores e validar buscas conhecidas, importação repetida, relação mensagem/anexo, completude dos textos e retomada de falhas.
4. Medir duração da coleta/importação, memória, espaço em disco, tamanho do índice e latência de busca. O volume de históricos e anexos importa mais que só a contagem de e-mails.
5. Para coleta recorrente de muitos milhares de mensagens, reavaliar a origem dos dados: a navegação pela interface tende a ser o gargalo. Uma integração de mailbox com acesso autorizado seria um projeto separado; não presumir acesso ou compatibilidade já disponíveis.

Elasticsearch acrescenta um serviço que exige recursos, armazenamento e manutenção. Para o objetivo de pesquisar um acervo crescente com várias consultas e filtros, o piloto é justificável. O primeiro passo recomendado é estruturar/persistir a coleta; apenas elevar o limite de 50 fontes não resolve o fluxo completo.

Fontes oficiais consultadas:

[1] https://www.elastic.co/docs/api/doc/elasticsearch/operation/operation-bulk
[2] https://www.elastic.co/docs/reference/query-languages/query-dsl/query-dsl-bool-query
[3] https://www.elastic.co/docs/reference/query-languages/query-dsl/query-dsl-multi-match-query
[4] https://www.elastic.co/docs/reference/ingest-processor/attachment

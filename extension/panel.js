const allowedHosts = new Set(['outlook.office.com', 'outlook.office365.com', 'outlook.live.com', 'outlook.cloud.microsoft']);
const status = document.querySelector('#status');
const results = document.querySelector('#results');
let busy = false;
const selectedResults = new Set();
const listedResults = new Map();
let batchTabId = null;
let batchCancelled = false;
function syncActions() {
  const collect = document.querySelector('#collect-selected');
  collect.disabled = busy || !selectedResults.size;
  collect.textContent = `Coletar selecionados (${selectedResults.size})`;
  document.querySelectorAll('#results input[type=checkbox], #select-all').forEach(input => input.disabled = busy);
  const all = document.querySelector('#select-all');
  all.checked = listedResults.size > 0 && selectedResults.size === listedResults.size;
  all.indeterminate = selectedResults.size > 0 && selectedResults.size < listedResults.size;
}
function clearResults() {
  selectedResults.clear(); listedResults.clear(); results.replaceChildren(); syncActions();
}
async function activeOutlook() {
  const [tab] = await browser.tabs.query({active: true, currentWindow: true});
  let url;
  try { url = new URL(tab?.url); } catch { /* Missing host access or unsupported tab. */ }
  if (!url || url.protocol !== 'https:' || !allowedHosts.has(url.hostname)) throw new Error('Selecione uma aba do Outlook (outlook.cloud.microsoft, outlook.office.com, outlook.office365.com ou outlook.live.com). Se ela já está selecionada, confira a permissão da extensão para esse endereço no Firefox.');
  return tab;
}
async function call(tabId, action, value, initialize = false) {
  if (initialize) await browser.scripting.executeScript({target: {tabId}, files: ['content.js']});
  const [output] = await browser.scripting.executeScript({target: {tabId}, func: async (method, arg) => {
    try {
      if (!globalThis.emailResearch) throw new Error('A página foi recarregada. Colete os resultados novamente.');
      return {value: await globalThis.emailResearch[method](arg)};
    } catch (error) { return {error: error.message}; }
  }, args: [action, value ?? null]});
  if (!output?.result) throw new Error('Não foi possível ler a página do Outlook.');
  if (output.result.error) throw new Error(output.result.error);
  return output.result.value;
}
async function run(task) {
  if (busy) return;
  busy = true;
  document.querySelectorAll('button').forEach(button => button.disabled = true);
  syncActions();
  try { await task(); } catch (error) { status.textContent = error.message; }
  finally { busy = false; document.querySelectorAll('button').forEach(button => button.disabled = false); syncActions(); }
}
document.querySelector('#search').addEventListener('submit', event => {
  event.preventDefault();
  const query = document.querySelector('#query').value.trim();
  if (!query) return;
  run(async () => {
    const tab = await activeOutlook();
    clearResults();
    document.querySelector('#count').textContent = 'Resultados';
    await call(tab.id, 'prepare', query, true);
    status.textContent = 'Pesquisa preenchida. Clique no campo do Outlook e pressione Enter. Após carregar, use “Listar resultados da pesquisa”.';
  });
});
let stopRequested = false;
const stopButton = document.querySelector('#stop-collect');
stopButton.addEventListener('click', () => { stopRequested = true; stopButton.disabled = true; });
function appendResults(items, tab) {
  for (const item of items) {
    const card = document.createElement('article');
    const text = document.createElement('p');
    text.textContent = item.text;
    const open = document.createElement('button');
    open.textContent = 'Abrir mensagem no Outlook';
    open.addEventListener('click', () => run(async () => {
      await browser.tabs.update(tab.id, {active: true});
      status.textContent = 'Localizando mensagem na lista do Outlook…';
      await call(tab.id, 'open', item.token);
      status.textContent = 'Mensagem aberta no Outlook. A abertura pode marcá-la como lida, conforme sua configuração.';
    }));
    const label = document.createElement('label'); label.className = 'selection-label';
    const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.disabled = busy;
    label.append(checkbox, `Selecionar e-mail ${listedResults.size + 1} para coletar`);
    const state = document.createElement('p'); state.className = 'item-status'; state.textContent = 'Não coletado';
    listedResults.set(item.token, {item, tabId: tab.id, checkbox, state});
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) selectedResults.add(item.token); else selectedResults.delete(item.token);
      syncActions();
    });
    card.append(label, text, state, open);
    if (item.url) {
      const link = document.createElement('a');
      link.href = item.url; link.textContent = 'Link da mensagem'; link.target = '_blank'; link.rel = 'noopener noreferrer';
      card.append(document.createElement('br'), link);
    }
    results.append(card);
  }
}
document.querySelector('#collect').addEventListener('click', () => run(async () => {
  const tab = await activeOutlook();
  clearResults();
  document.querySelector('#count').textContent = 'Resultados';
  stopRequested = false;
  stopButton.hidden = false;
  stopButton.disabled = false;
  let total = 0;
  let reason = 'error';
  let started = false;
  try {
    await call(tab.id, 'startCollection', null, true);
    started = true;
    while (!stopRequested) {
      status.textContent = `Percorrendo a lista do Outlook… ${total} linhas coletadas. Aguarde sem mudar a pesquisa ou a pasta.`;
      const batch = await call(tab.id, 'collectNext');
      total = batch.total;
      appendResults(batch.items, tab);
      results.querySelectorAll('button').forEach(button => button.disabled = true);
      document.querySelector('#count').textContent = `${total} linhas coletadas`;
      if (batch.done) { reason = batch.reason; break; }
    }
    if (stopRequested) reason = 'cancelled';
    const messages = {
      'end-observed': 'Fim aparente da lista: o Outlook não carregou novas linhas nas últimas tentativas. Isso não garante uma busca exaustiva.',
      'no-scroll': 'Somente as linhas carregadas foram coletadas: não foi localizada uma lista com rolagem. Confira o Outlook.',
      stalled: 'Coleta parcial: a lista não atualizou após a rolagem. Aguarde o Outlook carregar e tente novamente.',
      limit: 'Coleta parcial: atingido o limite de 1.000 linhas ou 500 etapas. Refine a pesquisa para continuar.',
      cancelled: 'Coleta interrompida. Os resultados obtidos foram preservados.',
      changed: 'Coleta parcial: a página ou a pesquisa mudou. Refaça a coleta antes de abrir resultados.'
    };
    status.textContent = `${total} linhas coletadas. ${messages[reason] || 'Coleta parcial.'}`;
  } catch (error) {
    throw new Error(`Coleta parcial: ${total} linhas preservadas. ${error.message}`);
  } finally {
    if (started) {
      try { await call(tab.id, 'stopCollection'); } catch { /* Page may have closed. */ }
    }
    stopButton.hidden = true;
  }
}));

const collection = new Map();
const attachmentSources = new Map();
function renderCollection() {
  updateAttachmentSources();
  renderAttachmentMatches();
  document.querySelector('#saved-count').textContent = `Coleção: ${collection.size} fontes`;
  const emailCount = [...collection.values()].filter(record => record.kind !== 'attachment').length;
  document.querySelector('#collection-counter').textContent = `Coleção: ${emailCount} e-mails · ${collection.size - emailCount} anexos`;
  const saved = document.querySelector('#saved');
  saved.replaceChildren();
  let index = 0;
  for (const [key, record] of collection) {
    const card = document.createElement('article');
    const title = document.createElement('p');
    title.textContent = `Fonte ${++index} · ${record.kind === 'attachment' ? 'Anexo' : 'E-mail'} — ${record.title}`;
    const remove = document.createElement('button');
    remove.textContent = 'Remover da coleção';
    remove.disabled = busy;
    remove.addEventListener('click', () => { collection.delete(key); renderCollection(); });
    card.append(title);
    if (record.coveredSources?.length) {
      const details = document.createElement('details');
      const summary = document.createElement('summary'); summary.textContent = `${record.coveredSources.length} origem(ns) com texto já incluído`;
      const text = document.createElement('p'); text.textContent = record.coveredSources.map(item => `${item.title}\n${item.sourceUrl}`).join('\n\n');
      details.append(summary, text); card.append(details);
    }
    card.append(remove); saved.append(card);
  }
  syncActions();
}
document.querySelector('#select-all').addEventListener('change', event => {
  for (const [token, entry] of listedResults) {
    entry.checkbox.checked = event.target.checked;
    if (event.target.checked) selectedResults.add(token); else selectedResults.delete(token);
  }
  syncActions();
});
const stopBatchButton = document.querySelector('#stop-batch');
stopBatchButton.addEventListener('click', async () => {
  batchCancelled = true; stopBatchButton.disabled = true;
  status.textContent = 'Interrompendo a coleta… As fontes já adicionadas serão mantidas.';
  if (batchTabId !== null) {
    try { await call(batchTabId, 'cancelRead'); } catch { /* The tab may have closed. */ }
  }
});
document.querySelector('#collect-selected').addEventListener('click', () => run(async () => {
  const entries = [...listedResults].filter(([token]) => selectedResults.has(token)).map(([, entry]) => entry);
  if (!entries.length) return;
  batchCancelled = false;
  batchTabId = entries[0].tabId;
  stopBatchButton.hidden = false; stopBatchButton.disabled = false;
  try {
    await browser.tabs.update(batchTabId, {active: true});
    const summary = await emailBatch.run({
      items: entries,
      isCancelled: () => batchCancelled,
      read: entry => call(entry.tabId, 'openAndRead', entry.item.token),
      add: record => emailCollection.add(collection, record),
      onProgress(entry, index, total) {
        entry.state.textContent = 'Abrindo e aguardando a leitura…';
        status.textContent = `Coletando ${index} de ${total}. Aguarde sem mudar a pesquisa ou a mensagem no Outlook.`;
      },
      onResult(entry, result) {
        if (result.cancelled) entry.state.textContent = 'Interrompido; permanece selecionado para tentar novamente.';
        else if (result.error) entry.state.textContent = `Não coletado: ${result.error}`;
        else {
          selectedResults.delete(entry.item.token); entry.checkbox.checked = false;
          entry.state.textContent = result.outcome.covered ? 'Texto já incluído na coleção; origem preservada.' :
            result.outcome.replaced ? `Coletado; substituiu ${result.outcome.replaced} fonte(s) com texto contido.` : 'Coletado e adicionado à coleção.';
          renderCollection();
        }
      }
    });
    status.textContent = `${summary.stopped ? 'Coleta interrompida' : 'Coleta encerrada'}: ${summary.success} de ${entries.length} e-mails processados com sucesso; ${summary.errors} falha(s). ${selectedResults.size} permanecem selecionados. Coleção: ${collection.size} fontes após consolidação.`;
  } finally {
    batchTabId = null; stopBatchButton.hidden = true;
  }
}));
document.querySelector('#clear').addEventListener('click', () => {
  collection.clear(); renderCollection(); status.textContent = 'Coleção limpa.';
});
document.querySelector('#export').addEventListener('click', () => {
  if (!collection.size) { status.textContent = 'Adicione uma mensagem ou um anexo à coleção antes de exportar.'; return; }
  const text = [...collection.values()].map((record, index) =>
    `FONTE ${index + 1}\nTítulo: ${record.title}\nURL observada: ${record.sourceUrl}\nPesquisa no Outlook: ${record.query ?? ''}\nColetado em: ${record.capturedAt}\nEscopo: ${record.scope}${record.coveredSources?.length ? `\nOrigens com texto incluído: ${JSON.stringify(record.coveredSources)}` : ''}\n\n${record.text}`
  ).join('\n\n==============================\n\n');
  const url = URL.createObjectURL(new Blob([text], {type: 'text/plain;charset=utf-8'}));
  const link = document.createElement('a'); link.href = url; link.download = 'pesquisa-emails.txt';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  status.textContent = 'Exportação solicitada ao Firefox.';
});

function updateAttachmentSources() {
  const select = document.querySelector('#attachment-source');
  const previous = attachmentSources.get(select.value);
  attachmentSources.clear();
  select.replaceChildren(new Option('Sem vínculo com um e-mail', ''));
  for (const record of collection.values()) {
    if (record.kind === 'attachment') continue;
    const key = String(attachmentSources.size + 1);
    attachmentSources.set(key, record);
    select.add(new Option(record.title, key));
    if (record === previous) select.value = key;
  }
}
function renderAttachmentMatches() {
  const target = document.querySelector('#attachment-results');
  target.replaceChildren();
  const query = document.querySelector('#attachment-query').value.trim();
  const attachments = [...collection.values()].filter(record => record.kind === 'attachment');
  const matches = attachments.filter(record => attachmentReader.matches(record, query));
  const summary = document.createElement('p');
  summary.textContent = query ? `${matches.length} de ${attachments.length} anexos contêm o termo no título ou texto extraído.` : `${attachments.length} anexos disponíveis para pesquisa.`;
  target.append(summary);
  for (const record of matches) {
    const card = document.createElement('article');
    const heading = document.createElement('h3'); heading.textContent = record.title;
    const scope = document.createElement('p'); scope.textContent = record.scope;
    const details = document.createElement('details');
    const label = document.createElement('summary'); label.textContent = 'Conferir texto extraído';
    const text = document.createElement('pre'); text.textContent = record.text;
    const remove = document.createElement('button'); remove.textContent = 'Remover anexo da coleção'; remove.disabled = busy;
    remove.addEventListener('click', () => {
      if (busy) return;
      for (const [key, item] of collection) if (item === record) collection.delete(key);
      renderCollection(); status.textContent = 'Anexo removido da coleção.';
    });
    details.append(label, text); card.append(heading, scope, details, remove); target.append(card);
  }
}
document.querySelector('#attachment-query').addEventListener('input', renderAttachmentMatches);
document.querySelector('#import-attachments').addEventListener('click', () => run(async () => {
  const files = [...document.querySelector('#attachment-files').files];
  if (!files.length) throw new Error('Selecione os arquivos de anexos baixados do Outlook.');
  const origin = attachmentSources.get(document.querySelector('#attachment-source').value);
  const report = document.querySelector('#attachment-status');
  const messages = [];
  const capturedAt = new Date().toISOString();
  for (const file of files) {
    if (collection.size >= 50) { messages.push('Limite de 50 fontes atingido. Exporte e limpe a coleção para continuar.'); break; }
    status.textContent = `Lendo ${file.name}…`;
    try {
      const result = await attachmentReader.read(file);
      const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map(byte => byte.toString(16).padStart(2, '0')).join('');
      const key = JSON.stringify(['attachment', origin?.sourceUrl || '', file.name, digest]);
      const record = {kind: 'attachment', title: file.name, text: result.text,
        sourceUrl: origin?.sourceUrl || 'Arquivo local; e-mail de origem não informado',
        query: origin?.query || null, capturedAt,
        scope: `Anexo importado localmente. ${origin ? `Vínculo informado pelo usuário: ${origin.title}.` : 'Sem vínculo com e-mail.'} Texto extraído, sem OCR; imagens e formatação não incluídas. ${result.notes.join(' ')}`};
      const duplicate = collection.has(key);
      collection.set(key, record);
      messages.push(`${file.name}: ${duplicate ? 'já estava na coleção' : 'adicionado'}${result.notes.length ? ' — ' + result.notes.join(' ') : ''}.`);
      renderCollection();
    } catch (error) { messages.push(`${file.name}: não importado — ${error.message}`); }
    report.textContent = messages.join('\n');
  }
  report.textContent = messages.join('\n');
  status.textContent = 'Leitura dos arquivos encerrada. Confira o resultado de cada arquivo na seção Anexos.';
}));

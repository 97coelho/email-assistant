const allowedHosts = new Set(['outlook.office.com', 'outlook.office365.com', 'outlook.live.com', 'outlook.cloud.microsoft']);
const status = document.querySelector('#status');
const results = document.querySelector('#results');
let dedicated = null;
let panelWindowId = null;
let transferred = null;
let windowModeError = null;
let busy = true;
let storageError = null;
let archiveStore;
let revision = 0;
let captures = new Map();
let previousQueue = [];
let hasNewListing = false;
const selectedResults = new Set();
const listedResults = new Map();
let batchTabId = null;
let batchCancelled = false;
let attachmentAbort = null;
function syncActions() {
  const collect = document.querySelector('#collect-selected');
  collect.disabled = busy || Boolean(storageError || transferred || windowModeError) || !selectedResults.size;
  collect.textContent = `Coletar selecionados (${selectedResults.size})`;
  document.querySelectorAll('#results input[type=checkbox], #select-all, #collect-attachments').forEach(input => input.disabled = busy || Boolean(transferred || windowModeError));
  const all = document.querySelector('#select-all');
  all.checked = listedResults.size > 0 && selectedResults.size === listedResults.size;
  all.indeterminate = selectedResults.size > 0 && selectedResults.size < listedResults.size;
}
function clearResults() {
  hasNewListing = true; previousQueue = []; renderPreviousQueue();
  selectedResults.clear(); listedResults.clear(); results.replaceChildren(); syncActions();
}
function queueSnapshot() {
  if (!hasNewListing) return previousQueue;
  return [...listedResults.values()].map(entry => ({text: entry.item.text, url: entry.item.url || null,
    selected: selectedResults.has(entry.item.token), status: entry.state.textContent,
    captureId: entry.captureId || null, attachments: entry.attachments || null}));
}
async function persist({next = captures, queue = queueSnapshot()} = {}) {
  const additions = [...next.values()].filter(record => !captures.has(record.id));
  const removals = [...captures.keys()].filter(id => !next.has(id));
  try {
    revision = await archiveStore.commit({revision, additions, removals, queue, order: [...next.keys()]});
    captures = next;
    document.querySelector('#storage-status').textContent = `${captures.size} capturas originais salvas neste Firefox.`;
  } catch (error) {
    storageError = `Falha de armazenamento: ${error.message} Reabra o painel para restaurar o último estado salvo. A coleta foi interrompida.`;
    document.querySelector('#storage-status').textContent = storageError;
    throw new Error(storageError);
  }
}
function showProjection(view = emailArchive.project(captures)) {
  collection.clear();
  for (const [key, record] of view) collection.set(key, record);
  renderCollection();
}
async function addCapture(record, entry) {
  const original = await emailArchive.capture(record);
  if (captures.has(original.id)) return {covered: true, replaced: 0};
  const next = new Map(captures); next.set(original.id, original);
  emailArchive.size(next);
  const view = emailArchive.extend(collection, original);
  const covering = [...view.values()].find(item => item.captureIds.includes(original.id));
  const outcome = {covered: covering.id !== original.id, replaced: Math.max(0, collection.size + 1 - view.size)};
  const queue = queueSnapshot();
  if (entry) {
    const position = [...listedResults.values()].indexOf(entry);
    queue[position] = {...queue[position], selected: false, status: 'Coletado; captura original salva.', captureId: original.id};
  }
  await persist({next, queue});
  if (entry) entry.captureId = original.id;
  showProjection(view);
  return outcome;
}
async function removeCaptureGroup(key) {
  const ids = collection.get(key)?.captureIds || [];
  const next = new Map(captures);
  for (const id of ids) next.delete(id);
  const view = emailArchive.project(next);
  await persist({next}); showProjection(view);
  status.textContent = 'Fonte e suas capturas originais removidas da coleção.';
}
async function activeOutlook() {
  if (dedicated) return emailDedicated.target(browser, dedicated, panelWindowId);
  const [tab] = await browser.tabs.query({active: true, currentWindow: true});
  let url;
  try { url = new URL(tab?.url); } catch { /* Missing host access or unsupported tab. */ }
  if (!url || url.protocol !== 'https:' || !allowedHosts.has(url.hostname)) throw new Error('Selecione uma aba do Outlook (outlook.cloud.microsoft, outlook.office.com, outlook.office365.com ou outlook.live.com). Se ela já está selecionada, confira a permissão da extensão para esse endereço no Firefox.');
  return tab;
}
async function call(tabId, action, value, initialize = false) {
  if (dedicated) {
    if (tabId !== dedicated.tabId) throw new Error('Janela dedicada: resultado pertence a outra aba. Liste novamente.');
    await emailDedicated.target(browser, dedicated, panelWindowId);
  }
  if (initialize) await browser.scripting.executeScript({target: {tabId}, files: ['content.js']});
  const [output] = await browser.scripting.executeScript({target: {tabId}, func: async (method, arg) => {
    try {
      if (!globalThis.emailResearch) throw new Error('A página foi recarregada. Colete os resultados novamente.');
      return {value: await globalThis.emailResearch[method](arg)};
    } catch (error) { return {error: error.message}; }
  }, args: [action, value ?? null]});
  if (!output?.result) throw new Error('Não foi possível ler a página do Outlook.');
  if (output.result.error) throw new Error(output.result.error);
  if (dedicated) await emailDedicated.target(browser, dedicated, panelWindowId);
  return output.result.value;
}
async function run(task) {
  if (busy) return;
  if (storageError || windowModeError) { status.textContent = storageError || windowModeError; return; }
  if (transferred) { status.textContent = 'Continue no painel da janela dedicada. Use “Mostrar janela de coleta”.'; return; }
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
    await persist();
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
      if (!dedicated) await browser.tabs.update(tab.id, {active: true});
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
      run(() => persist());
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
  await persist();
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
      await persist();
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
    remove.addEventListener('click', () => run(() => removeCaptureGroup(key)));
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
  run(() => persist());
});
const stopBatchButton = document.querySelector('#stop-batch');
stopBatchButton.addEventListener('click', async () => {
  batchCancelled = true; attachmentAbort?.abort(); stopBatchButton.disabled = true;
  status.textContent = 'Interrompendo a coleta… As fontes já adicionadas serão mantidas.';
  if (batchTabId !== null) {
    try { await callAttachments(batchTabId, 'cancel'); } catch { /* Target may be unavailable. */ }
    try { await call(batchTabId, 'cancelRead'); } catch { /* The tab may have closed. */ }
  }
});
document.querySelector('#collect-selected').addEventListener('click', () => run(async () => {
  const entries = [...listedResults].filter(([token]) => selectedResults.has(token)).map(([, entry]) => entry);
  if (!entries.length) return;
  batchCancelled = false;
  const includeAttachments = document.querySelector('#collect-attachments').checked;
  batchTabId = entries[0].tabId;
  stopBatchButton.hidden = false; stopBatchButton.disabled = false;
  try {
    if (dedicated) await emailDedicated.target(browser, dedicated, panelWindowId);
    else await browser.tabs.update(batchTabId, {active: true});
    const summary = await emailBatch.run({
      items: entries,
      isCancelled: () => batchCancelled,
      read: entry => call(entry.tabId, 'openAndRead', entry.item.token),
      add: (record, entry) => addCapture(record, entry),
      async onProgress(entry, index, total) {
        entry.state.textContent = 'Abrindo e aguardando a leitura…';
        await persist();
        status.textContent = `Coletando ${index} de ${total}. ${dedicated ? 'Você pode trabalhar em outra janela; mantenha esta aba e o painel abertos.' : 'Aguarde sem mudar a pesquisa ou a mensagem no Outlook.'}`;
      },
      async onResult(entry, result) {
        if (result.cancelled) entry.state.textContent = 'Interrompido; permanece selecionado para tentar novamente.';
        else if (result.error) entry.state.textContent = `Não coletado: ${result.error}`;
        else {
          selectedResults.delete(entry.item.token); entry.checkbox.checked = false;
          entry.state.textContent = result.outcome.covered ? 'Texto já incluído na coleção; origem preservada.' :
            result.outcome.replaced ? `Coletado; substituiu ${result.outcome.replaced} fonte(s) com texto contido.` : 'Coletado e adicionado à coleção.';
          renderCollection();
          if (includeAttachments) await collectMessageAttachments(entry);
        }
        if (!storageError && (result.error || result.cancelled)) await persist();
      }
    });
    status.textContent = `${summary.stopped ? 'Coleta interrompida' : 'Coleta encerrada'}: ${summary.success} de ${entries.length} e-mails processados com sucesso; ${summary.errors} falha(s). ${selectedResults.size} permanecem selecionados. Coleção: ${collection.size} fontes após consolidação.`;
  } finally {
    batchTabId = null; stopBatchButton.hidden = true;
  }
}));
document.querySelector('#clear').addEventListener('click', () => run(async () => {
  await persist({next: new Map()}); showProjection(); status.textContent = 'Coleção e capturas originais limpas.';
}));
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
    if (record.id === previous?.id) select.value = key;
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
    remove.addEventListener('click', () => run(() => removeCaptureGroup(record.id)));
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

    status.textContent = `Lendo ${file.name}…`;
    try {
      const result = await attachmentReader.read(file);
      const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map(byte => byte.toString(16).padStart(2, '0')).join('');
      const record = {kind: 'attachment', title: file.name, text: result.text, parentId: origin?.id || null, fileHash: digest,
        sourceUrl: origin?.sourceUrl || null,
        query: origin?.query || null, capturedAt,
        scope: `Anexo importado localmente. ${origin ? `Vínculo informado pelo usuário: ${origin.title}.` : 'Sem vínculo com e-mail.'} Texto extraído, sem OCR; imagens e formatação não incluídas. ${result.notes.join(' ')}`};
      const duplicate = (await addCapture(record)).covered;
      messages.push(`${file.name}: ${duplicate ? 'já estava na coleção' : 'adicionado'}${result.notes.length ? ' — ' + result.notes.join(' ') : ''}.`);
      renderCollection();
    } catch (error) { messages.push(`${file.name}: não importado — ${error.message}`); if (storageError) break; }
    report.textContent = messages.join('\n');
  }
  report.textContent = messages.join('\n');
  status.textContent = 'Leitura dos arquivos encerrada. Confira o resultado de cada arquivo na seção Anexos.';
}));

function download(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], {type}));
  const link = document.createElement('a'); link.href = url; link.download = name;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
document.querySelector('#export-jsonl').addEventListener('click', () => {
  if (!captures.size) { status.textContent = 'A coleção está vazia.'; return; }
  download(emailArchive.jsonl(captures), 'pesquisa-emails.jsonl', 'application/x-ndjson;charset=utf-8');
  status.textContent = 'Exportação das capturas originais solicitada ao Firefox.';
});
document.querySelector('#import-jsonl').addEventListener('click', () => run(async () => {
  const file = document.querySelector('#jsonl-file').files[0];
  if (!file) throw new Error('Selecione um arquivo JSONL exportado pela extensão.');
  if (file.size > 101 * 1024 * 1024) throw new Error('JSONL excede 101 MB.');
  const imported = await emailArchive.parse(await file.text());
  const next = new Map(captures);
  for (const [id, record] of imported) {
    if (next.has(id) && JSON.stringify(next.get(id)) !== JSON.stringify(record)) throw new Error('ID existente com conteúdo diferente; importação cancelada.');
    next.set(id, record);
  }
  emailArchive.size(next);
  const view = emailArchive.project(next);
  const added = next.size - captures.size;
  await persist({next}); showProjection(view);
  status.textContent = `${added} capturas importadas. IDs já existentes foram preservados.`;
}));
function renderPreviousQueue() {
  const target = document.querySelector('#previous-queue');
  target.replaceChildren();
  target.hidden = !previousQueue.length;
  if (!previousQueue.length) return;
  const summary = document.createElement('summary');
  summary.textContent = `Última listagem: ${previousQueue.length} resultados. Para continuar a coleta, liste novamente no Outlook.`;
  target.append(summary);
  for (const entry of previousQueue) {
    const text = document.createElement('p');
    text.textContent = `${entry.text} — ${entry.status}${entry.selected ? ' — Pendente: exige nova listagem.' : ''}${entry.attachments ? '\nAnexos: ' + entry.attachments.status + '\n' + entry.attachments.items.map(item => item.name + ': ' + item.status).join('\n') : ''}`;
    target.append(text);
  }
}
async function initializeArchive() {
  document.querySelectorAll('button').forEach(button => button.disabled = true);
  try {
    try {
      dedicated = emailDedicated.binding(location.search);
      panelWindowId = (await browser.windows.getCurrent()).id;
      if (dedicated && panelWindowId !== dedicated.windowId) throw new Error('Janela dedicada: este painel foi aberto fora da janela de coleta.');
      document.querySelector('#dedicated-status').textContent = dedicated
        ? 'Janela de coleta vinculada. Trabalhe em outra janela; mantenha este painel e esta aba do Outlook abertos, sem minimizar.'
        : 'Crie uma janela exclusiva para coletar enquanto usa o e-mail em outra janela.';
      document.querySelector('#dedicated-window').textContent = dedicated ? 'Mostrar aba de coleta' : 'Abrir janela dedicada';
    } catch (error) {
      windowModeError = error.message;
      document.querySelector('#dedicated-status').textContent = windowModeError;
    }
    archiveStore = await emailArchive.open();
    const saved = await archiveStore.load();
    emailArchive.size(saved.captures);
    const view = emailArchive.project(saved.captures);
    captures = saved.captures; revision = saved.state.revision;
    previousQueue = saved.state.queue;
    renderPreviousQueue(); showProjection(view);
    document.querySelector('#storage-status').textContent = `${captures.size} capturas originais restauradas neste Firefox.`;
    if (captures.size || previousQueue.length) status.textContent = 'Coleção restaurada. Para coletar mais mensagens, liste novamente os resultados no Outlook.';
  } catch (error) {
    storageError = `Falha de armazenamento: ${error.message} Reabra o painel para tentar novamente.`;
    document.querySelector('#storage-status').textContent = storageError;
  } finally {
    busy = false; document.querySelectorAll('button').forEach(button => button.disabled = false); syncActions();
  }
}
const archiveReady = initializeArchive();

document.querySelector('#dedicated-window').addEventListener('click', async () => {
  if (busy) return;
  const existing = dedicated || transferred;
  if (existing) {
    try {
      const tab = await browser.tabs.get(existing.tabId);
      if (tab.windowId !== existing.windowId) throw new Error('A aba de coleta foi movida. Reabra o painel para criar outra janela.');
      await browser.tabs.update(existing.tabId, {active: true});
      await browser.windows.update(existing.windowId, {focused: true});
      await browser.sidebarAction.open();
    } catch (error) { status.textContent = `Não foi possível mostrar a coleta: ${error.message} Reabra o painel se a janela foi fechada.`; }
    return;
  }
  await run(async () => {
    const source = await activeOutlook();
    // Finish outstanding commits before another sidebar restores the archive.
    const session = await emailDedicated.create(browser, source);
    transferred = session;
    document.querySelector('#dedicated-window').textContent = 'Mostrar janela de coleta';
    document.querySelector('#dedicated-status').textContent = 'Coleta transferida para a janela dedicada. Prepare e liste a pesquisa no painel dessa janela; a seleção antiga não é transferida.';
    status.textContent = 'Janela criada. Abra “Pesquisa de e-mails” pelo ícone da extensão na nova janela e confira a pesquisa antes de listar.';
    // open() applies to the focused window and needs the original user gesture.
    try {
      const focused = await browser.windows.getLastFocused();
      if (focused.id === session.windowId) await browser.sidebarAction.open();
    } catch { /* The toolbar action opens it if Firefox no longer accepts the gesture. */ }
  });
});

async function callAttachments(tabId, method, value = null) {
  if (dedicated) {
    if (tabId !== dedicated.tabId) throw new Error('Janela dedicada: anexo pertence a outra aba.');
    await emailDedicated.target(browser, dedicated, panelWindowId);
  }
  await browser.scripting.executeScript({target: {tabId}, files: ['content.js', 'content-attachments.js']});
  const [output] = await browser.scripting.executeScript({target: {tabId}, func: async (method, value) => {
    try { return {value: await globalThis.emailResearchAttachments[method](value)}; }
    catch (error) { return {error: error.message}; }
  }, args: [method, value]});
  if (!output?.result) throw new Error('Não foi possível consultar os anexos nessa aba.');
  if (output.result.error) throw new Error(output.result.error);
  if (dedicated) await emailDedicated.target(browser, dedicated, panelWindowId);
  return output.result.value;
}
document.querySelector('#diagnose-attachments').addEventListener('click', () => run(async () => {
  const tab = await activeOutlook();
  const report = await callAttachments(tab.id, 'scan');
  document.querySelector('#attachment-diagnostic').textContent = [report.note,
    ...report.items.map(item => `${item.name}: ${item.reason}`), report.limited ? 'Lista limitada a 50 anexos por mensagem.' : ''].filter(Boolean).join('\n');
  status.textContent = 'Diagnóstico concluído. Confira o resultado na seção Anexos; nenhum arquivo foi baixado.';
}));
async function collectMessageAttachments(entry) {
  const origin = captures.get(entry.captureId);
  entry.attachments = {status: 'Identificação pendente', items: []};
  await persist();
  try {
    if (batchCancelled) throw new Error('Anexos interrompidos; importação manual pendente.');
    const report = await callAttachments(entry.tabId, 'scan', {text: origin.texto_original, sourceUrl: origin.sourceUrl, query: origin.query});
    entry.attachments = {status: report.note, limited: report.limited, items: report.items.map(item => ({name: item.name, status: item.available ? 'Pendente' : item.reason}))};
    await persist();
    for (const [index, item] of report.items.entries()) {
      if (batchCancelled) break;
      if (!item.available) continue;
      const state = entry.attachments.items[index];
      state.status = 'Obtendo arquivo e extraindo texto'; await persist();
      status.textContent = `E-mail salvo. Extraindo anexo ${index + 1} de ${report.items.length}: ${item.name}`;
      try {
        const result = await callAttachments(entry.tabId, 'obtain', item.token);
        if (batchCancelled) break;
        const bytes = Uint8Array.from(atob(result.base64), char => char.charCodeAt(0));
        const file = new File([bytes], result.name);
        attachmentAbort = new AbortController();
        const extracted = await attachmentReader.read(file, attachmentAbort.signal);
        if (batchCancelled) break;
        const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(byte => byte.toString(16).padStart(2, '0')).join('');
        state.status = 'Texto extraído e salvo';
        await addCapture({kind: 'attachment', title: result.name, text: extracted.text, parentId: origin.id, fileHash: digest,
          sourceUrl: origin.sourceUrl, query: origin.query, capturedAt: new Date().toISOString(),
          scope: `Anexo obtido de controle reconhecido na leitura de ${origin.title}. A leitura pode incluir histórico de conversa. ${extracted.notes.join(' ')}`});
        state.status = 'Texto extraído e salvo';
      } catch (error) {
        state.status = `Não extraído: ${error.message}`;
        if (/armazenamento|Limite de|Janela dedicada|mensagem mudou/.test(error.message)) { batchCancelled = true; throw error; }
      } finally { attachmentAbort = null; }
      if (!storageError) await persist();
    }
    if (batchCancelled) entry.attachments.status = 'Coleta de anexos interrompida; confira os pendentes e importe manualmente.';
  } catch (error) {
    entry.attachments.status = error.message;
    if (/armazenamento|Limite de|Janela dedicada|mensagem mudou/.test(error.message)) batchCancelled = true;
  }
  const saved = entry.attachments.items.filter(item => item.status === 'Texto extraído e salvo').length;
  entry.state.textContent += ` Anexos: ${saved} extraído(s), ${entry.attachments.items.length - saved} pendente(s)/não extraído(s). ${entry.attachments.status}`;
  document.querySelector('#attachment-status').textContent = entry.attachments.items.map(item => `${item.name}: ${item.status}`).join('\n') || entry.attachments.status;
  if (!storageError) await persist();
}

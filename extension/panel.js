const allowedHosts = new Set(['outlook.office.com', 'outlook.office365.com', 'outlook.live.com', 'outlook.cloud.microsoft']);
const status = document.querySelector('#status');
const results = document.querySelector('#results');
let busy = false;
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
  try { await task(); } catch (error) { status.textContent = error.message; }
  finally { busy = false; document.querySelectorAll('button').forEach(button => button.disabled = false); }
}
document.querySelector('#search').addEventListener('submit', event => {
  event.preventDefault();
  const query = document.querySelector('#query').value.trim();
  if (!query) return;
  run(async () => {
    const tab = await activeOutlook();
    results.replaceChildren();
    document.querySelector('#count').textContent = 'Resultados';
    await call(tab.id, 'prepare', query, true);
    status.textContent = 'Pesquisa preenchida. Clique no campo do Outlook e pressione Enter. Após carregar, use “Percorrer e coletar resultados”.';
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
    card.append(text, open);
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
  results.replaceChildren();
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
const preview = document.querySelector('#preview');
function renderCollection() {
  updateAttachmentSources();
  renderAttachmentMatches();
  document.querySelector('#saved-count').textContent = `Coleção: ${collection.size} fontes`;
  const saved = document.querySelector('#saved');
  saved.replaceChildren();
  for (const [key, record] of collection) {
    const card = document.createElement('article');
    const title = document.createElement('p');
    title.textContent = record.title;
    const remove = document.createElement('button');
    remove.textContent = 'Remover da coleção';
    remove.disabled = busy;
    remove.addEventListener('click', () => { collection.delete(key); renderCollection(); });
    card.append(title, remove); saved.append(card);
  }
}
document.querySelector('#read').addEventListener('click', () => run(async () => {
  preview.replaceChildren();
  const tab = await activeOutlook();
  status.textContent = 'Lendo os corpos de mensagem expandidos…';
  const record = await call(tab.id, 'read', null, true);
  const title = document.createElement('h3'); title.textContent = record.title;
  const description = document.createElement('p'); description.textContent = `${record.blockCount} bloco(s). ${record.scope}`;
  const body = document.createElement('pre'); body.textContent = record.text;
  const add = document.createElement('button'); add.textContent = 'Adicionar leitura à coleção';
  add.addEventListener('click', () => {
    const key = JSON.stringify([record.sourceUrl, record.text]);
    if (!collection.has(key) && collection.size >= 50) { status.textContent = 'Limite de 50 fontes. Exporte e limpe a coleção para continuar.'; return; }
    collection.set(key, record); renderCollection();
    status.textContent = 'Leitura adicionada. Leituras idênticas da mesma URL não são duplicadas.';
  });
  preview.append(title, description, body, add);
  status.textContent = 'Texto extraído. Confira o título e o conteúdo abaixo antes de adicionar à coleção. O título é identificado por heurística.';
}));
document.querySelector('#clear').addEventListener('click', () => {
  collection.clear(); renderCollection(); status.textContent = 'Coleção limpa.';
});
document.querySelector('#export').addEventListener('click', () => {
  if (!collection.size) { status.textContent = 'Adicione uma mensagem ou um anexo à coleção antes de exportar.'; return; }
  const text = [...collection.values()].map((record, index) =>
    `FONTE ${index + 1}\nTítulo: ${record.title}\nURL observada: ${record.sourceUrl}\nPesquisa no Outlook: ${record.query ?? ''}\nColetado em: ${record.capturedAt}\nEscopo: ${record.scope}\n\n${record.text}`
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
    details.append(label, text); card.append(heading, scope, details); target.append(card);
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

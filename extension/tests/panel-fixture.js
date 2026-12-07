/* Appended only to the temporary test package. No real Outlook account is used. */
globalThis.seedTestCollection = async () => {
  await archiveReady;
  await addCapture( {title:'E-mail de exemplo', text:'Texto do e-mail', sourceUrl:'https://outlook.cloud.microsoft/mail/id/test', query:'Processo', capturedAt:'2026-09-09T00:00:00Z', scope:'Teste'});
  renderCollection();
};
globalThis.seedBatch = async records => {
  await archiveReady;
  await persist({next: new Map()}); showProjection(); clearResults();
  document.querySelector('#synthetic-outlook')?.remove();
  const fixture = document.createElement('div'); fixture.id = 'synthetic-outlook';
  const input = document.createElement('input'); input.setAttribute('aria-label', 'Pesquisar no Outlook'); input.value = 'Teste';
  const list = document.createElement('div'); list.setAttribute('role', 'listbox');
  const pane = document.createElement('div'); pane.setAttribute('data-app-section', 'ReadingPane');
  const heading = document.createElement('div'); heading.setAttribute('role', 'heading'); heading.textContent = 'Anterior';
  const body = document.createElement('div'); body.setAttribute('role', 'document'); body.textContent = 'Mensagem anterior, ainda não substituída';
  pane.append(heading, body);
  fixture.append(input, list, pane); document.body.append(fixture);
  for (const [index, record] of records.entries()) {
    const row = document.createElement('div'); row.setAttribute('role', 'option'); row.setAttribute('data-itemid', `fixture-${index}`);
    row.textContent = `Mensagem ${index + 1}`; row.setAttribute('aria-selected', 'false');
    row.addEventListener('click', () => {
      for (const node of list.children) node.setAttribute('aria-selected', 'false');
      row.setAttribute('aria-selected', 'true');
      location.hash = `message-${index}`;
      setTimeout(() => { heading.textContent = row.textContent; body.textContent = record.text; }, record.delay || 300);
    });
    list.append(row);
  }
  const items = emailResearch.collect();
  const byToken = new Map(items.map((item, index) => [item.token, records[index]]));
  call = async (_tabId, action, token) => {
    if (action === 'openAndRead' && byToken.get(token)?.fail) throw new Error('Falha individual simulada');
    return emailResearch[action](token);
  };
  const [tab] = await browser.tabs.query({active: true, currentWindow: true});
  appendResults(items, tab); syncActions();
};
globalThis.archiveTestState = {
  get captures() { return captures; },
  get collection() { return collection; },
  get store() { return archiveStore; }
};

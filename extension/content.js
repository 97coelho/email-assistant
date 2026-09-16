/* Selectors are intentionally isolated: Outlook's DOM is not a public API. */
(() => {
  if (globalThis.emailResearch?.version === "0.5.0") return;
  const visible = el => Boolean(el.getClientRects().length) && getComputedStyle(el).visibility !== 'hidden';
  const rows = () => {
    const selectors = ['[role="listbox"] [role="option"]', '[data-app-section="MessageList"] [role="row"]', '[role="main"] [role="row"][data-convid]'];
    for (const selector of selectors) {
      const found = [...document.querySelectorAll(selector)].filter(el => visible(el) && el.innerText.trim());
      if (found.length) return found;
    }
    return [];
  };
  const fingerprint = row => row.innerText.replace(/[\uE000-\uF8FF]/g, '').replace(/\s+/g, ' ').trim();
  const searchValue = () => {
    const input = [...document.querySelectorAll('input')].filter(visible).find(el => /search|pesquis|buscar/i.test([el.getAttribute('aria-label'), el.placeholder, el.name].join(' ')));
    return input?.value.trim() ?? null;
  };
  const scrollContainer = row => {
    for (let el = row?.parentElement; el && el !== document.body; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    }
    return null;
  };
  const pause = () => new Promise(resolve => setTimeout(resolve, 200));
  let captured = new Map();
  let scan = null;
  const rowId = row => row.getAttribute?.('data-itemid') || row.getAttribute?.('data-convid') || safeLink(row);
  const remember = (row, query) => {
    const token = crypto.randomUUID();
    captured.set(token, {fingerprint: fingerprint(row), id: rowId(row), query,
      top: scrollContainer(row)?.scrollTop});
    return {token, text: row.innerText.trim().slice(0, 6000), url: safeLink(row)};
  };
  const finishScan = reason => {
    if (scan && !scan.done) {
      scan.done = true;
      scan.reason = reason;
      if (scan.container) scan.container.scrollTop = scan.originalTop;
    }
  };
  const safeLink = row => {
    for (const anchor of row.querySelectorAll('a[href]')) {
      try {
        const url = new URL(anchor.getAttribute('href'), location.href);
        if (url.origin === location.origin && /\/mail\/(?:[^/]+\/)?(?:id|deeplink\/read)\//.test(url.pathname)) return url.href;
      } catch { /* Ignore malformed links. */ }
    }
    return null;
  };
  const messageBodies = () => {
    // Prefer explicit message bodies. Never fall back to the whole page.
    const selectors = ['[data-app-section="MailReadCompose"] [role="document"]', '[data-app-section="ReadingPane"] [role="document"]', '[role="document"]', '.allowTextSelection'];
    let bodies = [];
    for (const selector of selectors) {
      bodies = [...document.querySelectorAll(selector)].filter(el => visible(el) && el.innerText?.trim() && !el.closest('[contenteditable="true"], [role="textbox"], [role="listbox"]'));
      bodies = bodies.filter(el => !bodies.some(other => other !== el && other.contains(el)));
      if (bodies.length) break;
    }
    return bodies;
  };
  let readGeneration = 0;
  globalThis.emailResearch = {
    version: '0.5.0',
    read() {
      const bodies = messageBodies();
      if (!bodies.length) throw new Error('Corpo da mensagem não localizado. Abra um e-mail, expanda seu conteúdo e aguarde o carregamento antes de tentar novamente.');
      const blocks = [...new Set(bodies.map(el => el.innerText.trim()))];
      const text = blocks.join('\n\n--- Bloco de mensagem ---\n\n');
      if (text.length > 500000) throw new Error('Conteúdo muito grande para esta versão. Expanda menos mensagens da conversa e tente novamente.');
      const headings = [...document.querySelectorAll('[data-app-section="MailReadCompose"] [role="heading"], [data-app-section="ReadingPane"] [role="heading"], h1, h2')].filter(visible);
      return {
        title: headings.map(el => el.innerText?.trim()).find(Boolean) || document.title || 'Mensagem aberta',
        text,
        sourceUrl: location.href,
        query: searchValue(),
        capturedAt: new Date().toISOString(),
        blockCount: blocks.length,
        scope: 'Texto renderizado dos corpos expandidos; pode incluir histórico citado. Não inclui anexos nem mensagens recolhidas.'
      };
    },
    prepare(query) {
      const candidates = [...document.querySelectorAll('input')].filter(visible);
      const input = candidates.find(el => /search|pesquis|buscar/i.test([el.getAttribute('aria-label'), el.placeholder, el.getAttribute('name')].filter(Boolean).join(' ')));
      if (!input) throw new Error('Campo de pesquisa não localizado. Pesquise manualmente no Outlook e use “Listar resultados da pesquisa”.');
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, query);
      input.dispatchEvent(new Event('input', {bubbles: true}));
      input.dispatchEvent(new Event('change', {bubbles: true}));
      return true;
    },
    collect() {
      captured = new Map();
      return rows().slice(0, 100).map(row => remember(row, searchValue()));
    },
    startCollection() {
      if (scan && !scan.done) {
        if (Date.now() - scan.touched < 10000) throw new Error('Já existe uma coleta em andamento nesta aba. Aguarde alguns segundos e tente novamente.');
        finishScan('cancelled');
      }
      const container = scrollContainer(rows()[0]);
      captured = new Map();
      scan = {container, originalTop: container?.scrollTop, query: searchValue(),
        page: location.href, touched: Date.now(), seen: new Set(), steps: 0, idle: 0, done: false, reason: null};
      if (container) container.scrollTop = 0;
      return true;
    },
    stopCollection() {
      finishScan('cancelled');
      return true;
    },
    async collectNext() {
      if (!scan) throw new Error('Inicie uma nova coleta.');
      scan.touched = Date.now();
      if (scan.done) return {items: [], total: scan.seen.size, done: true, reason: scan.reason};
      await new Promise(resolve => setTimeout(resolve, 500));
      if (scan.done) return {items: [], total: scan.seen.size, done: true, reason: scan.reason};
      if (scan.query !== searchValue() || scan.page !== location.href) {
        scan.container = null;
        finishScan('changed');
        return {items: [], total: scan.seen.size, done: true, reason: scan.reason};
      }
      if (!scan.container) {
        scan.container = scrollContainer(rows()[0]);
        if (scan.container) { scan.originalTop = scan.container.scrollTop; scan.container.scrollTop = 0; scan.idle = 0; return {items: [], total: scan.seen.size, done: false, reason: null}; }
      }
      const currentRows = rows();
      const bounds = scan.container?.getBoundingClientRect?.();
      const windowRows = bounds ? currentRows.filter(row => {
        const rect = row.getBoundingClientRect();
        return rect.bottom > bounds.top && rect.top < bounds.bottom;
      }) : currentRows;
      const windowKey = JSON.stringify(windowRows.map(row => rowId(row) || fingerprint(row)));
      // Do not keep scrolling past an unchanged virtual window while it loads.
      if (scan.container && scan.lastTop !== undefined && scan.container.scrollTop !== scan.lastTop &&
          (!windowRows.length || windowKey === scan.lastWindow)) {
        scan.renderWait = (scan.renderWait || 0) + 1;
        if (scan.renderWait >= 6) finishScan('stalled');
        return {items: [], total: scan.seen.size, done: scan.done, reason: scan.reason};
      }
      scan.renderWait = 0;
      scan.lastTop = scan.container?.scrollTop;
      scan.lastWindow = windowKey;
      const items = [];
      for (const row of currentRows) {
        const key = rowId(row) || fingerprint(row);
        if (scan.seen.has(key)) continue;
        if (scan.seen.size >= 1000) { finishScan('limit'); break; }
        scan.seen.add(key);
        items.push(remember(row, scan.query));
      }
      scan.steps++;
      if (!scan.done) {
        const container = scan.container;
        if (!container) { if (++scan.idle >= 6) finishScan('no-scroll'); }
        else if (container.isConnected === false) finishScan('changed');
        else if (scan.steps >= 500) finishScan('limit');
        else {
          const previous = container.scrollTop;
          container.scrollTop += Math.max(100, container.clientHeight * 0.7);
          scan.idle = container.scrollTop === previous && !items.length ? scan.idle + 1 : 0;
          if (scan.idle >= 6) finishScan('end-observed');
        }
      }
      return {items, total: scan.seen.size, done: scan.done, reason: scan.reason};
    },
    cancelRead() { readGeneration++; return true; },
    async openAndRead(token) {
      const generation = readGeneration;
      const cancelled = () => generation !== readGeneration;
      const target = captured.get(token);
      if (!target) throw new Error('Colete os resultados novamente antes de abrir a mensagem.');
      const matches = row => target.id ? rowId(row) === target.id : fingerprint(row) === target.fingerprint;
      const selected = row => row.getAttribute?.('aria-selected') === 'true' || row.getAttribute?.('data-is-selected') === 'true';
      const wasSelected = rows().some(row => matches(row) && selected(row));
      const previousBodies = messageBodies();
      const previousText = previousBodies.map(el => el.innerText.trim()).join('\n');
      await this.open(token, cancelled);
      let previousSignature = null;
      let stable = 0;
      let transitioned = !previousBodies.length;
      let verifiedUrl = null;
      for (let attempt = 0; attempt < 40; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 500));
        if (cancelled()) throw new Error('Coleta interrompida.');
        if (searchValue() !== target.query) throw new Error('A pesquisa mudou. Liste os resultados novamente.');
        const currentRows = rows();
        const selectedRows = currentRows.filter(selected);
        if (selectedRows.length && !selectedRows.some(matches)) throw new Error('A mensagem selecionada mudou durante a coleta.');
        const bodies = messageBodies();
        if (!bodies.length) { transitioned = true; stable = 0; previousSignature = null; continue; }
        const text = bodies.map(el => el.innerText.trim()).join('\n');
        transitioned ||= text !== previousText || bodies.some(el => !previousBodies.includes(el));
        // URL changes alone are insufficient: Outlook may still show the previous body.
        if (!transitioned && !(wasSelected && selectedRows.some(matches))) continue;
        if ([...document.querySelectorAll('[aria-busy="true"]')].some(el => visible(el) && bodies.some(body => el.contains(body) || body.contains(el)))) {
          stable = 0; previousSignature = null; continue;
        }
        const reading = this.read();
        if (verifiedUrl && verifiedUrl !== location.href) throw new Error('A página mudou durante a coleta.');
        verifiedUrl = location.href;
        const signature = JSON.stringify([reading.sourceUrl, reading.title, reading.text]);
        stable = signature === previousSignature ? stable + 1 : 0;
        previousSignature = signature;
        if (stable >= 4) return reading;
      }
      throw new Error('Não foi possível confirmar o carregamento da mensagem em 20 segundos. Nenhum texto foi adicionado; tente coletar este item novamente.');
    },
    async open(token, cancelled = () => false) {
      const record = captured.get(token);
      if (!record) throw new Error('Colete os resultados novamente antes de abrir a mensagem.');
      const find = () => {
        if (cancelled()) throw new Error('Coleta interrompida.');
        if (record.query !== searchValue()) throw new Error('A pesquisa mudou. Colete os novos resultados.');
        return rows().find(row => record.id ? rowId(row) === record.id : fingerprint(row) === record.fingerprint);
      };
      let match = find();
      const container = scrollContainer(rows()[0]);
      const originalTop = container?.scrollTop;
      if (!match && container) {
        container.scrollTop = record.top ?? 0;
        await pause();
        match = find();
        if (!match) container.scrollTop = 0;
        for (let attempt = 0; !match && attempt < 500; attempt++) {
          await pause();
          match = find();
          if (match) break;
          const previous = container.scrollTop;
          container.scrollTop += Math.max(100, container.clientHeight * 0.7);
          if (container.scrollTop === previous) break;
        }
      }
      if (!match) {
        if (container) container.scrollTop = originalTop;
        throw new Error('Não foi possível reencontrar a mensagem na lista. Volte ao resultado no Outlook e colete novamente.');
      }
      match.scrollIntoView({block: 'nearest'});
      match.click();
      return true;
    }
  };
})();

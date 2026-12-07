/* Conservative attachment discovery: rendered attachment controls only, never body links. */
(() => {
  if (globalThis.emailResearchAttachments) return;
  const MAX_BYTES = 20 * 1024 * 1024;
  const entries = new Map();
  let pending = null;
  const visible = node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden';
  const excluded = '[role="document"], [contenteditable="true"], [role="textbox"], [role="listbox"]';
  const supported = name => /\.(pdf|docx|txt)$/i.test(name);
  function fileName(node) {
    for (const value of [node.getAttribute('download'), node.getAttribute('data-filename'), node.getAttribute('title'), node.getAttribute('aria-label'), node.textContent]) {
      if (!value || value.length > 1000) continue;
      const match = value.trim().match(/^(.+?\.(?:pdf|docx|txt))(?=$|[\s,;])/i);
      if (match) return match[1].replace(/^(?:Baixar|Download|Anexo:?)\s+/i, '').slice(0, 255);
    }
    return null;
  }
  function directUrl(node) {
    const links = node.matches('a[href]') ? [node] : [...node.querySelectorAll('a[href]')];
    for (const link of links) {
      try {
        const url = new URL(link.getAttribute('href'), location.href);
        const explicit = link.hasAttribute('download') || /baixar|download/i.test(link.getAttribute('aria-label') || '') || /\.(pdf|docx|txt)$/i.test(url.pathname);
        if (explicit && url.origin === location.origin && ['https:', 'blob:'].includes(url.protocol) && !url.username && !url.password) return url.href;
      } catch { /* Unsupported link, keep the item available for manual import. */ }
    }
    return null;
  }
  function current() {
    const read = globalThis.emailResearch.read();
    const selection = [...document.querySelectorAll('[aria-selected="true"]')].filter(visible).map(node => [node.getAttribute('data-itemid'), node.getAttribute('data-convid'), node.textContent]).join('|');
    return {read, selection};
  }
  function check(entry) {
    const now = current();
    if (!entry.node.isConnected || !entry.root.contains(entry.node) || !visible(entry.node) || now.selection !== entry.selection ||
        now.read.text !== entry.read.text || now.read.sourceUrl !== entry.read.sourceUrl || now.read.query !== entry.read.query || directUrl(entry.node) !== entry.url) {
      throw new Error('A mensagem mudou durante a leitura dos anexos. Liste novamente.');
    }
  }
  globalThis.emailResearchAttachments = {
    scan(expected) {
      entries.clear();
      const state = current();
      if (expected && (expected.text !== state.read.text || expected.sourceUrl !== state.read.sourceUrl || expected.query !== (state.read.query || null))) throw new Error('A mensagem mudou antes de identificar os anexos.');
      const roots = [...document.querySelectorAll('[data-app-section="ReadingPane"], [data-app-section="MailReadCompose"]')].filter(visible);
      const result = []; const seen = new Set();
      let limited = false;
      for (const root of roots) {
        for (const node of root.querySelectorAll('[data-attachment-id], [data-testid*="attachment" i], a[download], button, [role="button"]')) {
          if (!visible(node) || node.closest(excluded)) continue;
          const name = fileName(node);
          if (!name || !supported(name)) continue;
          const url = directUrl(node);
          const identity = url ? `${name}|${url}` : node;
          if (seen.has(identity)) continue;
          seen.add(identity);
          if (result.length >= 50) { limited = true; continue; }
          const token = crypto.randomUUID();
          entries.set(token, {...state, node, root, name, url});
          result.push({token, name, available: Boolean(url), reason: url ? 'Link direto disponível para teste.' : 'Sem link direto compatível; importe o arquivo manualmente.'});
        }
      }
      return {items: result, limited, note: result.length ? 'Somente controles reconhecidos de PDF, DOCX e TXT; confira os anexos no Outlook.' : 'Nenhum PDF, DOCX ou TXT reconhecido. Isso não garante que a mensagem esteja sem anexos.'};
    },
    cancel() { pending?.abort(); return true; },
    async obtain(token) {
      const entry = entries.get(token);
      if (!entry?.url) throw new Error('Anexo indisponível para leitura direta. Importe manualmente.');
      if (pending) throw new Error('Já existe uma leitura de anexo em andamento.');
      check(entry);
      const controller = new AbortController(); pending = controller;
      const timer = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetch(entry.url, {credentials: 'same-origin', redirect: 'error', signal: controller.signal});
        if (!response.ok || !response.body) throw new Error('O Outlook não forneceu o arquivo. Importe manualmente.');
        if (/^(?:text\/(?:html|xml)|application\/(?:xhtml\+xml|json|xml))(?:;|$)/i.test(response.headers.get('content-type') || '')) throw new Error('O link retornou uma página, não um arquivo compatível.');
        if (Number(response.headers.get('content-length')) > MAX_BYTES) throw new Error('Arquivo excede o limite de 20 MB.');
        const reader = response.body.getReader(); const chunks = []; let length = 0;
        while (true) {
          const {done, value} = await reader.read();
          if (done) break;
          length += value.length;
          if (length > MAX_BYTES) { controller.abort(); throw new Error('Arquivo excede o limite de 20 MB.'); }
          chunks.push(value);
        }
        check(entry);
        const bytes = new Uint8Array(length); let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
        let binary = '';
        for (let start = 0; start < bytes.length; start += 8192) binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
        return {name: entry.name, base64: btoa(binary)};
      } catch (error) {
        if (error.name === 'AbortError') throw new Error('Leitura do anexo interrompida ou acima de 30 segundos.');
        // Do not expose signed URLs or server response bodies in diagnostics.
        if (error instanceof TypeError) throw new Error('Link indisponível, redirecionamento ou acesso recusado. Importe manualmente.');
        throw error;
      } finally { controller.abort(); clearTimeout(timer); pending = null; }
    }
  };
})();

/* Runs parsers off the panel thread. Only packaged code and local bytes are used. */
self.onmessage = async ({data: {name, buffer}}) => {
  try {
    const extension = name.split('.').pop().toLowerCase();
    let text;
    const notes = [];
    if (extension === 'txt') {
      try { text = new TextDecoder('utf-8', {fatal: true}).decode(buffer); }
      catch { throw new Error('TXT precisa estar codificado em UTF-8.'); }
    }
    else if (extension === 'docx') {
      importScripts('vendor/mammoth.browser.js');
      const result = await mammoth.extractRawText({arrayBuffer: buffer});
      text = result.value;
      if (result.messages.length) notes.push('O conversor sinalizou elementos não suportados; confira o texto com o original.');
    } else if (extension === 'pdf') {
      const pdfjs = await import('./vendor/pdf.mjs');
      const pdfWorker = new Worker(new URL('vendor/pdf.worker.mjs', self.location.href), {type: 'module'});
      pdfjs.GlobalWorkerOptions.workerPort = pdfWorker;
      const task = pdfjs.getDocument({data: new Uint8Array(buffer), isEvalSupported: false,
        useWasm: false, useWorkerFetch: true, disableFontFace: true,
        cMapUrl: new URL('vendor/cmaps/', self.location.href).href, cMapPacked: true,
        standardFontDataUrl: new URL('vendor/standard_fonts/', self.location.href).href});
      try {
        const pdf = await task.promise;
        if (pdf.numPages > 200) throw new Error('PDF excede o limite de 200 páginas.');
        const pages = [];
        let length = 0;
        let empty = 0;
        for (let number = 1; number <= pdf.numPages; number++) {
          const page = await pdf.getPage(number);
          const content = await page.getTextContent();
          const pageText = content.items.map(item => (item.str || '') + (item.hasEOL ? '\n' : ' ')).join('').trim();
          if (!pageText) empty++;
          length += pageText.length;
          if (length > 500000) throw new Error('Texto excede o limite de 500 mil caracteres.');
          pages.push(`[Página ${number}]\n${pageText || '(Sem texto extraível)'}`);
          page.cleanup();
        }
        if (empty === pdf.numPages) throw new Error('PDF sem texto extraível. Pode ser digitalizado; OCR ainda não está disponível.');
        if (empty) notes.push(`${empty} página(s) sem texto extraível; imagens não foram reconhecidas por OCR.`);
        text = pages.join('\n\n');
      } finally {
        try { await task.destroy(); } finally { pdfWorker.terminate(); }
      }
    } else throw new Error('Formato não suportado. Use PDF, DOCX ou TXT UTF-8.');
    if (!text?.trim()) throw new Error('Arquivo sem texto extraível.');
    if (text.length > 500000) throw new Error('Texto excede o limite de 500 mil caracteres.');
    self.postMessage({text: text.trim(), notes});
  } catch (error) {
    const messages = {PasswordException: 'PDF protegido por senha. Use uma cópia desbloqueada.',
      InvalidPDFException: 'PDF inválido ou corrompido.'};
    self.postMessage({error: messages[error.name] || error.message || 'Falha ao ler o arquivo.'});
  }
};

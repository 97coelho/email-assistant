/* Original captures are immutable. The consolidated collection is a derived view. */
(() => {
  const VERSION = 1;
  const MAX_BYTES = 100 * 1024 * 1024;
  const hash = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(n => n.toString(16).padStart(2, '0')).join('');
  function clean(text) {
    // Only isolated, exact mobile footers. Never infer signature/contact boundaries.
    const removed = [];
    const searchable = text.replace(/^(?:Sent from my iPhone|Sent from my iPad|Enviado do meu iPhone|Enviado do meu iPad)[ \t]*\r?$/gm, (value, start) => {
      removed.push({start, end: start + value.length, text: value, rule: 'mobile-footer'});
      return '';
    });
    return {version: '1-exact-mobile-footer', removed, text: searchable};
  }
  async function capture(record) {
    if (typeof record.text !== 'string' || !record.text.trim() || record.text.length > 500000) throw new Error('Texto vazio ou acima de 500 mil caracteres.');
    const kind = record.kind === 'attachment' ? 'attachment' : 'email';
    const cleaned = kind === 'email' ? clean(record.text) : {version: '1-unchanged-attachment', removed: [], text: record.text};
    const digest = await hash(record.text);
    const parentId = record.parentId || null;
    const fileHash = record.fileHash || null;
    const id = kind === 'attachment' ? `attachment-${await hash(JSON.stringify([parentId, record.title, fileHash, digest]))}` : crypto.randomUUID();
    return {schema_version: VERSION, id, kind, title: record.title || '', sourceUrl: record.sourceUrl || null,
      query: record.query || null, capturedAt: record.capturedAt || new Date().toISOString(), scope: record.scope || null,
      texto_original: record.text, texto_pesquisavel: cleaned.text, cleaning: {version: cleaned.version, removed: cleaned.removed},
      textHash: digest, parentId, fileName: kind === 'attachment' ? record.title : null, fileHash};
  }
  function append(result, record) {
    const item = {...record, text: record.texto_original, captureIds: [record.id]};
    if (record.kind === 'attachment') result.set(record.id, item);
    else emailCollection.add(result, item);
  }
  function extend(collection, record) {
    const result = new Map(collection);
    append(result, record);
    return result;
  }
  function project(captures) {
    const result = new Map();
    for (const record of captures.values()) append(result, record);
    return result;
  }
  const recordBytes = new WeakMap();
  function size(captures) {
    if (captures.size > 1000) throw new Error('Limite de 1.000 capturas originais. Exporte e limpe a coleção.');
    let bytes = 0;
    for (const record of captures.values()) {
      if (!recordBytes.has(record)) recordBytes.set(record, new TextEncoder().encode(JSON.stringify(record)).length);
      bytes += recordBytes.get(record);
    }
    if (bytes > MAX_BYTES) throw new Error('Limite de 100 MB de capturas. Exporte e limpe a coleção.');
    return bytes;
  }
  function jsonl(captures) {
    const groups = project(captures);
    const relations = new Map();
    for (const record of groups.values()) for (const id of record.captureIds) relations.set(id, record.id);
    return [...captures.values()].map(record => JSON.stringify({...record, containedIn: relations.get(record.id) === record.id ? null : relations.get(record.id)})).join('\n') + (captures.size ? '\n' : '');
  }
  async function parse(text) {
    if (new TextEncoder().encode(text).length > MAX_BYTES + 1024 * 1024) throw new Error('JSONL excede o limite de tamanho.');
    const records = new Map();
    for (const [index, line] of text.split('\n').entries()) {
      if (!line.trim()) continue;
      try {
        const r = JSON.parse(line);
        if (r.schema_version !== VERSION || !['email', 'attachment'].includes(r.kind) || typeof r.id !== 'string' || !r.id || r.id.length > 200) throw new Error('esquema ou ID inválido');
        if (typeof r.texto_original !== 'string' || !r.texto_original.trim() || r.texto_original.length > 500000) throw new Error('texto inválido');
        for (const key of ['title', 'sourceUrl', 'query', 'capturedAt', 'scope', 'parentId', 'fileName', 'fileHash']) {
          if (r[key] !== null && typeof r[key] !== 'string') throw new Error(`campo ${key} inválido`);
          if (typeof r[key] === 'string' && r[key].length > 10000) throw new Error(`campo ${key} excede limite`);
        }
        const rebuilt = await capture({kind: r.kind, text: r.texto_original, title: r.title, sourceUrl: r.sourceUrl, query: r.query, capturedAt: r.capturedAt, scope: r.scope, parentId: r.parentId, fileHash: r.fileHash});
        if (rebuilt.textHash !== r.textHash || rebuilt.texto_pesquisavel !== r.texto_pesquisavel || JSON.stringify(rebuilt.cleaning) !== JSON.stringify(r.cleaning)) throw new Error('hash ou limpeza inconsistente');
        if (r.kind === 'attachment' && (rebuilt.id !== r.id || r.fileName !== r.title)) throw new Error('identidade do anexo inconsistente');
        if (r.kind === 'email' && (r.parentId !== null || r.fileName !== null || r.fileHash !== null)) throw new Error('metadados de e-mail inválidos');
        const canonical = {...rebuilt, id: r.id};
        if (records.has(r.id) && JSON.stringify(records.get(r.id)) !== JSON.stringify(canonical)) throw new Error('ID repetido com conteúdo diferente');
        records.set(r.id, canonical);
        if (records.size > 1000) throw new Error('limite de 1.000 capturas');
      } catch (error) { throw new Error(`JSONL linha ${index + 1}: ${error.message}`); }
    }
    size(records);
    return records;
  }
  function open(name = 'email-research') {
    return new Promise((resolve, reject) => {
      let blocked = false;
      const request = indexedDB.open(name, VERSION);
      request.onupgradeneeded = () => { request.result.createObjectStore('captures', {keyPath: 'id'}); request.result.createObjectStore('meta'); };
      request.onerror = () => reject(request.error);
      request.onblocked = () => { blocked = true; reject(new Error('Feche outros painéis para atualizar o armazenamento.')); };
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = () => db.close();
        resolve({
          close: () => db.close(),
          load: () => new Promise((done, fail) => {
            const tx = db.transaction(['captures', 'meta']);
            const rows = tx.objectStore('captures').getAll();
            const state = tx.objectStore('meta').get('state');
            tx.oncomplete = () => {
              try {
                const saved = state.result || {revision: 0, queue: [], order: []};
                const records = new Map(rows.result.map(r => [r.id, r]));
                if (!Array.isArray(saved.order) || !Array.isArray(saved.queue) || new Set(saved.order).size !== records.size || saved.order.some(id => !records.has(id))) throw new Error('Índice local inconsistente; os dados não foram alterados.');
                done({captures: new Map(saved.order.map(id => [id, records.get(id)])), state: saved});
              } catch (error) { fail(error); }
            };
            tx.onabort = () => fail(tx.error || new Error('Leitura interrompida.'));
          }),
          commit: ({revision, additions = [], removals = [], queue, order}) => new Promise((done, fail) => {
            const tx = db.transaction(['captures', 'meta'], 'readwrite');
            let conflict;
            const meta = tx.objectStore('meta');
            const current = meta.get('state');
            current.onsuccess = () => {
              if ((current.result?.revision || 0) !== revision) {
                conflict = new Error('Outro painel alterou a coleção. Reabra este painel antes de continuar.'); tx.abort(); return;
              }
              const records = tx.objectStore('captures');
              for (const id of removals) records.delete(id);
              for (const record of additions) records.add(record);
              meta.put({revision: revision + 1, queue, order}, 'state');
            };
            tx.oncomplete = () => done(revision + 1);
            tx.onabort = () => fail(conflict || tx.error || new Error('Gravação interrompida.'));
          })
        });
      };
    });
  }
  globalThis.emailArchive = {capture, project, extend, size, jsonl, parse, open, clean};
})();

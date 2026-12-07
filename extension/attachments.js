(() => {
  const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  globalThis.attachmentReader = {
    matches(record, term) { return normalize(`${record.title}\n${record.text}`).includes(normalize(term.trim())); },
    async read(file, signal) {
      if (signal?.aborted) throw new Error('Extração interrompida.');
      if (!/\.(pdf|docx|txt)$/i.test(file.name)) throw new Error('Formato não suportado. Use PDF, DOCX ou TXT UTF-8.');
      if (file.size > 20 * 1024 * 1024) throw new Error('Arquivo excede o limite de 20 MB.');
      const buffer = await file.arrayBuffer();
      return new Promise((resolve, reject) => {
        const worker = new Worker('attachment-worker.js');
        const finish = (error, result) => {
          clearTimeout(timer); worker.terminate(); signal?.removeEventListener('abort', abort);
          if (error) reject(new Error(error)); else resolve(result);
        };
        const abort = () => finish('Extração interrompida.');
        const timer = setTimeout(() => finish('A leitura excedeu 60 segundos. Tente um arquivo menor.'), 60000);
        worker.onmessage = ({data}) => finish(data.error, data);
        worker.onerror = () => finish('Falha no leitor de anexos. O arquivo pode estar corrompido ou protegido.');
        signal?.addEventListener('abort', abort, {once: true});
        if (signal?.aborted) { abort(); return; }
        worker.postMessage({name: file.name, buffer}, [buffer]);
      });
    }
  };
})();

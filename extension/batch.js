(() => {
  globalThis.emailBatch = {
    async run({items, isCancelled, read, add, onProgress, onResult}) {
      const summary = {success: 0, errors: 0, stopped: false};
      for (let index = 0; index < items.length; index++) {
        if (isCancelled()) { summary.stopped = true; break; }
        const item = items[index];
        onProgress(item, index + 1, items.length);
        try {
          const record = await read(item);
          if (isCancelled()) { summary.stopped = true; onResult(item, {cancelled: true}); break; }
          const outcome = add(record);
          summary.success++;
          onResult(item, {outcome});
        } catch (error) {
          if (isCancelled()) { summary.stopped = true; onResult(item, {cancelled: true}); break; }
          summary.errors++;
          onResult(item, {error: error.message});
          if (/pesquisa mudou|selecionada mudou|página mudou|página foi recarregada|Limite de 50/i.test(error.message)) {
            summary.stopped = true; break;
          }
        }
      }
      return summary;
    }
  };
})();

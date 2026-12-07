(() => {
  globalThis.emailBatch = {
    async run({items, isCancelled, read, add, onProgress, onResult}) {
      const summary = {success: 0, errors: 0, stopped: false};
      for (let index = 0; index < items.length; index++) {
        if (isCancelled()) { summary.stopped = true; break; }
        const item = items[index];
        await onProgress(item, index + 1, items.length);
        if (isCancelled()) { summary.stopped = true; await onResult(item, {cancelled: true}); break; }
        let outcome;
        try {
          const record = await read(item);
          if (isCancelled()) { summary.stopped = true; await onResult(item, {cancelled: true}); break; }
          outcome = await add(record, item);
        } catch (error) {
          if (isCancelled()) { summary.stopped = true; await onResult(item, {cancelled: true}); break; }
          summary.errors++;
          await onResult(item, {error: error.message});
          if (/pesquisa mudou|selecionada mudou|página mudou|página foi recarregada|Limite de|armazenamento|Janela dedicada/i.test(error.message)) {
            summary.stopped = true; break;
          }
          continue;
        }
        summary.success++;
        // A failure in attachment processing/reporting must not relabel an already saved email.
        await onResult(item, {outcome});
        if (isCancelled()) { summary.stopped = true; break; }
      }
      return summary;
    }
  };
})();

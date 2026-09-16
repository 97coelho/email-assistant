/* Compare complete email texts only; attachments retain their own identity. */
(() => {
  const normalize = text => text.replace(/\s+/gu, ' ').trim();
  const contains = (larger, smaller) => {
    if (!smaller) return false;
    const word = char => /[\p{L}\p{N}_]/u.test(char || '');
    for (let pos = larger.indexOf(smaller); pos !== -1; pos = larger.indexOf(smaller, pos + 1)) {
      if (!(word(smaller[0]) && word(larger[pos - 1])) &&
          !(word(smaller.at(-1)) && word(larger[pos + smaller.length]))) return true;
    }
    return false;
  };
  const origins = record => [record, ...(record.coveredSources || [])].map(({title, sourceUrl, query, capturedAt, scope}) => ({title, sourceUrl, query, capturedAt, scope}));
  const mergeOrigins = (target, records) => {
    const own = JSON.stringify(origins(target)[0]);
    const unique = new Map([...origins(target).slice(1), ...records.flatMap(origins)].map(origin => [JSON.stringify(origin), origin]));
    unique.delete(own);
    target.coveredSources = [...unique.values()];
  };
  globalThis.emailCollection = {
    add(collection, record) {
      const text = normalize(record.text);
      if (!text) throw new Error('A leitura está vazia.');
      const emails = [...collection].filter(([, item]) => item.kind !== 'attachment');
      const covering = emails.find(([, item]) => contains(normalize(item.text), text));
      if (covering) {
        mergeOrigins(covering[1], [record]);
        return {covered: true, replaced: 0};
      }
      const contained = emails.filter(([, item]) => contains(text, normalize(item.text)));
      if (collection.size - contained.length >= 50) throw new Error('Limite de 50 fontes. Exporte e limpe a coleção para continuar.');
      const replacement = {...record};
      mergeOrigins(replacement, contained.map(([, item]) => item));
      for (const [key] of contained) collection.delete(key);
      collection.set(crypto.randomUUID(), replacement);
      return {covered: false, replaced: contained.length};
    }
  };
})();

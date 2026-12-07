/* Compare complete email texts only; attachments retain their own identity. */
(() => {
  const normalized = new WeakMap();
  const normalize = record => {
    if (!normalized.has(record)) normalized.set(record, record.text.replace(/\s+/gu, ' ').trim());
    return normalized.get(record);
  };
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
    target.captureIds = [...new Set([...(target.captureIds || []), ...records.flatMap(record => record.captureIds || [])])];
    const own = JSON.stringify(origins(target)[0]);
    const unique = new Map([...origins(target).slice(1), ...records.flatMap(origins)].map(origin => [JSON.stringify(origin), origin]));
    unique.delete(own);
    target.coveredSources = [...unique.values()];
  };
  globalThis.emailCollection = {
    add(collection, record) {
      const text = normalize(record);
      if (!text) throw new Error('A leitura está vazia.');
      const emails = [...collection].filter(([, item]) => item.kind !== 'attachment');
      const covering = emails.find(([, item]) => contains(normalize(item), text));
      if (covering) {
        const merged = {...covering[1]};
        mergeOrigins(merged, [record]);
        collection.set(covering[0], merged);
        return {covered: true, replaced: 0};
      }
      const contained = emails.filter(([, item]) => contains(text, normalize(item)));
      const replacement = {...record};
      mergeOrigins(replacement, contained.map(([, item]) => item));
      for (const [key] of contained) collection.delete(key);
      collection.set(record.id || crypto.randomUUID(), replacement);
      return {covered: false, replaced: contained.length};
    }
  };
})();

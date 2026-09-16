const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const context = {crypto: require('node:crypto').webcrypto};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../collection.js'), 'utf8'), context);
const add = context.emailCollection.add;
const email = (text, id = text) => ({text, title: id, sourceUrl: `https://outlook.cloud.microsoft/mail/id/${id}`, query: 'cliente', capturedAt: '2026-09-16'});
test('substitui texto contido e preserva origens transitivas', () => {
  const collection = new Map();
  add(collection, email('Visita confirmada.', 'a'));
  assert.equal(add(collection, email('Novo horário. Visita\n confirmada.', 'b')).replaced, 1);
  add(collection, email('Equipe definida. Novo horário. Visita confirmada.', 'c'));
  assert.equal(collection.size, 1);
  const record = [...collection.values()][0];
  assert.equal(record.coveredSources.length, 2);
  assert.match(record.text, /Equipe definida/);
});
test('recusa texto menor ou igual sem perder sua origem nem duplicar referências', () => {
  const collection = new Map();
  add(collection, email('Hoje. Visita confirmada.', 'a'));
  assert.equal(add(collection, email('Visita confirmada.', 'b')).covered, true);
  add(collection, email('Visita confirmada.', 'b'));
  assert.equal(collection.size, 1);
  assert.equal([...collection.values()][0].coveredSources.length, 1);
});
test('mantém mensagens com conteúdo exclusivo e preserva anexos', () => {
  const attachment = {...email('Visita confirmada.', 'arquivo'), kind: 'attachment'};
  const collection = new Map([['attachment', attachment]]);
  add(collection, email('Visita confirmada.', 'a'));
  add(collection, email('Visita cancelada.', 'b'));
  assert.equal(collection.size, 3);
  assert.equal(collection.get('attachment'), attachment);
});
test('permite substituir fontes no limite, mas rejeita nova fonte sem perda', () => {
  const collection = new Map(Array.from({length: 50}, (_, n) => [String(n), email(`Mensagem [${n}]`, String(n))]));
  assert.throws(() => add(collection, email('Outra informação')), /Limite/);
  assert.equal(collection.size, 50);
  assert.equal(add(collection, email('Novidade Mensagem [0]')).replaced, 1);
  assert.equal(collection.size, 50);
});
test('não remove diferenças de valores, caixa, pontuação ou acentos', () => {
  const collection = new Map();
  for (const text of ['Pago 100', 'Pago 1000', 'PAGO 100', 'Págó 100', 'Pago: 100']) add(collection, email(text));
  assert.equal(collection.size, 5);
});

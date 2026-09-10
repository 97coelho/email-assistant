const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../attachments.js'), 'utf8'), context);
const reader = context.attachmentReader;
test('busca em título e texto de anexos sem diferenciar caixa ou acentos', () => {
  const record = {title: 'Cotação.pdf', text: 'Cliente: Câmara\nProcesso 123'};
  assert.equal(reader.matches(record, 'CAMARA'), true);
  assert.equal(reader.matches(record, 'cotacao'), true);
  assert.equal(reader.matches(record, '  processo 123 '), true);
  assert.equal(reader.matches(record, 'outro'), false);
});
test('recusa arquivo grande e formato incompatível antes de carregar bytes', async () => {
  await assert.rejects(reader.read({name: 'planilha.xlsx', size: 12}), /Formato não suportado/);
  await assert.rejects(reader.read({name: 'grande.pdf', size: 21 * 1024 * 1024}), /20 MB/);
});

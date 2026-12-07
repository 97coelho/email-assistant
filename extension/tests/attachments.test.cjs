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
test('cancelamento encerra o worker de extração sem devolver texto parcial', async () => {
  let terminated=false;
  const controller=new AbortController();
  const isolated={setTimeout,clearTimeout,Worker:class {
    terminate(){terminated=true;}
    postMessage(){controller.abort();}
  }};
  vm.createContext(isolated);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../attachments.js'),'utf8'),isolated);
  await assert.rejects(isolated.attachmentReader.read({name:'texto.txt',size:3,arrayBuffer:async()=>new ArrayBuffer(3)},controller.signal),/interrompida/);
  assert.equal(terminated,true);
});

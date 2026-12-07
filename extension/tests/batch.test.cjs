const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../batch.js'), 'utf8'), context);
const run = options => context.emailBatch.run({isCancelled: () => false, onProgress() {}, onResult() {}, ...options});
test('lê e adiciona cada item antes de abrir o seguinte', async () => {
  const actions = [];
  const result = await run({items: [1, 2, 3], read: async n => { actions.push(`read${n}`); return n; }, add: n => { actions.push(`add${n}`); return {}; }});
  assert.deepEqual(actions, ['read1', 'add1', 'read2', 'add2', 'read3', 'add3']);
  assert.equal(result.success, 3);
});
test('falha individual não impede a próxima mensagem', async () => {
  const saved = []; const errors = [];
  const result = await run({items: [1, 2, 3], read: async n => { if (n === 2) throw new Error('Mensagem sem corpo'); return n; }, add: n => saved.push(n), onResult: (n, outcome) => { if (outcome.error) errors.push(n); }});
  assert.deepEqual(saved, [1, 3]); assert.deepEqual(errors, [2]); assert.equal(result.errors, 1);
});
test('cancelamento durante leitura não adiciona item parcial nem abre o próximo', async () => {
  let cancelled = false; const saved = []; const opened = [];
  const result = await run({items: [1, 2, 3], isCancelled: () => cancelled, read: async n => { opened.push(n); if (n === 2) cancelled = true; return n; }, add: n => saved.push(n)});
  assert.deepEqual(saved, [1]); assert.deepEqual(opened, [1, 2]); assert.equal(result.stopped, true);
});
test('mudança de pesquisa ou limite da coleção interrompe o lote', async () => {
  for (const message of ['A pesquisa mudou.', 'Limite de 50 fontes.']) {
    const opened = [];
    const result = await run({items: [1, 2], read: async n => { opened.push(n); return n; }, add: () => { throw new Error(message); }});
    assert.deepEqual(opened, [1]); assert.equal(result.stopped, true);
  }
});
test('aguarda gravação durável e interrompe lote quando armazenamento falha', async () => {
  const actions = [];
  const result = await run({items:[1,2], read: async n => { actions.push(`read${n}`); return n; },
    add: async n => { await new Promise(resolve => setTimeout(resolve, 10)); actions.push(`save${n}`); throw new Error('Falha de armazenamento: sem espaço'); },
    onResult: async () => { actions.push('result'); }});
  assert.deepEqual(actions, ['read1', 'save1', 'result']);
  assert.equal(result.success, 0); assert.equal(result.stopped, true);
});
test('falha posterior ao salvamento não reclassifica e-mail salvo como falha de leitura', async () => {
  const outcomes=[];
  await assert.rejects(run({items:[1,2],read:async()=>({}),add:async()=>({}),onResult:async(_item,result)=>{outcomes.push(result);throw new Error('Falha de armazenamento no relatório');}}),/armazenamento/);
  assert.equal(outcomes.length,1);assert.ok(outcomes[0].outcome);assert.equal(outcomes[0].error,undefined);
});

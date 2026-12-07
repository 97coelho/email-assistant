const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const context = {crypto: require('node:crypto').webcrypto, TextEncoder};
vm.createContext(context);
for (const file of ['collection.js', 'archive.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
const archive = context.emailArchive;
const email = (text, extra = {}) => archive.capture({text, title: 'Teste', capturedAt: '2026-09-24T12:00:00Z', ...extra});
test('consolidação preserva cada texto original e exporta relações transitivas', async () => {
  const a = await email('Visita confirmada.');
  const b = await email('Amanhã. Visita confirmada.');
  const c = await email('Equipe definida. Amanhã. Visita confirmada.');
  const captures = new Map([a,b,c].map(r => [r.id,r]));
  assert.equal(archive.project(captures).size, 1);
  const rows = archive.jsonl(captures).trim().split('\n').map(JSON.parse);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].texto_original, 'Visita confirmada.');
  assert.equal(rows[0].containedIn, c.id);
  assert.equal(rows[1].containedIn, c.id);
  assert.equal(rows[2].containedIn, null);
  assert.equal(JSON.stringify([...await archive.parse(archive.jsonl(captures))]), JSON.stringify([...captures]));
});
test('limpeza remove somente rodapés exatos e registra posições no original', async () => {
  const text = 'Confirmar vistoria.\r\nAtenciosamente,\r\nAna — tel. 123 — Rua A\r\nSent from my iPhone\r\nAviso de confidencialidade: guardar até 30/09.';
  const r = await email(text);
  assert.equal(r.texto_original, text);
  assert.ok(r.texto_pesquisavel.includes('Ana — tel. 123 — Rua A'));
  assert.ok(r.texto_pesquisavel.includes('guardar até 30/09'));
  assert.equal(r.cleaning.removed.length, 1);
  for (const fragment of r.cleaning.removed) assert.equal(text.slice(fragment.start, fragment.end), fragment.text);
  assert.equal(archive.clean('Instrução: Sent from my iPhone').removed.length, 0);
});
test('identidade do anexo inclui arquivo, texto e ID do e-mail; coleta repetida de e-mail guarda nova captura', async () => {
  const a = await email('Texto'); const b = await email('Texto');
  assert.notEqual(a.id, b.id);
  const options = {kind:'attachment', title:'arquivo.txt', parentId:a.id, fileHash:'a'.repeat(64)};
  const x = await email('Texto do anexo', options); const y = await email('Texto do anexo', options);
  assert.equal(x.id, y.id);
  assert.notEqual(x.id, (await email('Texto do anexo', {...options, parentId:b.id})).id);
  assert.equal(x.texto_original, x.texto_pesquisavel);
});
test('rejeita alteração de texto, hash, limpeza, esquema e conflito de identidade na importação', async () => {
  const r = await email('Texto');
  for (const changes of [{texto_original:'Outro texto'}, {textHash:'bad'}, {schema_version:99}, {texto_pesquisavel:'Resumo'}, {parentId:42}, {fileHash:'abc'}]) {
    await assert.rejects(archive.parse(JSON.stringify({...r, ...changes})), /JSONL linha 1/);
  }
  const changed = {...r, title:'Outro título'};
  await assert.rejects(archive.parse(JSON.stringify(r)+'\n'+JSON.stringify(changed)), /ID repetido/);
});
test('limites contam capturas originais mesmo quando consolidadas', async () => {
  await assert.rejects(email('x'.repeat(500001)), /500 mil/);
  assert.throws(() => archive.size(new Map(Array.from({length:1001}, (_,i) => [i, {}]))), /1.000/);
});
test('projeção incremental preserva a anterior e suporta lote de 269 originais', async () => {
  const captures = new Map();
  let view = new Map();
  for (let index=0; index<269; index++) {
    const original = await email(`Mensagem [${index}] exclusiva.`);
    captures.set(original.id, original);
    const before = view;
    view = archive.extend(view,original);
    assert.equal(before.size,index);
  }
  assert.equal(view.size,269);
  const first = [...captures.values()][0];
  const covering = await email(`Novo detalhe. ${first.texto_original}`);
  const before = JSON.stringify([...view]);
  const next = archive.extend(view,covering);
  assert.equal(JSON.stringify([...view]),before);
  assert.equal(next.size,269);
  assert.ok([...next.values()].some(r=>r.captureIds.includes(first.id)&&r.captureIds.includes(covering.id)));
  assert.equal(archive.project(captures).size,269);
  assert.equal(archive.jsonl(captures).trim().split('\n').length,269);
});

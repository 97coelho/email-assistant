const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require('node:path').join(__dirname, '../content.js'), 'utf8');
function setup() {
  let clicked = null;
  const input = {value:'Martin', placeholder:'Pesquisar', getAttribute:()=>'', getClientRects:()=>[1]};
  const row = text => ({innerText:text, getClientRects:()=>[1], querySelectorAll:()=>[], scrollIntoView(){}, click(){clicked=this;}});
  let current = [row('Processo 123 Martin')];
  const context = {document:{querySelectorAll:s=>s==='input'?[input]:current}, getComputedStyle:()=>({visibility:'visible'}), crypto:require('node:crypto').webcrypto, location:{href:'https://outlook.cloud.microsoft/mail/',origin:'https://outlook.cloud.microsoft'}, URL, setTimeout};
  vm.createContext(context); vm.runInContext(source, context);
  return {api:context.emailResearch, input, row, replace:r=>current=[r], clicked:()=>clicked};
}
test('relocaliza linha recriada e tolera mudança de URL ao abrir mensagem', async()=>{
  const env=setup(); const [item]=env.api.collect(); const replacement=env.row('Processo 123   Martin');
  env.replace(replacement); await env.api.open(item.token); assert.equal(env.clicked(), replacement);
});
test('recusa linha reciclada para outra mensagem', async()=>{
  const env=setup(); const [item]=env.api.collect(); env.replace(env.row('Outro processo'));
  await assert.rejects(env.api.open(item.token), /reencontrar/); assert.equal(env.clicked(),null);
});
test('recusa resultado de pesquisa anterior', async()=>{
  const env=setup(); const [item]=env.api.collect(); env.input.value='Outro nome';
  await assert.rejects(env.api.open(item.token), /pesquisa mudou/); assert.equal(env.clicked(),null);
});
function readingContext(elements) {
  const context = {document:{title:'Outlook',querySelectorAll:selector=>selector === '[role="document"]' ? elements : []}, getComputedStyle:()=>({visibility:'visible'}), location:{href:'https://outlook.cloud.microsoft/mail/id/example'}, Date};
  vm.createContext(context); vm.runInContext(source,context); return context;
}
const body = (text, editing=false) => ({innerText:text,getClientRects:()=>[1],closest:()=>editing?{}:null,contains:()=>false});
test('extrai corpos sem duplicar blocos e preserva origem',()=>{
  const context=readingContext([body('Serviço: 3 dias'),body('Serviço: 3 dias'),body('Volume: 20 m³')]);
  const result=context.emailResearch.read();
  assert.equal(result.blockCount,2); assert.match(result.text,/20 m³/); assert.equal(result.sourceUrl,context.location.href);
});
test('não extrai rascunho editável nem usa página inteira como fallback',()=>{
  const context=readingContext([body('rascunho',true)]);
  assert.throws(()=>context.emailResearch.read(),/Corpo da mensagem não localizado/);
});
test('reinjeção não substitui API e referências da coleta',()=>{
  const context=readingContext([]); const previous=context.emailResearch;
  vm.runInContext(source,context); assert.equal(context.emailResearch,previous);
});

function scanningContext({count = 30, initialTop = 200, delayed = false, frozen = false} = {}) {
  let top = initialTop;
  let ticks = 0;
  const input = {value: 'Martin', placeholder: 'Pesquisar', getAttribute: () => '', getClientRects: () => [1]};
  const container = {clientHeight: 200, isConnected: true, parentElement: null,
    get scrollHeight() { return (delayed && ticks < 5 ? 4 : count) * 50; },
    get scrollTop() { return top; },
    set scrollTop(value) { top = Math.max(0, Math.min(value, this.scrollHeight - this.clientHeight)); }};
  let clicked = null;
  const currentRows = () => Array.from({length: Math.min(5, count - Math.floor((frozen ? 0 : top) / 50))}, (_, offset) => {
    const index = Math.floor((frozen ? 0 : top) / 50) + offset;
    return {innerText: `Email ${index}`, parentElement: container, getClientRects: () => [1],
      getAttribute: name => name === 'data-itemid' ? `id-${index}` : null,
      querySelectorAll: () => [], scrollIntoView() {}, click() { clicked = index; }};
  });
  const context = {document: {querySelectorAll: selector => selector === 'input' ? [input] : currentRows()},
    getComputedStyle: () => ({visibility: 'visible', overflowY: 'auto'}),
    crypto: require('node:crypto').webcrypto, URL,
    location: {href: 'https://outlook.cloud.microsoft/mail/', origin: 'https://outlook.cloud.microsoft'},
    setTimeout: callback => { ticks++; callback(); }};
  vm.createContext(context); vm.runInContext(source, context);
  return {api: context.emailResearch, input, container, clicked: () => clicked};
}
test('percorre lista virtualizada desde o início, deduplica e restaura posição', async () => {
  const env = scanningContext();
  env.api.startCollection();
  const items = [];
  let batch;
  do { batch = await env.api.collectNext(); items.push(...batch.items); } while (!batch.done);
  assert.equal(items.length, 30);
  assert.equal(new Set(items.map(item => item.text)).size, 30);
  assert.equal(batch.reason, 'end-observed');
  assert.equal(env.container.scrollTop, 200);
  await env.api.open(items[25].token);
  assert.equal(env.clicked(), 25);
});
test('aguarda carregamento tardio no fim aparente da lista', async () => {
  const env = scanningContext({initialTop: 0, delayed: true});
  env.api.startCollection();
  let batch;
  do { batch = await env.api.collectNext(); } while (!batch.done);
  assert.equal(batch.total, 30);
});
test('interrupção preserva referências e impede novos lotes', async () => {
  const env = scanningContext(); env.api.startCollection();
  const first = await env.api.collectNext();
  env.api.stopCollection();
  const stopped = await env.api.collectNext();
  assert.equal(stopped.reason, 'cancelled');
  assert.equal(stopped.total, first.total);
  assert.equal(stopped.items.length, 0);
  await env.api.open(first.items[0].token);
  assert.equal(env.clicked(), 0);
});
test('mudança de pesquisa interrompe sem misturar novas linhas', async () => {
  const env = scanningContext(); env.api.startCollection();
  const first = await env.api.collectNext(); env.input.value = 'Outro';
  const next = await env.api.collectNext();
  assert.equal(next.reason, 'changed'); assert.equal(next.total, first.total);
  assert.equal(next.items.length, 0);
});
test('limite de resultados informa coleta parcial', async () => {
  const env = scanningContext({count: 1200}); env.api.startCollection();
  let batch;
  do { batch = await env.api.collectNext(); } while (!batch.done);
  assert.equal(batch.reason, 'limit'); assert.equal(batch.total, 1000);
});

test('lista que não atualiza após rolagem termina como parcial sem saltar resultados', async () => {
  const env = scanningContext({initialTop: 0, frozen: true}); env.api.startCollection();
  let batch;
  do { batch = await env.api.collectNext(); } while (!batch.done);
  assert.equal(batch.reason, 'stalled'); assert.equal(batch.total, 5);
  assert.equal(env.container.scrollTop, 0);
});

function batchReadingContext({neverLoads = false, identical = false, alreadySelected = false, changeSearch = false, cancel = false} = {}) {
  let ticks = 0, opened = false;
  const input = {value: 'cliente', placeholder: 'Pesquisar', getAttribute: () => '', getClientRects: () => [1]};
  let selected = alreadySelected;
  const oldBody = body('Texto anterior');
  let currentBody = oldBody;
  const row = {innerText: 'Mensagem alvo', getClientRects: () => [1], querySelectorAll: () => [],
    getAttribute: name => name === 'aria-selected' ? String(selected) : name === 'data-itemid' ? 'target' : null,
    scrollIntoView() {}, click() { opened = true; selected = true; context.location.href = 'https://outlook.cloud.microsoft/mail/id/target'; }};
  const context = {document: {title: 'Assunto', querySelectorAll: selector => selector === 'input' ? [input] :
    selector === '[role="document"]' ? [currentBody] : selector === '[role="listbox"] [role="option"]' ? [row] : []},
    location: {href: 'https://outlook.cloud.microsoft/mail/id/old', origin: 'https://outlook.cloud.microsoft'},
    getComputedStyle: () => ({visibility: 'visible'}), crypto: require('node:crypto').webcrypto, URL,
    setTimeout: callback => {
      if (opened) {
        ticks++;
        if (ticks === 3 && changeSearch) input.value = 'outro';
        if (ticks === 3 && cancel) context.emailResearch.cancelRead();
        if (ticks === 8 && !neverLoads) currentBody = body(identical ? 'Texto anterior' : 'Texto da mensagem correta');
      }
      callback();
    }};
  vm.createContext(context); vm.runInContext(source, context);
  const [item] = context.emailResearch.collect();
  return {api: context.emailResearch, token: item.token, ticks: () => ticks};
}
test('lote aguarda troca do corpo mesmo quando a URL muda antes', async () => {
  const env = batchReadingContext(); const reading = await env.api.openAndRead(env.token);
  assert.equal(reading.text, 'Texto da mensagem correta'); assert.ok(env.ticks() >= 12);
});
test('corpo antigo não é coletado se a abertura nunca carregar', async () => {
  const env = batchReadingContext({neverLoads: true});
  await assert.rejects(env.api.openAndRead(env.token), /confirmar o carregamento/);
});
test('aceita corpo idêntico quando os elementos da mensagem foram substituídos', async () => {
  const env = batchReadingContext({identical: true});
  assert.equal((await env.api.openAndRead(env.token)).text, 'Texto anterior'); assert.ok(env.ticks() >= 12);
});
test('permite coletar mensagem que já estava selecionada', async () => {
  const env = batchReadingContext({alreadySelected: true, neverLoads: true});
  assert.equal((await env.api.openAndRead(env.token)).text, 'Texto anterior');
});
test('interrompe leitura quando pesquisa muda ou cancelamento é solicitado', async () => {
  for (const options of [{changeSearch: true}, {cancel: true}]) {
    const env = batchReadingContext(options);
    await assert.rejects(env.api.openAndRead(env.token), /pesquisa mudou|interrompida/);
  }
});

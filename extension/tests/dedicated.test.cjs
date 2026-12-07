const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const context = {URL, URLSearchParams};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../dedicated.js'), 'utf8'), context);
const dedicated = context.emailDedicated;
const source = {id:10, windowId:1, active:true, url:'https://outlook.office.com/mail/'};
test('cria janela com cópia da aba e vincula seu painel sem alterar a origem', async () => {
  const calls = [];
  const api = {
    tabs:{duplicate:async(id,options)=>{calls.push(['duplicate',id,options.active]); return {id:20};}},
    windows:{create:async options=>{calls.push(['window',options.tabId]); return {id:2};}},
    sidebarAction:{setPanel:async options=>{calls.push(['sidebar',options.windowId,options.panel]);}},
    runtime:{getURL:path=>`moz-extension://test/${path}`}
  };
  const session = await dedicated.create(api, source);
  assert.equal(session.tabId,20); assert.equal(session.windowId,2);
  assert.deepEqual(calls,[['duplicate',10,false],['window',20],['sidebar',2,'moz-extension://test/panel.html?dedicatedTab=20&dedicatedWindow=2']]);
});
test('resolve sempre a aba dedicada sem consultar ou focar a janela de trabalho', async () => {
  const calls=[];
  const api={tabs:{get:async id=>{calls.push(id);return {...source,id:20,windowId:2};}}};
  assert.equal((await dedicated.target(api,{tabId:20,windowId:2},2)).id,20);
  assert.deepEqual(calls,[20]);
});
test('aba fechada, movida, inativa ou fora do Outlook interrompe sem fallback', async () => {
  const session={tabId:20,windowId:2};
  for (const tab of [null,{...source,windowId:3},{...source,windowId:2,active:false},{...source,windowId:2,url:'https://example.com/'}]) {
    await assert.rejects(dedicated.target({tabs:{get:async()=>{if(!tab)throw new Error('closed');return tab;}}},session,2),/Janela dedicada/);
  }
  await assert.rejects(dedicated.target({},session,1),/Janela dedicada/);
});
test('falha ao mover a cópia limpa somente a cópia, mantendo a aba original', async () => {
  const removed=[];
  const api={tabs:{duplicate:async()=>({id:20}),remove:async id=>removed.push(id)},windows:{create:async()=>{throw new Error('falha');}}};
  await assert.rejects(dedicated.create(api,source),/falha/);
  assert.deepEqual(removed,[20]);
});
test('vínculo inválido não vira coleta na aba ativa', () => {
  assert.equal(dedicated.binding(''),null);
  for (const query of ['?dedicatedTab=1','?dedicatedTab=abc&dedicatedWindow=2','?dedicatedTab=-1&dedicatedWindow=2']) assert.throws(()=>dedicated.binding(query),/inválido/);
});

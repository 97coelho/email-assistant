const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require('node:path').join(__dirname,'../content-attachments.js'),'utf8');
function setup({name='relatorio.txt',url='/attachment/file',type='text/plain',body='Informação útil',size=null,blocked=false,change=false}={}) {
  let calls=0;
  const read={text:'Mensagem',sourceUrl:'https://outlook.office.com/mail/id/1',query:'cliente'};
  const node={isConnected:true,textContent:name,getClientRects:()=>[1],closest:()=>blocked?{}:null,
    getAttribute:key=>({download:name,href:url}[key]??null),hasAttribute:key=>key==='download',matches:()=>true,querySelectorAll:()=>[]};
  const root={getClientRects:()=>[1],querySelectorAll:()=>[node],contains:n=>n===node};
  const context={URL,AbortController,Uint8Array,TypeError,crypto:require('node:crypto').webcrypto,setTimeout,clearTimeout,btoa,
    location:{href:read.sourceUrl,origin:'https://outlook.office.com'},getComputedStyle:()=>({visibility:'visible'}),
    document:{querySelectorAll:selector=>selector.includes('ReadingPane')?[root]:[]},
    emailResearch:{read:()=>({...read})},fetch:async(_url,options)=>{calls++;assert.equal(options.redirect,'error');assert.equal(options.credentials,'same-origin');if(change)read.text='Outra mensagem';return new Response(body,{headers:{'Content-Type':type,...(size?{'Content-Length':String(size)}:{})}});}};
  vm.createContext(context);vm.runInContext(source,context);
  return {api:context.emailResearchAttachments,read,node,calls:()=>calls};
}
test('diagnóstico não baixa arquivos e recusa formatos fora de PDF/DOCX/TXT',()=>{
  for(const name of ['foto.png','planilha.xlsx','arquivo.zip']){const env=setup({name});assert.equal(env.api.scan().items.length,0);assert.equal(env.calls(),0);}
  const env=setup();assert.equal(env.api.scan().items[0].available,true);assert.equal(env.calls(),0);
});
test('não coleta links no corpo do e-mail nem links de outros domínios',()=>{
  assert.equal(setup({blocked:true}).api.scan().items.length,0);
  assert.equal(setup({url:'https://example.com/attachment'}).api.scan().items[0].available,false);
  assert.equal(setup({url:'javascript:alert(1)'}).api.scan().items[0].available,false);
});
test('obtém bytes de arquivo reconhecido e aceita MIME de DOCX',async()=>{
  for(const type of ['text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document']){
    const env=setup({type});const item=env.api.scan().items[0];const file=await env.api.obtain(item.token);
    assert.equal(Buffer.from(file.base64,'base64').toString(),'Informação útil');
  }
});
test('recusa troca de mensagem antes e durante a obtenção',async()=>{
  const env=setup();const item=env.api.scan().items[0];env.read.text='Mudou';
  await assert.rejects(env.api.obtain(item.token),/mensagem mudou/);assert.equal(env.calls(),0);
  const second=setup({change:true});await assert.rejects(second.api.obtain(second.api.scan().items[0].token),/mensagem mudou/);
});
test('recusa páginas de login e limites de tamanho antes de devolver dados',async()=>{
  for(const options of [{type:'text/html'},{size:21*1024*1024}]){
    const env=setup(options);await assert.rejects(env.api.obtain(env.api.scan().items[0].token),/página|20 MB/);
  }
});
test('troca do link após diagnóstico invalida a leitura',async()=>{
  const env=setup();const item=env.api.scan().items[0];env.node.getAttribute=key=>key==='href'?'/outro':key==='download'?'relatorio.txt':null;
  await assert.rejects(env.api.obtain(item.token),/mensagem mudou/);assert.equal(env.calls(),0);
});
test('aceita consulta vazia normalizada como null na captura do e-mail',()=>{
  const env=setup();env.read.query='';
  assert.equal(env.api.scan({...env.read,query:null}).items.length,1);
});

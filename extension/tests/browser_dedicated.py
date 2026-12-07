"""Dedicated-window integration with a localhost Outlook fixture and temporary Firefox profile."""
import json, tempfile, zipfile, shutil, threading, io
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from selenium import webdriver
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.common.by import By

HTML = b'''<!doctype html><meta charset="utf-8"><title>Outlook synthetic</title>
<input aria-label="Pesquisar" value="Teste"><div role="listbox"></div>
<div data-app-section="ReadingPane"><h2 role="heading">Anterior</h2><div role="document">Corpo anterior</div>
<a download="documento.txt" href="/attachment/documento.txt">documento.txt</a>
<a download="documento.docx" href="/attachment/documento.docx">documento.docx</a>
<a download="documento.pdf" href="/attachment/documento.pdf">documento.pdf</a>
<a download="ruim.pdf" href="/attachment/ruim.pdf">ruim.pdf</a>
<button>indisponivel.txt</button><button>planilha.xlsx</button></div>
<script>
for(let i=0;i<3;i++){
 const row=document.createElement('div');row.setAttribute('role','option');row.setAttribute('data-itemid','row-'+i);
 row.setAttribute('aria-selected','false');row.textContent='Mensagem '+i;
 row.onclick=()=>{document.querySelectorAll('[role=option]').forEach(n=>n.setAttribute('aria-selected','false'));row.setAttribute('aria-selected','true');
 setTimeout(()=>{document.querySelector('h2').textContent='Mensagem '+i;document.querySelector('[role=document]').textContent='Texto exclusivo ['+i+']';},300);};
 document.querySelector('[role=listbox]').append(row);
}
</script>'''
doc = io.BytesIO()
with zipfile.ZipFile(doc, 'w') as z:
    z.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
    z.writestr('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
    z.writestr('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Documento DOCX vinculado</w:t></w:r></w:p></w:body></w:document>')
stream=b'BT /F1 12 Tf 72 720 Td (Documento PDF vinculado) Tj ET'
objects=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',b'<< /Length '+str(len(stream)).encode()+b' >>\nstream\n'+stream+b'\nendstream']
pdf=b'%PDF-1.4\n';offsets=[]
for n,obj in enumerate(objects,1):
    offsets.append(len(pdf));pdf+=f'{n} 0 obj\n'.encode()+obj+b'\nendobj\n'
xref=len(pdf);pdf+=b'xref\n0 6\n0000000000 65535 f \n'+b''.join(f'{offset:010d} 00000 n \n'.encode() for offset in offsets)+f'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF'.encode()
FILES={'/attachment/documento.txt':(b'Documento TXT vinculado','text/plain'),'/attachment/documento.docx':(doc.getvalue(),'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),'/attachment/documento.pdf':(pdf,'application/pdf'),'/attachment/ruim.pdf':(b'invalid','application/pdf')}
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        body, mime = FILES.get(self.path,(HTML,'text/html'))
        self.send_response(200); self.send_header('Content-Type',mime); self.end_headers(); self.wfile.write(body)
    def log_message(self, *_): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
root=Path(__file__).resolve().parents[1]
work=Path(tempfile.mkdtemp(prefix='emails-dedicated-test-',dir=Path.home()))
uuid='b17f64e8-8e18-4106-b515-23a0d7d6ea83'
options=webdriver.FirefoxOptions(); options.add_argument('-headless')
options.set_preference('extensions.webextensions.uuids',json.dumps({'pesquisa-emails@local.invalid':uuid}))
service=Service(shutil.which('geckodriver'),service_args=['--allow-system-access','--profile-root',str(work)],log_output=str(work/'gecko.log'))
driver=webdriver.Firefox(options=options,service=service)
HELPER='''
globalThis.testUseSource = source => { activeOutlook = async () => source; };
globalThis.testTransfer = () => transferred;
browser.runtime.onMessage.addListener(message=>{
 if (!dedicated || message.testDedicated === undefined) return undefined;
 return archiveReady.then(async()=>{
   if(message.testDedicated==='list') document.querySelector('#collect').click();
   if(message.testDedicated==='select') document.querySelector('#select-all').click();
   if(message.testDedicated==='attachments') document.querySelector('#collect-attachments').checked=true;
   if(message.testDedicated==='diagnose') document.querySelector('#diagnose-attachments').click();
   if(message.testDedicated==='collect') document.querySelector('#collect-selected').click();
   if(message.testDedicated==='focus-work') await browser.windows.update(message.windowId,{focused:true});
   return {busy,status:status.textContent,count:captures.size,listed:listedResults.size,selected:selectedResults.size,session:dedicated,diagnostic:document.querySelector('#attachment-diagnostic').textContent,attachments:[...captures.values()].filter(r=>r.kind==='attachment').map(r=>({name:r.title,parent:r.parentId})),reports:queueSnapshot().map(r=>r.attachments)};
 });
});
'''
try:
    package=work/'test.xpi'
    with zipfile.ZipFile(package,'w',zipfile.ZIP_DEFLATED) as z:
        for p in root.rglob('*'):
            if not p.is_file() or set(p.relative_to(root).parts).intersection({'node_modules','tests','scripts'}): continue
            if p.name=='manifest.json':
                manifest=json.loads(p.read_text());manifest['host_permissions'].append('http://127.0.0.1/*');z.writestr(p.name,json.dumps(manifest))
            elif p.name=='dedicated.js':
                # Restrict the fixture exception to the temporary test package.
                z.writestr(p.name,p.read_text().replace("return url.protocol === 'https:'", "return (url.protocol === 'http:' && url.hostname === '127.0.0.1') || url.protocol === 'https:'"))
            elif p.name=='content-attachments.js': z.writestr(p.name,p.read_text().replace("['https:', 'blob:']","['https:', 'blob:', 'http:']"))
            elif p.name=='panel.js': z.writestr(p.name,p.read_text()+HELPER)
            else:z.write(p,p.relative_to(root))
    driver.install_addon(str(package),temporary=True)
    driver.set_context('chrome')
    driver.execute_script("gBrowser.selectedBrowser.loadURI(Services.io.newURI(arguments[0]),{triggeringPrincipal:Services.scriptSecurityManager.getSystemPrincipal()});",f'moz-extension://{uuid}/panel.html')
    driver.set_context('content');driver.set_script_timeout(30)
    WebDriverWait(driver,15).until(lambda d:d.title=='Pesquisa de e-mails')
    controller=driver.current_window_handle
    created=driver.execute_async_script('''const done=arguments[arguments.length-1];
      (async()=>{
        let source=await browser.tabs.create({url:arguments[0],active:false});
        for(let n=0;n<100;n++){source=await browser.tabs.get(source.id);if(source.status==='complete'&&source.url===arguments[0])break;await new Promise(r=>setTimeout(r,100));}
        testUseSource(source);
        done({source});
      })().catch(e=>done({error:e.message}));''',f'http://127.0.0.1:{server.server_port}/mail/')
    assert 'error' not in created,created
    driver.find_element(By.ID,'dedicated-window').click()
    created['session']=WebDriverWait(driver,15).until(lambda d:d.execute_script('return testTransfer()'))
    WebDriverWait(driver,15).until(lambda d:len(d.window_handles)>=3)
    # Open the real sidebar in the dedicated browser window through Firefox chrome.
    driver.switch_to.window(driver.window_handles[-1])
    driver.set_context('chrome')
    sidebar_keys=driver.execute_script("return Array.from(SidebarController.sidebars.keys()).filter(k=>k.includes('pesquisa'))")
    driver.execute_async_script('const done=arguments[arguments.length-1];SidebarController.show(arguments[0]).then(()=>done(true),e=>done(e.message));',sidebar_keys[0])
    driver.set_context('content');driver.switch_to.window(controller)
    def command(action, **extra):
        return driver.execute_async_script('const done=arguments[arguments.length-1];browser.runtime.sendMessage(arguments[0]).then(done,e=>done({error:e.message}));',{'testDedicated':action,**extra})
    state=WebDriverWait(driver,15).until(lambda d:command('state'))
    assert state['session']==created['session'],state
    command('diagnose')
    diagnostic=WebDriverWait(driver,15).until(lambda d:(s:=command('state')) and not s['busy'] and s['diagnostic'] and s)
    assert 'documento.pdf' in diagnostic['diagnostic'] and 'planilha.xlsx' not in diagnostic['diagnostic'],diagnostic
    assert diagnostic['count']==0
    command('attachments')
    command('list')
    WebDriverWait(driver,30).until(lambda d:(s:=command('state')) and not s['busy'] and s['listed']==3)
    command('select')
    WebDriverWait(driver,10).until(lambda d:not command('state')['busy'])
    command('collect')
    command('focus-work',windowId=created['source']['windowId'])
    WebDriverWait(driver,40).until(lambda d:(s:=command('state')) and not s['busy'] and s['count']==12)
    state=command('state')
    assert '3 de 3' in state['status'],state
    assert len(state['attachments'])==9 and len({r['parent'] for r in state['attachments']})==3,state
    for report in state['reports']:
        assert len(report['items'])==5,report
        assert sum(item['status']=='Texto extraído e salvo' for item in report['items'])==3,report
        assert any(item['name']=='ruim.pdf' and 'Não extraído' in item['status'] for item in report['items']),report
    focused=driver.execute_async_script('const done=arguments[arguments.length-1];browser.windows.getLastFocused().then(w=>done(w.id));')
    assert focused==created['source']['windowId'],focused
    source=driver.execute_async_script('const done=arguments[arguments.length-1];browser.tabs.get(arguments[0]).then(done);',created['source']['id'])
    assert source['url']==created['source']['url']
    # Removing only the dedicated target must fail visibly, never read the work tab.
    driver.execute_async_script('const done=arguments[arguments.length-1];browser.tabs.create({windowId:arguments[0],url:"about:blank",active:false}).then(()=>browser.tabs.remove(arguments[1])).then(()=>done(true));',created['session']['windowId'],created['session']['tabId'])
    command('list')
    state=WebDriverWait(driver,10).until(lambda d:(s:=command('state')) and not s['busy'] and s)
    assert 'Janela dedicada' in state['status'] and state['count']==12,state
    print('PASS: PDF/DOCX/TXT extraction and automatic parent links, diagnostic without downloads, invalid/manual files, dedicated sidebar, real tab duplication, background collection without focus theft, original tab preserved, closed target refuses fallback.',flush=True)
finally:
    driver.quit();server.shutdown();shutil.rmtree(work)

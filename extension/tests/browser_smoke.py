"""Synthetic integration checks: pip install selenium; python extension/tests/browser_smoke.py. Requires Firefox and geckodriver on PATH."""
import json, tempfile, zipfile, base64, io, shutil
from pathlib import Path
from selenium import webdriver
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
root = Path(__file__).resolve().parents[1]
work = Path(tempfile.mkdtemp(prefix='emails-browser-test-', dir=Path.home()))
uuid = 'b17f64e8-8e18-4106-b515-23a0d7d6ea83'
options = webdriver.FirefoxOptions()
options.add_argument('-headless')
options.set_preference('extensions.webextensions.uuids', json.dumps({'pesquisa-emails@local.invalid': uuid}))
service = Service(shutil.which('geckodriver'), service_args=['--allow-system-access', '--profile-root', str(work)], log_output=str(work/'gecko.log'))
driver = webdriver.Firefox(options=options, service=service)
try:
    package = work/'test.xpi'
    with zipfile.ZipFile(package, 'w', zipfile.ZIP_DEFLATED) as z:
        for p in root.rglob('*'):
            if not p.is_file() or set(p.relative_to(root).parts).intersection({'node_modules', 'tests', 'scripts'}): continue
            if p.name == 'panel.js':
                fixture = "\nglobalThis.seedTestCollection = () => { collection.set('synthetic-email', {title:'E-mail de exemplo', text:'Texto do e-mail', sourceUrl:'https://outlook.cloud.microsoft/mail/id/test', query:'Processo', capturedAt:'2026-09-09T00:00:00Z', scope:'Teste'}); renderCollection(); };"
                z.writestr('panel.js', p.read_text() + fixture)
            else: z.write(p, p.relative_to(root))
    driver.install_addon(str(package), temporary=True)
    driver.set_context('chrome')
    driver.execute_script("gBrowser.selectedBrowser.loadURI(Services.io.newURI(arguments[0]), {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});", f'moz-extension://{uuid}/panel.html')
    driver.set_context('content')
    WebDriverWait(driver, 15).until(lambda d: d.title == 'Pesquisa de e-mails')
    driver.set_script_timeout(70)
    print('panel:', driver.title, flush=True)
    def extract(name, data):
        return driver.execute_async_script('''const done = arguments[arguments.length-1];
        const bytes = Uint8Array.from(atob(arguments[1]), c => c.charCodeAt(0));
        attachmentReader.read(new File([bytes], arguments[0])).then(done, e=>done({error:e.message}));''', name, base64.b64encode(data).decode())
    assert extract('test.txt', 'Processo Câmara 123'.encode())['text'] == 'Processo Câmara 123'
    assert 'error' in extract('test.exe', b'abc')
    doc = io.BytesIO()
    with zipfile.ZipFile(doc, 'w') as z:
        z.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        z.writestr('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
        z.writestr('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Processo DOCX 456</w:t></w:r></w:p></w:body></w:document>')
    result = extract('test.docx', doc.getvalue())
    print('DOCX:', result, flush=True)
    assert 'Processo DOCX 456' in result.get('text','')
    stream = b'BT /F1 12 Tf 72 720 Td (Processo PDF 789) Tj ET'
    objects = [b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>', b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', b'<< /Length '+str(len(stream)).encode()+b' >>\nstream\n'+stream+b'\nendstream']
    pdf = b'%PDF-1.4\n'; offsets = [0]
    for n, obj in enumerate(objects,1):
        offsets.append(len(pdf)); pdf += f'{n} 0 obj\n'.encode()+obj+b'\nendobj\n'
    xref = len(pdf)
    pdf += b'xref\n0 6\n0000000000 65535 f \n'+b''.join(f'{offset:010d} 00000 n \n'.encode() for offset in offsets[1:])
    pdf += f'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF'.encode()
    result = extract('test.pdf', pdf)
    print('PDF:', result, flush=True)
    assert 'Processo PDF 789' in result.get('text','')
    assert 'error' in extract('broken.pdf', b'not pdf')
    assert 'sem texto' in extract('scanned.pdf', pdf.replace(b'Processo PDF 789', b'               ')).get('error', '')
    files = work
    (files/'source.txt').write_text('Pagamento Câmara 123')
    (files/'bad.pdf').write_bytes(b'invalid')
    driver.execute_script("seedTestCollection();")
    driver.execute_script("document.querySelector('#attachment-source').value = '1';")
    driver.find_element(By.ID,'attachment-files').send_keys(str(files/'source.txt')+'\n'+str(files/'bad.pdf'))
    driver.find_element(By.ID,'import-attachments').click()
    WebDriverWait(driver, 70).until(lambda d: 'encerrada' in d.find_element(By.ID,'status').text)
    assert '2 fontes' in driver.find_element(By.ID,'saved-count').text
    assert 'não importado' in driver.find_element(By.ID,'attachment-status').text
    driver.find_element(By.ID,'attachment-query').send_keys('camara')
    assert '1 de 1' in driver.find_element(By.ID,'attachment-results').text
    driver.find_element(By.ID,'attachment-query').clear()
    driver.find_element(By.ID,'attachment-query').send_keys('ausente')
    assert '0 de 1' in driver.find_element(By.ID,'attachment-results').text

    driver.find_element(By.ID,'import-attachments').click()
    WebDriverWait(driver, 70).until(lambda d: 'encerrada' in d.find_element(By.ID,'status').text and not d.find_element(By.ID,'import-attachments').get_attribute('disabled'))
    assert '2 fontes' in driver.find_element(By.ID,'saved-count').text
    exported = driver.execute_async_script("""const done = arguments[arguments.length-1];
    const original = URL.createObjectURL;
    URL.createObjectURL = blob => { blob.text().then(done); return original(blob); };
    const originalClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function() {};
    document.querySelector('#export').click();
    URL.createObjectURL = original;
    HTMLAnchorElement.prototype.click = originalClick;
    """)
    assert 'FONTE 1' in exported and 'FONTE 2' in exported and 'FONTE 3' not in exported
    assert 'Vínculo informado pelo usuário: E-mail de exemplo' in exported
    assert 'Pagamento Câmara 123' in exported and 'https://outlook.cloud.microsoft/mail/id/test' in exported
    driver.execute_script('''
    document.body.replaceChildren();
    const input = document.createElement('input'); input.setAttribute('aria-label', 'Pesquisar'); input.value = 'Teste';
    const list = document.createElement('div'); list.setAttribute('role','listbox');
    list.style.cssText = 'height:200px;overflow-y:auto;position:relative';
    const spacer = document.createElement('div'); spacer.style.height='2000px'; list.append(spacer);
    const render = () => {
      list.querySelectorAll('[role=option]').forEach(el=>el.remove());
      const start = Math.floor(list.scrollTop/50);
      for (let n=start; n<Math.min(40,start+5); n++) {
        const row = document.createElement('div'); row.setAttribute('role','option'); row.setAttribute('data-itemid', String(n));
        row.textContent='Mensagem '+n; row.style.cssText=`position:absolute;top:${n*50}px;height:50px`;
        list.append(row);
      }
    };
    list.addEventListener('scroll',render); document.body.append(input,list); list.scrollTop=200; render();
    ''')
    batch = driver.execute_async_script((root/'content.js').read_text() + '''const done=arguments[arguments.length-1];
      (async()=>{ emailResearch.startCollection(); let batch; do { batch=await emailResearch.collectNext(); } while(!batch.done); done(batch); })().catch(e=>done({error:e.message}));
    ''')
    assert batch.get('total') == 40 and batch.get('reason') == 'end-observed', batch
    assert driver.execute_script("return document.querySelector('[role=listbox]').scrollTop") == 200
    print('PASS: TXT, DOCX, PDF, invalid and textless files, mixed import, search, origin, deduplication, export and virtualized scrolling.', flush=True)

finally:
    driver.quit()
    shutil.rmtree(work)

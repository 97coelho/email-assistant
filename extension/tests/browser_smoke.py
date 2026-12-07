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
                fixture = (root/'content.js').read_text() + '\n' + (root/'tests/panel-fixture.js').read_text()
                z.writestr('panel.js', p.read_text() + '\n' + fixture)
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
    driver.execute_async_script("const done=arguments[arguments.length-1]; seedTestCollection().then(()=>done(true),e=>done({error:e.message}));")
    driver.execute_script("document.querySelector('#attachment-source').value = '1';")
    driver.find_element(By.ID,'attachment-files').send_keys(str(files/'source.txt')+'\n'+str(files/'bad.pdf'))
    driver.find_element(By.ID,'import-attachments').click()
    WebDriverWait(driver, 70).until(lambda d: 'encerrada' in d.find_element(By.ID,'status').text)
    assert '2 fontes' in driver.find_element(By.ID,'saved-count').text, driver.execute_script("return {status:document.querySelector('#status').textContent,report:document.querySelector('#attachment-status').textContent,storage:document.querySelector('#storage-status').textContent}")
    assert 'não importado' in driver.find_element(By.ID,'attachment-status').text
    driver.find_element(By.ID,'attachment-query').send_keys('camara')
    assert '1 de 1' in driver.find_element(By.ID,'attachment-results').text
    driver.find_element(By.ID,'attachment-query').clear()
    driver.find_element(By.ID,'attachment-query').send_keys('ausente')
    assert '0 de 1' in driver.find_element(By.ID,'attachment-results').text

    driver.find_element(By.ID,'import-attachments').click()
    WebDriverWait(driver, 70).until(lambda d: 'encerrada' in d.find_element(By.ID,'status').text and not d.find_element(By.ID,'import-attachments').get_attribute('disabled'))
    assert '2 fontes' in driver.find_element(By.ID,'saved-count').text, driver.execute_script("return {status:document.querySelector('#status').textContent,report:document.querySelector('#attachment-status').textContent,storage:document.querySelector('#storage-status').textContent}")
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
    driver.set_window_size(420, 800)
    def seed_batch(records):
        driver.execute_async_script("const done=arguments[arguments.length-1]; seedBatch(arguments[0]).then(()=>done(true),e=>done({error:e.message}));", records)
    def collect_all():
        driver.find_element(By.ID, 'select-all').click()
        driver.find_element(By.ID, 'collect-selected').click()
    def wait_batch():
        WebDriverWait(driver, 70).until(lambda d: d.find_element(By.ID, 'stop-batch').get_attribute('hidden') is not None)
    seed_batch([{'text':'Informação A.'}, {'text':'Informação B.'}, {'text':'Novidade. Informação A.'}])
    assert not driver.find_element(By.ID, 'collect-selected').is_enabled()
    collect_all()
    wait_batch()
    assert '3 de 3' in driver.find_element(By.ID, 'status').text
    assert '2 fontes' in driver.find_element(By.ID, 'saved-count').text
    assert 'origem(ns)' in driver.find_element(By.ID, 'saved').text
    assert not driver.find_element(By.ID, 'collect-selected').is_enabled()
    assert len(driver.find_elements(By.CSS_SELECTOR, '#saved input[type=checkbox]')) == 0
    driver.execute_script('window.scrollTo(0,document.body.scrollHeight)')
    for identifier in ['collect-selected', 'collection-counter']:
        top = driver.execute_script('return document.getElementById(arguments[0]).getBoundingClientRect().top', identifier)
        assert 0 <= top < 250, (identifier, top)
    seed_batch([{'text':'Mensagem válida.'}, {'text':'Falha.', 'fail':True}, {'text':'Outra mensagem válida.'}])
    collect_all()
    wait_batch()
    assert '2 de 3' in driver.find_element(By.ID, 'status').text
    assert '1 falha(s)' in driver.find_element(By.ID, 'status').text
    assert len(driver.find_elements(By.CSS_SELECTOR, '#results input:checked')) == 1
    seed_batch([{'text':'Primeira mensagem.'}, {'text':'Segunda mensagem.', 'delay':10000}, {'text':'Terceira mensagem.'}])
    collect_all()
    WebDriverWait(driver, 20).until(lambda d: 'Coletando 2 de 3' in d.find_element(By.ID, 'status').text)
    driver.find_element(By.ID, 'stop-batch').click()
    wait_batch()
    assert '1 fontes' in driver.find_element(By.ID, 'saved-count').text
    assert len(driver.find_elements(By.CSS_SELECTOR, '#results input:checked')) == 2
    assert 'Coleta interrompida' in driver.find_element(By.ID, 'status').text
    driver.refresh()
    WebDriverWait(driver, 15).until(lambda d: 'restauradas' in d.find_element(By.ID,'storage-status').text)
    assert not driver.find_element(By.ID,'collect-selected').is_enabled()
    driver.find_element(By.CSS_SELECTOR, '#previous-queue summary').click()
    assert driver.find_element(By.ID,'previous-queue').text.count('Pendente: exige nova listagem.') == 2
    driver.find_element(By.CSS_SELECTOR, '#saved button').click()
    WebDriverWait(driver, 10).until(lambda d: '0 fontes' in d.find_element(By.ID, 'saved-count').text)
    # Preserve a contained original, its linked attachment, and interrupted queue across reload.
    seed_batch([{'text':'Visita confirmada.'}, {'text':'Amanhã. Visita confirmada.'}])
    collect_all()
    wait_batch()
    assert driver.execute_script('return archiveTestState.captures.size') == 2
    stored = driver.execute_async_script("""const done=arguments[arguments.length-1];
      (async()=>{
        const first = [...archiveTestState.captures.values()][0];
        await addCapture({kind:'attachment', title:'vinculado.txt', text:'Documento de vistoria', parentId:first.id, fileHash:'a'.repeat(64)});
        done(emailArchive.jsonl(archiveTestState.captures));
      })().catch(e=>done({error:e.message}));""")
    rows = [json.loads(line) for line in stored.splitlines()]
    assert len(rows) == 3 and rows[0]['containedIn'] == rows[1]['id']
    assert rows[2]['parentId'] == rows[0]['id']
    driver.refresh()
    WebDriverWait(driver, 15).until(lambda d: 'restauradas' in d.find_element(By.ID,'storage-status').text)
    assert driver.execute_script('return archiveTestState.captures.size') == 3
    assert '2 fontes' in driver.find_element(By.ID,'saved-count').text, driver.execute_script("return {status:document.querySelector('#status').textContent,report:document.querySelector('#attachment-status').textContent,storage:document.querySelector('#storage-status').textContent}")
    assert not driver.find_element(By.ID,'collect-selected').is_enabled()
    assert 'liste novamente' in driver.find_element(By.ID,'previous-queue').text
    assert driver.execute_script('return emailArchive.jsonl(archiveTestState.captures)') == stored
    (files/'saved.jsonl').write_text(stored)
    driver.find_element(By.ID,'jsonl-file').send_keys(str(files/'saved.jsonl'))
    driver.find_element(By.ID,'import-jsonl').click()
    WebDriverWait(driver, 10).until(lambda d: '0 capturas importadas' in d.find_element(By.ID,'status').text)
    driver.find_element(By.ID,'clear').click()
    WebDriverWait(driver, 10).until(lambda d: '0 fontes' in d.find_element(By.ID,'saved-count').text)
    driver.find_element(By.ID,'import-jsonl').click()
    WebDriverWait(driver, 10).until(lambda d: '3 capturas importadas' in d.find_element(By.ID,'status').text)
    assert driver.execute_script('return emailArchive.jsonl(archiveTestState.captures)') == stored
    # An aborted transaction must roll back both records and progress.
    transactional = driver.execute_async_script("""const done=arguments[arguments.length-1];
      (async()=>{
        const store = await emailArchive.open('atomic-test');
        const record = await emailArchive.capture({text:'Primeiro',title:'Teste'});
        await store.commit({revision:0, additions:[record], queue:[{status:'saved'}], order:[record.id]});
        const extra = await emailArchive.capture({text:'Segundo',title:'Teste'});
        let aborted = false, conflict = false;
        try { await store.commit({revision:1, additions:[extra,record], queue:[], order:[record.id,extra.id]}); } catch { aborted = true; }
        try { await store.commit({revision:0, removals:[record.id], queue:[], order:[]}); } catch { conflict = true; }
        store.close();
        const reopened = await emailArchive.open('atomic-test');
        const state = await reopened.load(); reopened.close();
        done({aborted,conflict,count:state.captures.size,revision:state.state.revision,queue:state.state.queue});
      })().catch(e=>done({error:e.message}));""")
    assert transactional == {'aborted':True,'conflict':True,'count':1,'revision':1,'queue':[{'status':'saved'}]}, transactional
    # Failure at the panel boundary must preserve collection and display a persistent error.
    failed = driver.execute_async_script("""const done=arguments[arguments.length-1];
      const original=archiveTestState.store.commit;
      archiveTestState.store.commit=async()=>{throw new DOMException('Sem espaço','QuotaExceededError');};
      addCapture({text:'Não salvar',title:'Falha'}).then(()=>done(false),()=>done(archiveTestState.captures.size)).finally(()=>{archiveTestState.store.commit=original;});""")
    assert failed == 3
    assert 'Falha de armazenamento' in driver.find_element(By.ID,'storage-status').text
    driver.refresh()
    WebDriverWait(driver, 15).until(lambda d: 'restauradas' in d.find_element(By.ID,'storage-status').text)
    assert driver.execute_script('return emailArchive.jsonl(archiveTestState.captures)') == stored
    print('PASS: durable originals, containment, JSONL round trip, queue restoration, rollback, concurrent revision and storage failure.', flush=True)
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
    print('PASS: TXT, DOCX, PDF, invalid and textless files, mixed import, search, origin, deduplication, export, batch collection, partial failure, cancellation and virtualized scrolling.', flush=True)

finally:
    driver.quit()
    shutil.rmtree(work)

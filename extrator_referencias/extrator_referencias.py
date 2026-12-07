#!/usr/bin/env python3
"""Extração de dados não estruturados da caixa de e-mail para uma tabela de referências.

Os números que ligam um processo ao trabalho de um colega não estão em nenhum
campo estruturado: aparecem soltos em nomes de anexos, assuntos e corpos de
e-mail. Este comando os extrai com expressões regulares e cruza pelo nome do
cliente com as pastas de processos:

  cotação (Qddmmaa-nnn)  →  PDF de proposta do colega ("<prefixo>NNNNN_26 - ....pdf")
  →  pasta que ele compartilha pelo OneDrive ("<prefixo da pasta>NNNNN")
  →  processo da filial ("Cliente - EXP 15xxx").

Tudo é somente leitura: caixa do Outlook pelo índice do Windows Search do PC
Windows (ssh) e pastas de processos no NAS pelo túnel SMB. A única escrita é a
planilha gerada (local e, salvo --sem-enviar, cópia no destino configurado).
Endereços, nomes e caminhos ficam em config.json (fora do git).
"""
from __future__ import annotations

import argparse
import base64
import collections
import datetime as dt
import json
import re
import socket
import subprocess
import sys
import time
import unicodedata
from pathlib import Path

AQUI = Path(__file__).resolve().parent
PS_INDICE = AQUI / 'indice_outlook.ps1'
CONFIG = AQUI / 'config.json'
SAIDA_PADRAO = AQUI / 'saida'
PORTA_SMB_LOCAL = 4445
CHAVES_CONFIG = ('remetente_nome', 'remetente_email', 'prefixos_pasta', 'ssh_host', 'nas_ip',
                 'smb_compartilhamento', 'pasta_processos', 'destino_scp')

STATUS_FALTA = 'FALTA a pasta (sem compartilhamento)'
STATUS_OK = 'Pasta compartilhada'
STATUS_SEM = 'Sem proposta na caixa'
ORDEM_STATUS = {STATUS_FALTA: 0, STATUS_OK: 1, STATUS_SEM: 2}

STOP = {'de', 'da', 'do', 'dos', 'das', 'e', 'exp', 'imp'}
RE_Q = re.compile(r'\bQ?0?(\d{6})-0?(\d{2,3})\b')


def carregar_config(caminho: Path = CONFIG) -> dict:
    if not caminho.exists():
        raise SystemExit(f'Falta {caminho}. Copie config.example.json para config.json e preencha.')
    cfg = json.loads(caminho.read_text(encoding='utf-8'))
    faltando = [k for k in CHAVES_CONFIG if not cfg.get(k)]
    if faltando:
        raise SystemExit(f'{caminho}: faltam {", ".join(faltando)}')
    if isinstance(cfg['prefixos_pasta'], str):
        cfg['prefixos_pasta'] = [cfg['prefixos_pasta']]
    cfg.setdefault('apelido', cfg['remetente_nome'].split()[0])
    cfg.setdefault('empresa_cliente', '')
    cfg.setdefault('prefixo_proposta', '')
    cfg.setdefault('nome_planilha', 'Referencias x {apelido}.xlsx')
    return cfg


def empresa(cfg: dict) -> str:
    return cfg.get('empresa_cliente') or 'empresa cliente'


def pasta_esperada(cfg: dict, ref: str) -> str:
    return f"{cfg['prefixos_pasta'][0]}{ref}"


def re_compartilhou(cfg: dict) -> re.Pattern:
    prefixos = '|'.join(re.escape(x) for x in cfg['prefixos_pasta'])
    return re.compile(re.escape(cfg['remetente_nome']) +
                      rf' compartilhou a pasta "((?:{prefixos})(\d{{5}})[^"]*)"')


def re_proposta(cfg: dict) -> re.Pattern:
    prefixo = re.escape(cfg.get('prefixo_proposta') or '')
    return re.compile(rf'(?:{prefixo})?(\d{{5}})(?:_\d\d)? - (.+?)(?: \(\d\))?\.pdf$', re.I)


# ---------------------------------------------------------------- coleta

def rodar_ps(cfg: dict, pedido: dict) -> object:
    script = PS_INDICE.read_text(encoding='utf-8')
    cod = base64.b64encode(script.encode('utf-16-le')).decode()
    r = subprocess.run(['ssh', cfg['ssh_host'], f'powershell -NoProfile -NonInteractive -EncodedCommand {cod}'],
                       input=json.dumps(pedido), capture_output=True, text=True, encoding='utf-8',
                       errors='replace', timeout=900)
    linhas = [l for l in r.stdout.splitlines() if l.strip().startswith(('{', '['))]
    if r.returncode != 0 or not linhas:
        raise SystemExit(f'Falha na consulta ao índice do Outlook (ssh {cfg["ssh_host"]}):\n{r.stderr[-2000:]}')
    return json.loads(linhas[-1])


def lista(x) -> list:
    if x is None:
        return []
    return x if isinstance(x, list) else [x]


def tunel_ativo() -> bool:
    try:
        with socket.create_connection(('127.0.0.1', PORTA_SMB_LOCAL), timeout=3):
            return True
    except OSError:
        return False


def listar_pastas_smb(cfg: dict, caminho: str) -> list[str]:
    smb = ['smbclient', f'//127.0.0.1/{cfg["smb_compartilhamento"]}', '-p', str(PORTA_SMB_LOCAL),
           '-A', str(Path.home() / '.smbcredentials')]
    r = subprocess.run(smb + ['-c', f'cd "{caminho}"; ls'], capture_output=True, text=True, timeout=120)
    if 'NT_STATUS' in r.stdout + r.stderr and r.returncode != 0:
        raise SystemExit(f'smbclient falhou em {caminho}:\n{(r.stdout + r.stderr)[-1000:]}')
    pastas = []
    for l in r.stdout.splitlines():
        m = re.match(r'^  (.+?)\s+D[A-Z]*\s+0\s+\w{3} \w{3}', l)
        if m and not m.group(1).startswith('.'):
            pastas.append(m.group(1))
    return pastas


def coletar_pastas(cfg: dict) -> dict[str, list[str]]:
    aberto_aqui = None
    if not tunel_ativo():
        print('Abrindo túnel SMB temporário...', file=sys.stderr)
        aberto_aqui = subprocess.Popen(['ssh', '-N', '-o', 'ExitOnForwardFailure=yes', '-L',
                                        f'{PORTA_SMB_LOCAL}:{cfg["nas_ip"]}:445', cfg['ssh_host']])
        for _ in range(30):
            if tunel_ativo():
                break
            time.sleep(0.5)
        else:
            aberto_aqui.terminate()
            raise SystemExit('Túnel SMB não abriu (Tailscale e VPN ativos no PC Windows?)')
    try:
        base = cfg['pasta_processos']
        return {'Em andamento': listar_pastas_smb(cfg, base),
                'Finalizado': listar_pastas_smb(cfg, base + r'\#FINALIZADOS')}
    finally:
        if aberto_aqui:
            aberto_aqui.terminate()


def coletar(cfg: dict, desde: str) -> dict:
    print('Consultando a caixa do Outlook (índice do Windows Search)...', file=sys.stderr)
    base = rodar_ps(cfg, {'modo': 'base', 'desde': desde, 'remetente': cfg['remetente_email']})
    remetente, assuntos_q = lista(base.get('remetente')), lista(base.get('assuntos_q'))
    props, shares = extrair_remetente(remetente, cfg)
    termos = sorted(set(props) | set(shares) | {p['q'] for p in props.values() if p['q']})
    print(f'Buscando {len(termos)} referências no corpo dos e-mails...', file=sys.stderr)
    corpo = rodar_ps(cfg, {'modo': 'termos', 'termos': termos}) if termos else {}
    print('Listando pastas de processos no NAS...', file=sys.stderr)
    pastas = coletar_pastas(cfg)
    return {'coletado_em': dt.datetime.now().isoformat(timespec='minutes'), 'desde': desde,
            'remetente': remetente, 'assuntos_q': assuntos_q, 'corpo': corpo, 'pastas': pastas}


# ---------------------------------------------------------------- cruzamento

def norm(s: str) -> list[str]:
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    return [re.sub(r'(.)\1+', r'\1', t) for t in re.findall(r'[a-z]+', s)]


def qnorm(m: re.Match) -> str:
    return f'Q{m.group(1)}-{int(m.group(2)):03d}'


def extrair_remetente(itens: list[dict], cfg: dict):
    """Propostas (ref → dados) e compartilhamentos (ref → [(data, pasta)]) do colega."""
    rx_share, rx_proposta = re_compartilhou(cfg), re_proposta(cfg)
    props: dict[str, dict] = {}
    shares: dict[str, list] = collections.defaultdict(list)
    for x in itens:
        nome = (x.get('itemname') or '').replace('\xa0', ' ')
        assunto = (x.get('subject') or '').replace('\xa0', ' ')
        data = x.get('datereceived') or ''
        m = rx_share.match(nome)
        if m:
            if 'email' in (x.get('kind') or '') and (data, m.group(1)) not in shares[m.group(2)]:
                shares[m.group(2)].append((data, m.group(1)))
            continue
        m = rx_proposta.match(nome)
        if not m:
            continue
        ref, rotulo = m.group(1), m.group(2).strip()
        # assunto de anexo no índice: "arquivo.pdf (RE: assunto da mensagem)"
        msg = assunto[len(nome):].strip()[1:-1] if assunto.startswith(nome) else assunto
        q = RE_Q.search(msg) or RE_Q.search(rotulo)
        p = props.setdefault(ref, {'ref': ref, 'q': None, 'rotulo': rotulo, 'data': data, 'assunto': msg})
        p['data'] = min(p['data'], data)
        if q and not p['q']:
            p['q'] = qnorm(q)
    for lst in shares.values():
        lst.sort()
    return props, dict(shares)


def ler_processos(pastas: dict[str, list[str]]) -> list[dict]:
    procs = []
    for situacao, nomes in pastas.items():
        for nome in nomes:
            if nome.startswith(('_', '#')):
                continue
            m = re.search(r'\b(EXP|IMP)\s*(\d{5})?', nome)
            cliente = re.split(r'\s+-\s+(?:EXP|IMP)|\s+-\s*$', nome)[0].strip()
            procs.append({'pasta': nome, 'cliente': cliente, 'tipo': m.group(1) if m else '',
                          'numero': (m.group(2) or '') if m else '', 'situacao': situacao})
    return procs


def cruzar(dados: dict, cfg: dict) -> dict:
    props, shares = extrair_remetente(lista(dados['remetente']), cfg)
    for ref, sh in shares.items():   # compartilhamento sem PDF de proposta na caixa
        props.setdefault(ref, {'ref': ref, 'q': None, 'rotulo': '', 'data': sh[0][0], 'assunto': '', 'sem_pdf': True})
    assuntos_q = collections.defaultdict(set)
    for x in lista(dados['assuntos_q']) + lista(dados['remetente']):
        s = x.get('subject') or ''
        for m in RE_Q.finditer(s):
            assuntos_q[qnorm(m)].add(s)
    corpo = dados.get('corpo') or {}
    stop = STOP | set(norm(cfg.get('empresa_cliente') or ''))

    tokens = {}
    for r, p in props.items():
        prim = [p['rotulo'], p['assunto']] + (sorted(assuntos_q.get(p['q'], ())) if p['q'] else [])
        sec = lista(corpo.get(r)) + (lista(corpo.get(p['q'])) if p['q'] else [])
        prim_t = set(norm(' '.join(prim)))
        tokens[r] = (set(norm(p['rotulo'])), prim_t, prim_t | set(norm(' '.join(sec))))

    def candidatos(cliente: str):
        toks = [t for t in norm(cliente) if t not in stop and len(t) > 1]
        if not toks:
            return []
        res = []
        for r, niveis in tokens.items():
            for nivel, tk in zip((3, 2, 1), niveis):
                hit = [t for t in toks if t in tk]
                if toks[0] in tk and toks[-1] in tk and len(hit) / len(toks) >= 0.6:
                    res.append((nivel, len(hit) / len(toks), r in shares, props[r]['data'], r))
                    break
        res.sort(reverse=True)
        return [x for x in res if x[:2] == res[0][:2]] if res else []

    linhas, usados = [], set()
    for pr in ler_processos(dados['pastas']):
        cand = candidatos(pr['cliente'])
        refs = [c[-1] for c in cand]
        obs = []
        if cand and cand[0][0] == 1:
            obs.append('Ligado por e-mails do cliente que citam a ref. ou o Q')
        if len(refs) > 1:
            obs.append('Outras propostas possíveis: ' + ', '.join(refs[1:]))
        ref = refs[0] if refs else None
        if ref:
            usados.add(ref)
        p, sh = props.get(ref, {}), shares.get(ref, [])
        status = STATUS_SEM if not ref else (STATUS_OK if sh else STATUS_FALTA)
        linhas.append({
            'Cliente': pr['cliente'], 'Processo': f"{pr['tipo']} {pr['numero']}".strip(),
            'Situação': pr['situacao'], 'Cotação (Q)': p.get('q') or '', 'Ref. proposta': ref or '',
            'Data da proposta': '' if p.get('sem_pdf') else p.get('data', '')[:10],
            'Pasta compartilhada': sh[-1][1] if sh else (f'{pasta_esperada(cfg, ref)} (esperada)' if ref else ''),
            'Compartilhada em': ', '.join(s[0][:10] for s in sh),
            'Status': status, 'Pasta do processo': pr['pasta'], 'Observação': '; '.join(obs),
        })
    linhas.sort(key=lambda l: (ORDEM_STATUS[l['Status']], l['Cliente']))

    def processo_de(ref):
        l = next((l for l in linhas if l['Ref. proposta'] == ref), None)
        return f"{l['Processo']} — {l['Cliente']}" if l else ''

    compart = []
    for ref, sh in shares.items():
        for data, pasta in sh:
            extra = ''
            if ref not in usados:
                extra = next((s for s in sorted(lista(corpo.get(ref))) if s and 'compartilhou' not in s), '')
            compart.append({'Recebido em': data, 'Pasta compartilhada': pasta, 'Ref. proposta': ref,
                            'Processo': processo_de(ref) or '(sem processo correspondente)',
                            'Assunto para buscar no Outlook': f'{cfg["remetente_nome"]} compartilhou a pasta "{pasta}"',
                            'Assunto relacionado': extra})
    compart.sort(key=lambda c: c['Recebido em'], reverse=True)

    propostas = [{'Ref. proposta': r, 'Cotação (Q)': p['q'] or '', 'Rótulo do PDF': p['rotulo'],
                  'Data': '' if p.get('sem_pdf') else p['data'][:10], 'Compartilhada': 'sim' if r in shares else '',
                  'Processo': processo_de(r), 'Assunto do e-mail': p['assunto']}
                 for r, p in sorted(props.items(), reverse=True)]
    return {'processos': linhas, 'compartilhamentos': compart, 'propostas': propostas}


# ---------------------------------------------------------------- planilha

def nome_planilha(cfg: dict) -> str:
    return cfg['nome_planilha'].format(apelido=cfg['apelido'])


def gerar_xlsx(tab: dict, dados: dict, cfg: dict, destino: Path) -> collections.Counter:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    def aba(ws, linhas):
        cols = list(linhas[0]) if linhas else ['(vazio)']
        ws.append(cols)
        for l in linhas:
            ws.append([l[c] for c in cols])
        for c in ws[1]:
            c.font = Font(bold=True, color='FFFFFF')
            c.fill = PatternFill('solid', fgColor='1F4E78')
            c.alignment = Alignment(wrap_text=True, vertical='center')
        ws.freeze_panes = 'A2'
        ws.auto_filter.ref = ws.dimensions
        for i, c in enumerate(cols, 1):
            w = max([len(str(c))] + [len(str(l.get(c, ''))) for l in linhas])
            ws.column_dimensions[get_column_letter(i)].width = min(max(w + 2, 10), 60)
        return cols

    ap, emp = cfg['apelido'], empresa(cfg)
    pastas = ' ou '.join(f'"{x}NNNNN"' for x in cfg['prefixos_pasta'])
    pdf = f'"{cfg["prefixo_proposta"]}NNNNN_26 - Q....pdf"'
    cont = collections.Counter(l['Status'] for l in tab['processos'])
    wb = Workbook()
    leia = wb.active
    leia.title = 'Como ler'
    coletado = dt.datetime.fromisoformat(dados['coletado_em']).strftime('%d/%m/%Y %H:%M')
    texto = [
        [f'Referências extraídas dos e-mails: cotação × proposta de {ap} × processos da filial — dados de {coletado}'],
        [],
        ['Cadeia de referências'],
        [f'1. A {emp} pede a cotação com um número provisório Qddmmaa-nnn, muitas vezes sem o nome do cliente.'],
        [f'2. {ap} responde na mesma thread com o PDF {pdf}. NNNNN é a "Ref. proposta".'],
        [f'3. Quando a cotação é aprovada, {ap} compartilha pelo OneDrive a pasta {pastas}, num e-mail fora da thread do cliente.'],
        ['4. O processo da filial usa outro número (EXP/IMP 15xxx), que é o nome da pasta do processo.'],
        [],
        ['Fontes'],
        [f'- Caixa do Outlook (índice do Windows Search; só leitura). E-mails desde {dados["desde"]}.'],
        [f'- Pastas em \\\\{cfg["nas_ip"]}\\{cfg["smb_compartilhamento"]}\\{cfg["pasta_processos"]} (e #FINALIZADOS).'],
        ['- Processo ↔ proposta: pelo nome do cliente no nome do PDF, no assunto com o mesmo Q ou em e-mails do cliente que citam a ref./Q.'],
        ['- Gerada pelo comando extrator-referencias. Não edite à mão: a próxima execução sobrescreve.'],
        [],
        ['Resumo'],
        *[[f'{k}: {v}'] for k, v in sorted(cont.items(), key=lambda kv: ORDEM_STATUS[kv[0]])],
        [],
        [f'"{STATUS_FALTA}" = existe proposta ligada ao processo, mas nenhum e-mail "compartilhou a pasta {pasta_esperada(cfg, "<ref>")}" na caixa: pedir a {ap}.'],
        [f'"{STATUS_SEM}" = processo anterior ao período, cotado por outra pessoa, ou nome do cliente diferente do usado pela {emp}.'],
    ]
    for linha in texto:
        leia.append(linha)
    leia['A1'].font = Font(bold=True, size=14)
    for r in (3, 9, 15):
        leia.cell(r, 1).font = Font(bold=True, size=12)
    leia.column_dimensions['A'].width = 140

    ws = wb.create_sheet('Processos')
    cols = aba(ws, tab['processos'])
    cor = {0: 'FCE4D6', 1: 'E2EFDA', 2: 'EDEDED'}
    si = cols.index('Status') + 1 if 'Status' in cols else None
    for r in range(2, ws.max_row + 1 if si else 2):
        ws.cell(r, si).fill = PatternFill('solid', fgColor=cor[ORDEM_STATUS[ws.cell(r, si).value]])
    aba(wb.create_sheet('Compartilhamentos'), tab['compartilhamentos'])
    aba(wb.create_sheet('Propostas'), tab['propostas'])
    wb.active = 1
    destino.parent.mkdir(parents=True, exist_ok=True)
    wb.save(destino)
    return cont


def enviar(cfg: dict, arquivo: Path) -> None:
    r = subprocess.run(['scp', '-q', str(arquivo), cfg['destino_scp']], capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit(f'Não consegui copiar para o destino (a planilha está aberta no Excel?):\n{r.stderr}')


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--desde', default='2025-01-01', help='data mínima dos e-mails (AAAA-MM-DD)')
    ap.add_argument('--saida', type=Path, default=SAIDA_PADRAO, help='pasta local da planilha e dos dados brutos')
    ap.add_argument('--config', type=Path, default=CONFIG, help='arquivo de configuração (padrão: config.json)')
    ap.add_argument('--reusar', action='store_true', help='não consulta de novo; usa dados.json da última coleta')
    ap.add_argument('--sem-enviar', action='store_true', help='não copia a planilha para o destino configurado')
    a = ap.parse_args(argv)
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', a.desde):
        ap.error('--desde deve ser AAAA-MM-DD')
    cfg = carregar_config(a.config)

    bruto = a.saida / 'dados.json'
    if a.reusar:
        dados = json.loads(bruto.read_text(encoding='utf-8'))
    else:
        dados = coletar(cfg, a.desde)
        a.saida.mkdir(parents=True, exist_ok=True)
        bruto.write_text(json.dumps(dados, ensure_ascii=False), encoding='utf-8')

    tab = cruzar(dados, cfg)
    planilha = a.saida / nome_planilha(cfg)
    cont = gerar_xlsx(tab, dados, cfg, planilha)
    for k in sorted(cont, key=ORDEM_STATUS.get):
        print(f'{cont[k]:4}  {k}')
    for l in tab['processos']:
        if l['Status'] == STATUS_FALTA:
            print(f"      faltando: {l['Processo'] or '(sem nº)'} {l['Cliente']} — {pasta_esperada(cfg, l['Ref. proposta'])}")
    print(f'Planilha: {planilha}')
    if not a.sem_enviar:
        enviar(cfg, planilha)
        print(f'Copiada para {cfg["destino_scp"]}')


if __name__ == '__main__':
    main()

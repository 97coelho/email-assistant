"""Testes do cruzamento, com dados fictícios. Rodar: venv/bin/python -m unittest extrator_referencias/test_extrator_referencias.py"""
import importlib.util
import tempfile
import unittest
from pathlib import Path

_spec = importlib.util.spec_from_file_location('extrator', Path(__file__).resolve().parent / 'extrator_referencias.py')
rs = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(rs)


def item(nome, assunto=None, data='2026-10-01 10:00', kind='document,communication'):
    return {'itemname': nome, 'subject': assunto or nome, 'datereceived': data, 'kind': kind}


def anexo(pdf, assunto_msg, data='2026-10-01 10:00'):
    return item(pdf, f'{pdf} ({assunto_msg})', data)


def share(pasta, data='2026-10-05 14:00'):
    n = f'Fulano Colega compartilhou a pasta "{pasta}" com você'
    return item(n, n, data, 'email,communication')


CFG = {'remetente_nome': 'Fulano Colega', 'apelido': 'Fulano', 'nas_ip': '192.0.2.1',
       'smb_compartilhamento': 'x', 'pasta_processos': 'p', 'empresa_cliente': 'ACME',
       'prefixos_pasta': ['OS.ACME.', 'DS.ACME.'], 'prefixo_proposta': 'ACME EMBALAGEM - Ref. ',
       'nome_planilha': 'Referencias x {apelido}.xlsx'}

DADOS = {
    'coletado_em': '2026-12-07T09:00', 'desde': '2025-01-01',
    'remetente': [
        # nome do cliente só aparece em outro assunto com o mesmo Q
        anexo('ACME EMBALAGEM - Ref. 20001_26 - Q011026-001.pdf', 'RE: Cotação de embalagem - Brasília, DF - Q011026-001'),
        share('OS.ACME.20001'),
        # proposta sem compartilhamento, Q com zero a menos e espaço não separável no nome
        anexo('ACME EMBALAGEM - Ref. 20002_26 -\xa0Q021026-02.pdf', 'RE: Solic. Orçamento - Q021026-002'),
        # cliente no próprio nome do PDF, numa thread de outro cliente
        anexo('ACME EMBALAGEM - Ref. 20003_26 - Fulano Exemplo.pdf', 'RE: Cotação Entrega | Ref. Beltrano Teste (HHE)'),
        anexo('ACME EMBALAGEM - Ref. 20004_26 - Beltrano Teste.pdf', 'RE: Cotação Entrega | Ref. Beltrano Teste (HHE)'),
        # compartilhamento só ligado pelo corpo
        anexo('ACME EMBALAGEM - Ref. 20005_26 - Q031026-005.pdf', 'RE: Cotação de embalagem - Q031026-005'),
        share('OS.ACME.20005 (ATUALIZADO)'),
        # pasta de processo sem número, só com o nome da empresa cliente entre parênteses
        anexo('ACME EMBALAGEM - Ref. 20006_26 - Pedro Ficticio.pdf', 'RE: Cotação de embalagem - Q041026-001'),
    ],
    'assuntos_q': [
        {'subject': 'RES: Cotação de embalagem - Brasília, DF - Q011026-001 - Ana Paula Ficticia', 'datereceived': ''},
        {'subject': 'Instrução de embalagem | (6000001) Carlos Silva Imaginario - Q021026-002', 'datereceived': ''},
        {'subject': 'Cotação de embalagem - Maria Souza Exemplar - Q099999-001', 'datereceived': ''},
    ],
    'corpo': {'20005': ['RE: Instruções de embalagem | Joana Inventada - Brasília x Lima'], 'Q031026-005': []},
    'pastas': {
        'Em andamento': ['Ana Paula Ficticia - EXP 15001 (ACME)', 'Carlos Silva Imaginario - EXP15002',
                         'Beltrano Teste - IMP 15003 (ACME)', 'Joana Inventada - EXP 15004 (ACME)',
                         'Maria Dina Souza - EXP 15005 (ACME)', 'Sem Numero Ainda', 'Pedro Ficticio (ACME)', '#FINALIZADOS', '_ANTIGOS'],
        'Finalizado': ['Velho Cliente - EXP 12001 (ACME)'],
    },
}


class Testes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tab = rs.cruzar(DADOS, CFG)
        cls.por_cliente = {l['Cliente']: l for l in cls.tab['processos']}

    def test_extrai_propostas_e_q_normalizado(self):
        props, shares = rs.extrair_remetente(DADOS['remetente'], CFG)
        self.assertEqual(props['20002']['q'], 'Q021026-002')
        self.assertEqual(props['20003']['rotulo'], 'Fulano Exemplo')
        self.assertEqual(set(shares), {'20001', '20005'})
        self.assertEqual(shares['20005'][0][1], 'OS.ACME.20005 (ATUALIZADO)')

    def test_liga_pelo_assunto_com_mesmo_q(self):
        l = self.por_cliente['Ana Paula Ficticia']
        self.assertEqual((l['Ref. proposta'], l['Status'], l['Processo']), ('20001', rs.STATUS_OK, 'EXP 15001'))

    def test_falta_pasta(self):
        l = self.por_cliente['Carlos Silva Imaginario']
        self.assertEqual((l['Ref. proposta'], l['Status']), ('20002', rs.STATUS_FALTA))
        self.assertEqual(l['Pasta compartilhada'], 'OS.ACME.20002 (esperada)')
        self.assertEqual(l['Processo'], 'EXP 15002')

    def test_nome_no_pdf_tem_prioridade_sobre_thread(self):
        self.assertEqual(self.por_cliente['Beltrano Teste']['Ref. proposta'], '20004')

    def test_ligacao_pelo_corpo_marcada(self):
        l = self.por_cliente['Joana Inventada']
        self.assertEqual(l['Ref. proposta'], '20005')
        self.assertIn('citam a ref', l['Observação'])

    def test_nome_parcial_nao_liga(self):
        # "Maria ... Souza" não pode casar com outro cliente só por nome e sobrenome comuns
        self.assertEqual(self.por_cliente['Maria Dina Souza']['Status'], rs.STATUS_SEM)

    def test_pastas_especiais_ignoradas_e_finalizados(self):
        self.assertNotIn('#FINALIZADOS', self.por_cliente)
        self.assertEqual(self.por_cliente['Velho Cliente']['Situação'], 'Finalizado')
        self.assertEqual(self.por_cliente['Sem Numero Ainda']['Processo'], '')

    def test_compartilhamentos_ligados(self):
        procs = {c['Ref. proposta']: c['Processo'] for c in self.tab['compartilhamentos']}
        self.assertEqual(procs['20001'], 'EXP 15001 — Ana Paula Ficticia')

    def test_outro_remetente_ignorado(self):
        props, shares = rs.extrair_remetente([share('OS.ACME.20009')], {**CFG, 'remetente_nome': 'Outra Pessoa'})
        self.assertEqual(shares, {})

    def test_config_ausente_ou_incompleta(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(SystemExit):
                rs.carregar_config(Path(d) / 'config.json')
            (Path(d) / 'c.json').write_text('{"remetente_nome": "A B"}')
            with self.assertRaises(SystemExit):
                rs.carregar_config(Path(d) / 'c.json')

    def test_exemplo_de_config_valido(self):
        cfg = rs.carregar_config(Path(rs.__file__).with_name('config.example.json'))
        self.assertEqual(cfg['apelido'], 'Fulano')
        self.assertEqual(rs.nome_planilha(cfg), 'Referencias x Fulano.xlsx')

    def test_prefixo_de_pasta_alternativo(self):
        _, shares = rs.extrair_remetente([share('DS.ACME.20010')], CFG)
        self.assertEqual(shares['20010'][0][1], 'DS.ACME.20010')

    def test_nome_da_empresa_cliente_nao_conta_como_nome(self):
        # "(ACME)" no nome da pasta não pode ser exigido como sobrenome do cliente
        self.assertEqual(self.por_cliente['Pedro Ficticio (ACME)']['Ref. proposta'], '20006')

    def test_planilha(self):
        with tempfile.TemporaryDirectory() as d:
            dest = Path(d) / 'x.xlsx'
            cont = rs.gerar_xlsx(self.tab, DADOS, CFG, dest)
            self.assertTrue(dest.stat().st_size > 0)
            self.assertEqual(sum(cont.values()), len(self.tab['processos']))


if __name__ == '__main__':
    unittest.main()

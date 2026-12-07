# extrator-referencias

Extração de dados não estruturados da caixa de e-mail. Os números que ligam um processo ao trabalho de um colega não ficam em nenhum campo estruturado: aparecem soltos em nomes de anexos, assuntos e corpos de e-mail. O comando extrai esses números com expressões regulares e cruza tudo pelo nome do cliente com as pastas de processos. O resultado é uma planilha (`nome_planilha`, padrão `Referencias x <apelido>.xlsx`), copiada para a pasta configurada (OneDrive do PC Windows).

Liga cada pasta de processo (`Cliente - EXP 15xxx`) à proposta do colega comercial e à pasta que ele compartilha pelo OneDrive. Exemplo fictício, com a empresa cliente "ACME":

```
Q011026-001 (cotação) → "ACME EMBALAGEM - Ref. 20001_26 - Q011026-001.pdf" → "OS.ACME.20001" → EXP 15001
```

## Configuração

Copie `config.example.json` para `config.json` (fora do git, `chmod 600`) e preencha:

| Chave | O que é |
|---|---|
| `remetente_nome`, `remetente_email`, `apelido` | colega que envia as propostas e compartilha as pastas |
| `empresa_cliente` | nome da empresa cliente; também é ignorado ao comparar nomes de pastas |
| `prefixo_proposta` | início do nome do PDF da proposta, antes da ref. de 5 dígitos |
| `prefixos_pasta` | prefixos das pastas compartilhadas, antes da ref.; o primeiro é o usado como "pasta esperada" |
| `nome_planilha` | nome do arquivo gerado (`{apelido}` é substituído) |
| `ssh_host`, `nas_ip`, `smb_compartilhamento`, `pasta_processos` | acesso ao PC Windows e às pastas de processos no NAS |
| `destino_scp` | para onde copiar a planilha |

## Uso

```
extrator-referencias              # coleta, gera e copia para o destino (~20 s)
extrator-referencias --sem-enviar # só gera em extrator_referencias/saida/
extrator-referencias --reusar     # refaz a planilha com a última coleta (saida/dados.json), sem consultar nada
extrator-referencias --desde 2024-01-01
```

Precisa do `ssh` para o PC Windows (Tailscale) e da VPN ativa nele. Se o túnel SMB (porta local 4445) não estiver aberto, abre um temporário e fecha no fim.

## Como funciona

- Caixa do Outlook: consulta somente leitura ao índice do Windows Search do PC Windows (`indice_outlook.ps1`, via `powershell -EncodedCommand`). Lê nomes de anexos e assuntos dos e-mails do colega, assuntos com número Q e, para cada ref./Q, assuntos de e-mails que os citam no corpo.
- Extração: número Q da cotação (`Qddmmaa-nnn`, com zeros faltando ou sobrando), ref. e rótulo do PDF de proposta, ref. da pasta nos e-mails "<colega> compartilhou a pasta ...".
- Pastas de processos: `smbclient ls` na pasta configurada e em `#FINALIZADOS`.
- Processo ↔ proposta pelo nome do cliente (primeiro e último nome e ≥ 60% dos nomes, sem acentos e com letras dobradas reduzidas), nesta ordem de prioridade: nome no PDF da proposta, assuntos com o mesmo Q, e-mails que citam a ref./Q (marcado na coluna Observação).
- `config.json` e `saida/` têm dados pessoais e de clientes e ficam fora do git.

Testes (dados fictícios): `venv/bin/python -m unittest extrator_referencias/test_extrator_referencias.py`

# Consulta somente leitura ao índice do Windows Search (Outlook clássico do pc do trabalho).
# Entrada (stdin): JSON {"modo": "base", "desde": "2025-01-01", "remetente": "colega@empresa.com.br"}
#               ou {"modo": "termos", "termos": ["20001", "Q011026-001", ...]}
# Saída (stdout): JSON em UTF-8.
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
$pedido = [Console]::In.ReadToEnd() | ConvertFrom-Json

$con = New-Object -ComObject ADODB.Connection
$con.Open("Provider=Search.CollatorDSO;Extended Properties='Application=Windows';")

function Consultar($sql) {
    $linhas = New-Object System.Collections.ArrayList
    $rs = New-Object -ComObject ADODB.Recordset
    $rs.Open($sql, $con)
    while (-not $rs.EOF) {
        $h = [ordered]@{}
        for ($i = 0; $i -lt $rs.Fields.Count; $i++) {
            $f = $rs.Fields.Item($i); $v = $f.Value
            if ($v -is [array]) { $v = $v -join ',' }
            if ($v -is [datetime]) { $v = $v.ToString('yyyy-MM-dd HH:mm') }
            $nome = $f.Name.Split('.')[-1].ToLower()
            $h[$nome] = "$v"
        }
        [void]$linhas.Add([pscustomobject]$h)
        $rs.MoveNext()
    }
    $rs.Close()
    return ,$linhas
}

if ($pedido.modo -eq 'base') {
    $desde = $pedido.desde -replace "[^0-9-]", ''
    $remetente = $pedido.remetente -replace "[^0-9A-Za-z@._+-]", ''
    if (-not $remetente) { throw 'remetente vazio' }
    $rem = Consultar ("SELECT System.ItemName, System.Subject, System.Message.DateReceived, System.Kind FROM SYSTEMINDEX " +
        "WHERE System.Message.FromAddress = '$remetente' AND System.Message.DateReceived > '$desde'")
    $q = Consultar ("SELECT System.Subject, System.Message.DateReceived FROM SYSTEMINDEX " +
        "WHERE CONTAINS(System.Subject,'""Q*""') AND System.Kind = 'email' AND System.Message.DateReceived > '$desde'")
    [pscustomobject]@{ remetente = $rem; assuntos_q = $q } | ConvertTo-Json -Compress -Depth 4
}
elseif ($pedido.modo -eq 'termos') {
    $saida = [ordered]@{}
    foreach ($t in $pedido.termos) {
        $termo = $t -replace "[^0-9A-Za-z-]", ''
        if (-not $termo -or $saida.Contains($termo)) { continue }
        $r = Consultar "SELECT TOP 25 System.Subject FROM SYSTEMINDEX WHERE CONTAINS(*,'""$termo""') AND System.Kind = 'email'"
        $saida[$termo] = @($r | ForEach-Object { $_.subject } | Where-Object { $_ } | Sort-Object -Unique)
    }
    [pscustomobject]$saida | ConvertTo-Json -Compress -Depth 4
}
else { throw "modo desconhecido: $($pedido.modo)" }

# Taiwan-host capture of one relayed source (Windows PowerShell 5.1, ASCII only).
# Run by an SSH forced command on the Taiwan host: it prints one relay JSON
# object and nothing else. It holds no credential and writes only a temp file.
# It began with S-001; the name stays because the forced command points at it.
# The S-001 URLs, headers and fallback rule mirror online_collect.get_news_listing.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# The caller only picks a source from this list; nothing it sends reaches a command.
$Source = [string]$env:SSH_ORIGINAL_COMMAND
if (@('S-001', 'S-028', 'CTX-POP') -cnotcontains $Source) {
    [Console]::Error.WriteLine('unknown source')
    exit 2
}
# Dataset id and the period in a file's label; the newest period is captured, as
# schema_drift.py does.
$Datasets = @{
    'S-028'   = @('88147', '\b(20\d\d)-(\d\d)_')
    'CTX-POP' = @('103703', '\b(20\d\d)_')
}
$DownloadPrefix = 'https://newdatacenter.taichung.gov.tw/api/v1/no-auth/resource.download?rid='
$Urls = @(
    'https://www.police.taichung.gov.tw/ch/home.jsp?id=1&parentpath=0&mcustomize=news_list.jsp',
    'https://www.police.taichung.gov.tw/ch/home.jsp?id=1'
)
# Only a transient failure may fall back to the alternate list; anything else fails closed.
$Transient = @('429', '500', '502', '503', '504')
# curl exit codes of a transient transport failure: resolve, connect, timeout,
# empty reply, send, receive. A TLS or certificate failure is not among them.
$TransientExit = @(6, 7, 28, 52, 55, 56)
$Agent = 'TaichungPoliceIntelSchemaDrift/1.0 (+public-source-monitor)'
# The relay refuses a body over 5 MiB; a larger download is cut off, not kept.
$MaxBytes = 5242880
$Tmp = [System.IO.Path]::GetTempFileName()
try {
    if ($Datasets.ContainsKey($Source)) {
        $Dataset, $Pattern = $Datasets[$Source]
        & curl.exe -s -f --max-time 45 --max-filesize $MaxBytes --proto '=https' --max-redirs 0 -A $Agent `
            -o $Tmp ('https://data.gov.tw/api/v2/rest/dataset/' + $Dataset)
        if ($LASTEXITCODE -ne 0) {
            [Console]::Error.WriteLine("$Source listing failed: curl $LASTEXITCODE")
            exit 3
        }
        $Listing = [System.IO.File]::ReadAllText($Tmp, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
        $Newest = ''
        $Urls = @()
        foreach ($File in $Listing.result.distribution) {
            $Match = [regex]::Match([string]$File.resourceDescription, $Pattern)
            $Url = [string]$File.resourceDownloadUrl
            if (-not $Match.Success) { continue }
            $Period = $Match.Groups[1].Value + $Match.Groups[2].Value
            if ([string]::CompareOrdinal($Period, $Newest) -gt 0) { $Newest = $Period; $Urls = @($Url) }
        }
        # Never fall back to an older period: that would hide a moved newest file.
        if ($Urls.Count -eq 0 -or -not $Urls[0].StartsWith($DownloadPrefix)) {
            [Console]::Error.WriteLine("$Source newest file has no usable URL")
            exit 3
        }
    }
    foreach ($Url in $Urls) {
        $Observed = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ss') + '+00:00'
        # A native command's stderr must not become a terminating error here.
        $ErrorActionPreference = 'Continue'
        $Meta = & curl.exe -s --max-time 45 --max-filesize $MaxBytes --proto '=https' --max-redirs 0 -A $Agent `
            -H 'Accept-Language: zh-TW,zh;q=0.9' -o $Tmp -w '%{http_code}|%{content_type}' $Url
        $Exit = $LASTEXITCODE
        $ErrorActionPreference = 'Stop'
        if ($Exit -ne 0) {
            if ($TransientExit -contains $Exit) { continue }
            break
        }
        $Status, $ContentType = ([string]$Meta) -split '\|', 2
        if ($Status -ne '200') {
            if ($Transient -contains $Status) { continue }
            break
        }
        $Length = (Get-Item -LiteralPath $Tmp).Length
        if ($Length -eq 0 -or $Length -gt $MaxBytes) { break }
        $Bytes = [System.IO.File]::ReadAllBytes($Tmp)
        $Hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $Tmp).Hash.ToLowerInvariant()
        $Relay = [ordered]@{
            schema        = 'govintel-source-relay/v1'
            source_id     = $Source
            requested_url = $Url
            final_url     = $Url
            http_status   = 200
            content_type  = [string]$ContentType
            observed_at   = $Observed
            body_base64   = [System.Convert]::ToBase64String($Bytes)
            body_sha256   = $Hash
            captured_by   = 'taiwan-relay'
        }
        [Console]::Out.Write(($Relay | ConvertTo-Json -Compress))
        exit 0
    }
    [Console]::Error.WriteLine("$Source capture failed on every URL")
    exit 3
}
finally {
    Remove-Item -LiteralPath $Tmp -Force -ErrorAction SilentlyContinue
}

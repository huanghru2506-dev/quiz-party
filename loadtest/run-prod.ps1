# 正式網站壓力測試：50 → 200 → 400 人
# 會在這個視窗請你輸入主持人密碼（輸入時不會顯示，也不會存檔）
$ErrorActionPreference = "Stop"
# Node 輸出 UTF-8；不設定的話繁體中文 Windows 的主控台會顯示亂碼
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$root = Split-Path -Parent $PSScriptRoot
$url = "https://quiz-party.quiz-party-worker.workers.dev"
$outDir = Join-Path $PSScriptRoot "results"
New-Item -ItemType Directory -Force $outDir | Out-Null

$sec = Read-Host "請輸入正式主持人密碼" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
$env:HOST_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)

$rounds = @(
  @{ n = 50;  q = 5;  s = 8 },
  @{ n = 200; q = 10; s = 8 },
  @{ n = 400; q = 15; s = 8 }
)
try {
  foreach ($r in $rounds) {
    $file = Join-Path $outDir ("prod_{0}players.txt" -f $r.n)
    Write-Host ""
    Write-Host ("===== {0} 人、{1} 題 =====" -f $r.n, $r.q) -ForegroundColor Yellow
    node (Join-Path $PSScriptRoot "loadtest.mjs") --url $url --players $r.n --questions $r.q --seconds $r.s --ramp 50 --churn 0.1 | Tee-Object -FilePath $file
    if ($LASTEXITCODE -ne 0) { Write-Host "這一輪失敗，停止後續測試" -ForegroundColor Red; break }
    Start-Sleep -Seconds 5
  }
} finally {
  Remove-Item Env:HOST_PASSWORD -ErrorAction SilentlyContinue
  Write-Host ""
  Write-Host "壓力測試結束（密碼已從這個視窗清除）。結果存在 loadtest\results\" -ForegroundColor Green
}

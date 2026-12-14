# Karaoke Lesson Builder - setup and start (Windows 10/11, 64-bit)
# First run: downloads uv (a small Python installer), Python 3.11 and the timing engine (faster-whisper).
# Everything goes into the "runtime" folder next to this file. Delete that folder to uninstall.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $here
$rt = Join-Path $here 'runtime'
New-Item -ItemType Directory -Force -Path $rt | Out-Null
$env:UV_CACHE_DIR = Join-Path $rt 'cache'
$env:UV_PYTHON_INSTALL_DIR = Join-Path $rt 'python'
$env:UV_LINK_MODE = 'copy'
$env:HF_HOME = Join-Path $rt 'models'

$ready = Join-Path $rt 'ready-v2.txt'
$venv = Join-Path $rt 'venv'
$py = Join-Path $venv 'Scripts\python.exe'

function Say($t, $c = 'Cyan') { Write-Host $t -ForegroundColor $c }

try {
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'This app needs 64-bit Windows 10 or 11.' }
  Get-ChildItem -Path $here -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue

  if (-not (Test-Path $ready)) {
    Say "`n=== First-time setup (only once, about 5-10 minutes, needs internet) ===`n" 'Yellow'
    Start-Transcript -Path (Join-Path $rt 'setup-log.txt') -Append | Out-Null
    $uv = Get-ChildItem -Path $rt -Recurse -Filter 'uv.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $uv) {
      Say '[1/3] Downloading uv (Python installer)...'
      [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
      $zip = Join-Path $rt 'uv.zip'
      Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-pc-windows-msvc.zip' -OutFile $zip
      Expand-Archive -Force -Path $zip -DestinationPath (Join-Path $rt 'uv')
      Remove-Item $zip
      $uv = Get-ChildItem -Path $rt -Recurse -Filter 'uv.exe' | Select-Object -First 1
    }
    $uvexe = $uv.FullName
    Say '[2/3] Installing Python 3.11...'
    & $uvexe venv --python 3.11 $venv
    if ($LASTEXITCODE -ne 0) { throw 'Could not create the Python environment.' }
    Say '[3/3] Installing the timing engine (faster-whisper, about 200 MB)... please wait'
    & $uvexe pip install --python $py faster-whisper
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the timing engine. Check the internet connection and run Start.bat again.' }
    'ok' | Out-File -FilePath $ready -Encoding ascii
    Stop-Transcript | Out-Null
    Say "`nSetup finished!`n" 'Green'
  }

  $readyR = Join-Path $rt 'ready-reading.txt'
  if (-not (Test-Path $readyR)) {
    Say 'Installing the text engine for reading lessons (spaCy, about 60 MB)... please wait' 'Yellow'
    $uv = Get-ChildItem -Path $rt -Recurse -Filter 'uv.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
    & $uv.FullName pip install --python $py 'spacy>=3.8,<3.9' 'en_core_web_sm @ https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl'
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the text engine. Check the internet connection and run Start.bat again.' }
    'ok' | Out-File -FilePath $readyR -Encoding ascii
  }
  $lnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Teacher Lesson Studio.lnk'
  if (-not (Test-Path $lnk)) {
    try {
      $ws = New-Object -ComObject WScript.Shell
      $sc = $ws.CreateShortcut($lnk)
      $sc.TargetPath = Join-Path $here 'Start.bat'
      $sc.WorkingDirectory = $here
      $sc.Description = 'Make listening lessons with karaoke timing'
      $sc.Save()
      Say 'A shortcut "Teacher Lesson Studio" was put on your Desktop.' 'Green'
    } catch {}
  }
  Say 'Starting the Teacher Lesson Studio...' 'Green'
  & $py (Join-Path $here 'app.py') @args
  if ($LASTEXITCODE -ne 0) {
    Write-Host "`nThe app stopped unexpectedly (code $LASTEXITCODE)." -ForegroundColor Red
    Write-Host "Please send a photo of this window and the files runtime\app-log.txt and runtime\engine-log.txt" -ForegroundColor Yellow
    Read-Host 'Press Enter to close'
  }
}
catch {
  Write-Host "`nSOMETHING WENT WRONG:" -ForegroundColor Red
  Write-Host $_ -ForegroundColor Red
  Write-Host "`nFix the problem and double-click Start.bat again." -ForegroundColor Yellow
  Write-Host "If it still fails, delete the 'runtime' folder and try again. Log: runtime\setup-log.txt" -ForegroundColor Yellow
  try { Stop-Transcript | Out-Null } catch {}
  exit 1
}

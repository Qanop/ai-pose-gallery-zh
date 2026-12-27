# Downloads a LoRA from Hugging Face into ComfyUI Desktop and checks it. Safe to run again: it resumes.
#   powershell -ExecutionPolicy Bypass -File .\download-lora.ps1 https://huggingface.co/owner/name
# The link can be the page of a model or of one .safetensors file. Without a link, it asks for one.
# You can also paste the whole script into PowerShell.
& {
  param([string]$link)
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  function Stop-With($text) { Write-Host "STOP: $text" -ForegroundColor Red }

  $dir = Join-Path $env:LOCALAPPDATA 'Comfy-Desktop\ComfyUI-Shared\models\loras'
  if (-not (Test-Path (Split-Path $dir))) { Stop-With "ComfyUI model folder not found: $(Split-Path $dir)"; return }
  New-Item -ItemType Directory -Force -Path $dir | Out-Null

  # 1. What to download
  if (-not $link) { $link = Read-Host 'Paste the Hugging Face link of the LoRA' }
  $pattern = '^(?:https?://)?(?:(?:www\.)?huggingface\.co/|hf\.co/)?([\w.-]+/[\w.-]+?)(?:/(?:blob|resolve|tree)/([^/?#]+)(?:/([^?#]+?))?)?/?(?:[?#].*)?$'
  if ($link.Trim() -notmatch $pattern) { Stop-With 'this is not a Hugging Face model link, for example https://huggingface.co/owner/name'; return }
  $repo   = $Matches[1]
  $branch = if ($Matches[2]) { $Matches[2] } else { 'main' }
  $wanted = if ($Matches[3]) { [uri]::UnescapeDataString($Matches[3]) } else { '' }
  try {
    $info = Invoke-RestMethod "https://huggingface.co/api/models/$repo"
    $list = Invoke-RestMethod "https://huggingface.co/api/models/$repo/tree/${branch}?recursive=true"
  } catch { Stop-With "cannot read $repo on Hugging Face: $($_.Exception.Message)"; return }
  if ($info.gated) { Stop-With "$repo needs a Hugging Face account and accepted terms. Download it in the browser and put the file into $dir"; return }

  # .safetensors only: other formats can run code when they are opened.
  $files = @($list | Where-Object { $_.type -eq 'file' -and $_.path -like '*.safetensors' })
  if ($wanted) { $files = @($files | Where-Object { $_.path -eq $wanted -or $_.path.StartsWith("$wanted/") }) }
  if ($files.Count -eq 0) { Stop-With "no .safetensors file found in $repo"; return }
  $pick = $files[0]
  if ($files.Count -gt 1) {
    for ($i = 0; $i -lt $files.Count; $i++) { Write-Host ("  {0}. {1}  ({2} MB)" -f ($i + 1), $files[$i].path, [math]::Round($files[$i].size / 1MB)) }
    $answer = Read-Host "Which file? 1-$($files.Count)"
    if ($answer -notmatch '^\d{1,4}$' -or [int]$answer -lt 1 -or [int]$answer -gt $files.Count) { Stop-With 'nothing chosen'; return }
    $pick = $files[[int]$answer - 1]
  }
  $size   = [long]$pick.size
  $sha256 = $pick.lfs.oid
  if (-not $sha256) { Stop-With "Hugging Face has no checksum for $($pick.path), so it cannot be checked"; return }

  # 2. Does it fit the model? The start of the file lists its layers: FLUX.2 klein 4B has 5 double and 20 single blocks, 3072 wide.
  $path = ($pick.path -split '/' | ForEach-Object { [uri]::EscapeDataString($_) }) -join '/'
  $url  = "https://huggingface.co/$repo/resolve/$branch/$path"
  $head = Join-Path $env:TEMP "lora-$($sha256.Substring(0, 12)).head"
  curl.exe -s -L --fail --retry 3 -r 0-2000000 -o $head $url
  if ($LASTEXITCODE -ne 0) { Stop-With "cannot read the file (curl code $LASTEXITCODE)"; return }
  $bytes = [IO.File]::ReadAllBytes($head)
  Remove-Item $head
  $text = [Text.Encoding]::ASCII.GetString($bytes, 8, [math]::Min([BitConverter]::ToInt64($bytes, 0), $bytes.Length - 8))
  $double = @([regex]::Matches($text, '(?:double_blocks|(?<!single_)transformer_blocks)[._](\d+)') | ForEach-Object { [int]$_.Groups[1].Value })
  $single = @([regex]::Matches($text, '(?:single_blocks|single_transformer_blocks)[._](\d+)') | ForEach-Object { [int]$_.Groups[1].Value })
  $fits = ($double.Count + $single.Count) -gt 0 -and -not ($double -gt 4) -and -not ($single -gt 19) -and $text -match '\b3072\b'
  if (-not $fits) {
    $made = @($info.cardData.base_model | Where-Object { $_ }) -join ', '
    Write-Host "This file does not look like a LoRA for FLUX.2 klein 4B. The page says it is for: $(if ($made) { $made } else { 'not stated' })" -ForegroundColor Yellow
    Write-Host 'A LoRA for another model has no effect or spoils the picture.' -ForegroundColor Yellow
    if ((Read-Host 'Download anyway? y/n') -notmatch '^y') { Stop-With 'not downloaded'; return }
  }

  # 3. Name: many LoRAs have the same generic file name, those get the name of the model page.
  $name = ($pick.path -split '/')[-1] -replace '[^\w.\- ]', '_'
  $page = ($repo -split '/')[1]
  if ($name -match '^(pytorch_lora_weights|adapter_model|diffusion_pytorch_model|model|lora)\b') { $name = "$page.safetensors" }
  $file = Join-Path $dir $name
  if (Test-Path -LiteralPath $file) {
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -eq $sha256) { Write-Host "OK: already installed: $file" -ForegroundColor Green; return }
    # Another LoRA has this name: keep both.
    $name = "$($sha256.Substring(0, 6))-$name"
    $file = Join-Path $dir $name
    if (Test-Path -LiteralPath $file) { Write-Host "OK: already installed: $file" -ForegroundColor Green; return }
  }

  # 4. Download and check
  $part = Join-Path $dir "$($sha256.Substring(0, 12)).part"
  $have = 0
  if (Test-Path $part) { $have = (Get-Item $part).Length }
  $free = (Get-PSDrive $dir.Substring(0, 1)).Free
  if ($free -lt ($size - $have + 1GB)) { Stop-With "not enough disk space, free: $([math]::Round($free / 1GB, 1)) GB"; return }
  Write-Host "Downloading $name ($([math]::Round($size / 1MB)) MB)"
  if ($have -lt $size) {
    curl.exe -L --fail --retry 5 -C - -o $part $url
    if ($LASTEXITCODE -ne 0) { Stop-With "download interrupted (curl code $LASTEXITCODE). Run the script again to continue."; return }
  }
  Write-Host 'Checking the file...'
  if ((Get-FileHash $part -Algorithm SHA256).Hash -ne $sha256) {
    Remove-Item $part
    Stop-With 'checksum is wrong, the damaged download was removed. Run the script again.'
    return
  }
  Move-Item $part $file
  Write-Host "OK: installed: $file" -ForegroundColor Green

  $words = $info.cardData.instance_prompt
  if ($words) { Write-Host "Trigger words: $words" }
  Write-Host 'No restart needed. In the app: Photoshoot, Model and parameters, LoRA, press refresh and add it.'
} @args

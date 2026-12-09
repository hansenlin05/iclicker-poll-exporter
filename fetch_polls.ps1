# iClicker poll exporter - stage 1: fetch class history via the student API.
# Reads only what your own logged-in account can see. Token is passed in at
# run time and is never written to disk.
param(
  [string]$Token = $env:ICLICKER_TOKEN,
  [Parameter(Mandatory = $true)][string]$CourseId,
  [string]$OutDir = "./iclicker_export"
)

$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Stop'

if (-not $Token) {
  $sec = Read-Host "Paste your access token (sessionStorage.access_token)"
  $Token = $sec.Trim()
}
if (-not $Token) { Write-Error "No token given."; exit 1 }

$headers = @{
  'Authorization'  = "Bearer $Token"
  'Reef-Auth-Type' = 'oauth'
  'Client-Tag'     = 'ICLICKER/STUDENT-WEB/2.0.0'
}
$base  = 'https://api.iclicker.com/v2'
$utf8  = New-Object System.Text.UTF8Encoding($false)   # no BOM: keeps JSON parsers happy

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$imgDir = Join-Path $OutDir 'images'
New-Item -ItemType Directory -Force -Path $imgDir | Out-Null

Write-Host "[1/3] Fetching class sections for course $CourseId ..."
$uri = "$base/courses/$CourseId/class-sections?recordsPerPage=50&pageNumber=1" +
       "&expandChild=activities&expandChild=userActivities&expandChild=attendances" +
       "&expandChild=questions&expandChild=userQuestions&expandChild=questionGroups"
$resp = Invoke-WebRequest -Uri $uri -Headers $headers -UseBasicParsing
[System.IO.File]::WriteAllText((Join-Path $OutDir 'class_sections_raw.json'), $resp.Content, $utf8)

$sections = $resp.Content | ConvertFrom-Json
$actOk = 0; $actFail = 0

foreach ($cs in $sections) {
  foreach ($act in $cs.activities) {
    if ($act.activityType -ne 'POLL') { continue }
    $cname = ($cs.name -replace '\s+', '')
    Write-Host "[2/3] Fetching questions of $cname ..."
    $qUri = "$base/reporting/courses/$CourseId/activities/$($act._id)/questions/view"
    try {
      $qResp = Invoke-WebRequest -Uri $qUri -Headers $headers -UseBasicParsing
      [System.IO.File]::WriteAllText((Join-Path $OutDir "${cname}_questions.json"), $qResp.Content, $utf8)
      $actOk++
    } catch {
      $actFail++
      Write-Warning "questions/view failed for $cname : $($_.Exception.Message)"
      continue
    }
    Start-Sleep -Milliseconds 400
  }
}

Write-Host "[3/3] Downloading question images ..."
$imgOk = 0; $imgFail = 0; $imgNone = 0

foreach ($qFile in (Get-ChildItem $OutDir -Filter 'Class*_questions.json')) {
  $cname = $qFile.BaseName -replace '_questions', ''
  $raw = [System.IO.File]::ReadAllText($qFile.FullName)
  $data = $raw | ConvertFrom-Json
  $qi = 0
  foreach ($q in $data.questions) {
    $qi++
    $url = $q.imageUrl
    if (-not $url) { $imgNone++; Write-Host "  no image: $cname Q$qi"; continue }
    $out = Join-Path $imgDir "${cname}_Q$qi.jpg"
    try {
      Invoke-WebRequest -Uri $url -OutFile $out -UseBasicParsing
      $head = [System.IO.File]::ReadAllBytes($out)[0..1]
      $isImg = ($head[0] -eq 0xFF -and $head[1] -eq 0xD8) -or ($head[0] -eq 0x89 -and $head[1] -eq 0x50)
      if ($isImg) { $imgOk++ }
      else { $imgFail++; Write-Warning "not a valid image, removed: $out"; Remove-Item $out -Force }
    } catch {
      $imgFail++
      Write-Warning "download failed: $cname Q$qi : $($_.Exception.Message)"
    }
    Start-Sleep -Milliseconds 300
  }
}

Write-Host ""
Write-Host "Done. activities ok=$actOk fail=$actFail | images ok=$imgOk fail=$imgFail none=$imgNone"
Write-Host "Output directory: $OutDir"
Write-Host "Next: (optional) OCR stage - see README."

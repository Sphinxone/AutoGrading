param([string]$book,[string]$answers,[string]$outDir)
$ErrorActionPreference='Stop'
$word=New-Object -ComObject Word.Application
try {
 $word.Visible=$false
 $word.DisplayAlerts=0
 $word.AutomationSecurity=3
 $src=@($book,$answers)
 foreach($i in 0,1){
  $path=Join-Path $outDir "$i.docx"
  Copy-Item -LiteralPath $src[$i] -Destination $path
  (Get-Item $path).IsReadOnly=$false
  $doc=$word.Documents.Open($path,$false,$true,$false)
  try { $doc.ExportAsFixedFormat((Join-Path $outDir "$i.pdf"),17) }
  finally {$doc.Close(0)}
 }
} finally {$word.Quit(0)}
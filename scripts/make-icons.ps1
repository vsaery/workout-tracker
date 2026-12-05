# Generates the PNG app icons in public/ (same design as public/icon.svg).
# Run from the project root:  powershell -File scripts/make-icons.ps1
Add-Type -AssemblyName System.Drawing

function New-RoundedRect([System.Drawing.Drawing2D.GraphicsPath]$p, [float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
}

function Save-Icon([int]$size, [string]$file, [bool]$maskable, [bool]$rounded) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::Transparent)
  $s = $size / 512.0
  $blue = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 47, 111, 237))
  $white = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)

  $bg = New-Object System.Drawing.Drawing2D.GraphicsPath
  if ($rounded) { New-RoundedRect $bg 0 0 $size $size (112 * $s) } else { $bg.AddRectangle((New-Object System.Drawing.RectangleF 0, 0, $size, $size)) }
  $g.FillPath($blue, $bg)

  # Maskable icons keep the artwork inside the central 80% safe zone.
  $k = if ($maskable) { 0.72 } else { 1.0 }
  $off = (512 - 512 * $k) / 2
  $rects = @(
    @(112, 176, 44, 160, 14), @(356, 176, 44, 160, 14),
    @(72, 212, 36, 88, 12), @(404, 212, 36, 88, 12),
    @(156, 238, 200, 36, 10)
  )
  foreach ($r in $rects) {
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    New-RoundedRect $p (($off + $r[0] * $k) * $s) (($off + $r[1] * $k) * $s) ($r[2] * $k * $s) ($r[3] * $k * $s) ($r[4] * $k * $s)
    $g.FillPath($white, $p)
  }
  $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

$out = Join-Path $PSScriptRoot '..\public'
Save-Icon 192 (Join-Path $out 'icon-192.png') $false $true
Save-Icon 512 (Join-Path $out 'icon-512.png') $false $true
Save-Icon 512 (Join-Path $out 'icon-512-maskable.png') $true $false
Save-Icon 180 (Join-Path $out 'apple-touch-icon.png') $false $false
Write-Output 'Icons written.'

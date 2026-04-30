$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$dir = 'c:\projeler\webnote\icons'
New-Item -ItemType Directory -Force -Path $dir | Out-Null

function New-RoundedRectPath {
  param([float]$x,[float]$y,[float]$w,[float]$h,[float]$radius)
  if ($radius -le 0) {
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $p.AddRectangle((New-Object System.Drawing.RectangleF($x,$y,$w,$h)))
    return $p
  }
  $d = $radius*2
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $p.AddArc($x,         $y,         $d, $d, 180, 90)
  $p.AddArc(($x+$w-$d), $y,         $d, $d, 270, 90)
  $p.AddArc(($x+$w-$d), ($y+$h-$d), $d, $d,   0, 90)
  $p.AddArc($x,         ($y+$h-$d), $d, $d,  90, 90)
  $p.CloseFigure()
  return $p
}

function New-Icon {
  param([int]$s, [string]$path)

  $bmp = New-Object System.Drawing.Bitmap($s,$s)
  $g   = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode     = 'AntiAlias'
  $g.InterpolationMode = 'HighQualityBicubic'
  $g.PixelOffsetMode   = 'HighQuality'

  # ── Solid slate background ───────────────────────────────────────
  $bgR    = [float]($s * 0.22)
  $bgPath = New-RoundedRectPath 0 0 ([float]$s) ([float]$s) $bgR
  $bgBrush = New-Object System.Drawing.SolidBrush(
               [System.Drawing.Color]::FromArgb(255,30,41,59))
  $g.FillPath($bgBrush, $bgPath)

  # ── Layout constants (all proportional) ─────────────────────────
  # Spine strip: left side, narrow
  $spX = [float]($s * 0.14)
  $spY = [float]($s * 0.18)
  $spW = [float]($s * 0.13)
  $spH = [float]($s * 0.64)
  $spR = [float]($spW / 2)

  # Lines area: right of spine
  $lx1 = $spX + $spW + [float]($s * 0.08)   # line left edge
  $lx2 = [float]($s * 0.86)                  # line right edge
  $lW  = $lx2 - $lx1

  # Row centres (3 rows inside the spine height)
  $row1 = $spY + $spH * 0.20
  $row2 = $spY + $spH * 0.52   # middle = highlight
  $row3 = $spY + $spH * 0.82

  # Line heights
  $thinH = [float]([math]::Max(1.5, $s * 0.075))   # top / bottom lines
  $fatH  = [float]([math]::Max(3,   $s * 0.175))   # highlight band

  # ── Spine ────────────────────────────────────────────────────────
  $spPath = New-RoundedRectPath $spX $spY $spW $spH $spR
  $spBrush = New-Object System.Drawing.SolidBrush(
               [System.Drawing.Color]::FromArgb(160,255,255,255))
  $g.FillPath($spBrush, $spPath)

  # ── Top line (white, shorter) ────────────────────────────────────
  $t1Path = New-RoundedRectPath $lx1 ($row1 - $thinH/2) $lW $thinH ([float]($thinH/2))
  $g.FillPath(
    (New-Object System.Drawing.SolidBrush(
       [System.Drawing.Color]::FromArgb(170,255,255,255))),
    $t1Path)

  # ── Highlight band (yellow, fat) ─────────────────────────────────
  $hlPath = New-RoundedRectPath $lx1 ($row2 - $fatH/2) $lW $fatH ([float]($fatH/2))
  $g.FillPath(
    (New-Object System.Drawing.SolidBrush(
       [System.Drawing.Color]::FromArgb(255,250,204,21))),
    $hlPath)

  # ── Bottom line (white, shorter) ─────────────────────────────────
  $shortW = $lW * 0.72
  $t3Path = New-RoundedRectPath $lx1 ($row3 - $thinH/2) $shortW $thinH ([float]($thinH/2))
  $g.FillPath(
    (New-Object System.Drawing.SolidBrush(
       [System.Drawing.Color]::FromArgb(120,255,255,255))),
    $t3Path)

  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

foreach ($size in 16,32,48,128) {
  New-Icon -s $size -path "$dir\icon$size.png"
}
Get-ChildItem $dir | Select-Object Name, Length

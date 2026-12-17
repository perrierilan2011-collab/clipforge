Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

# --- Brand fonts -------------------------------------------------------------
$pfc = New-Object System.Drawing.Text.PrivateFontCollection
foreach ($file in @('Montserrat-Regular.ttf', 'Montserrat-SemiBold.ttf', 'Montserrat-ExtraBold.ttf')) {
  $path = Join-Path $root "site\assets\fonts\$file"
  if (Test-Path $path) { $pfc.AddFontFile($path) }
}
$families = @{}
foreach ($family in $pfc.Families) { $families[$family.Name] = $family }

function New-Font([string]$name, [single]$size, [System.Drawing.FontStyle]$style) {
  if ($families.ContainsKey($name)) {
    return New-Object System.Drawing.Font($families[$name], $size, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  }
  return New-Object System.Drawing.Font('Segoe UI', $size, $style, [System.Drawing.GraphicsUnit]::Pixel)
}

$fontExtra = { param([single]$s) New-Font 'Montserrat ExtraBold' $s ([System.Drawing.FontStyle]::Bold) }
$fontSemi = { param([single]$s) New-Font 'Montserrat SemiBold' $s ([System.Drawing.FontStyle]::Bold) }
$fontRegular = { param([single]$s) New-Font 'Montserrat' $s ([System.Drawing.FontStyle]::Regular) }

$logoPath = Join-Path $PSScriptRoot 'brand-icon-transparent.png'
$logo = [System.Drawing.Image]::FromFile($logoPath)

# --- Palette -----------------------------------------------------------------
$bg = [System.Drawing.Color]::FromArgb(18, 14, 15)
$bgDeep = [System.Drawing.Color]::FromArgb(9, 8, 11)
$panel = [System.Drawing.Color]::FromArgb(23, 19, 28)
$panelHi = [System.Drawing.Color]::FromArgb(32, 25, 35)
$cream = [System.Drawing.Color]::FromArgb(247, 243, 238)
$dim = [System.Drawing.Color]::FromArgb(181, 172, 161)
$faint = [System.Drawing.Color]::FromArgb(132, 122, 112)
$ember = [System.Drawing.Color]::FromArgb(255, 122, 69)
$emberStrong = [System.Drawing.Color]::FromArgb(236, 92, 37)
$emberPale = [System.Drawing.Color]::FromArgb(255, 217, 196)
$emberSoft = [System.Drawing.Color]::FromArgb(255, 176, 138)
$green = [System.Drawing.Color]::FromArgb(52, 211, 153)

function New-Canvas([int]$width, [int]$height, [System.Drawing.Color]$top, [System.Drawing.Color]$bottom, [int]$angle = 90) {
  $bmp = New-Object System.Drawing.Bitmap($width, $height, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $rect = New-Object System.Drawing.Rectangle(0, 0, $width, $height)
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, $top, $bottom, $angle)
  $g.FillRectangle($brush, $rect)
  $brush.Dispose()
  return @{ Bitmap = $bmp; Graphics = $g }
}

function Add-Glow($g, [single]$cx, [single]$cy, [single]$rx, [single]$ry, [System.Drawing.Color]$color, [int]$alpha) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddEllipse($cx - $rx, $cy - $ry, $rx * 2, $ry * 2)
  $brush = New-Object System.Drawing.Drawing2D.PathGradientBrush($path)
  $brush.CenterColor = [System.Drawing.Color]::FromArgb($alpha, $color.R, $color.G, $color.B)
  $brush.SurroundColors = @([System.Drawing.Color]::FromArgb(0, $color.R, $color.G, $color.B))
  $g.FillPath($brush, $path)
  $brush.Dispose()
  $path.Dispose()
}

function New-RoundRect([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = [Math]::Min($r * 2, [Math]::Min($w, $h))
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function Add-RoundBox($g, [single]$x, [single]$y, [single]$w, [single]$h, [single]$r, [System.Drawing.Color]$fill, [System.Drawing.Color]$border, [single]$borderWidth = 1) {
  $path = New-RoundRect $x $y $w $h $r
  $brush = New-Object System.Drawing.SolidBrush($fill)
  $g.FillPath($brush, $path)
  $brush.Dispose()
  if ($border.A -gt 0) {
    $pen = New-Object System.Drawing.Pen($border, $borderWidth)
    $g.DrawPath($pen, $path)
    $pen.Dispose()
  }
  $path.Dispose()
}

function Draw-Text($g, [string]$text, $font, [System.Drawing.Color]$color, [single]$x, [single]$y) {
  $brush = New-Object System.Drawing.SolidBrush($color)
  $g.DrawString($text, $font, $brush, $x, $y)
  $brush.Dispose()
}

function Draw-TextCentered($g, [string]$text, $font, [System.Drawing.Color]$color, [single]$cx, [single]$y) {
  $brush = New-Object System.Drawing.SolidBrush($color)
  $size = $g.MeasureString($text, $font)
  $g.DrawString($text, $font, $brush, $cx - $size.Width / 2, $y)
  $brush.Dispose()
}

function Save-Canvas($canvas, [string]$name) {
  $canvas.Graphics.Dispose()
  $canvas.Bitmap.Save((Join-Path $PSScriptRoot $name), [System.Drawing.Imaging.ImageFormat]::Bmp)
  $canvas.Bitmap.Dispose()
}

# --- Welcome hero artwork (282 x 346) ----------------------------------------
function New-Hero {
  $canvas = New-Canvas 282 346 $bg $bg
  $g = $canvas.Graphics

  Add-Glow $g 282 0 220 190 $ember 70
  Add-RoundBox $g 0 0 282 346 24 $panel ([System.Drawing.Color]::FromArgb(34, 255, 122, 69)) 1
  Add-RoundBox $g 1 1 280 344 23 ([System.Drawing.Color]::FromArgb(0, 0, 0)) ([System.Drawing.Color]::FromArgb(16, 255, 255, 255)) 1

  # Side clip cards.
  Add-RoundBox $g 12 82 82 148 13 ([System.Drawing.Color]::FromArgb(27, 21, 31)) ([System.Drawing.Color]::FromArgb(22, 255, 255, 255)) 1
  Add-RoundBox $g 188 106 82 148 13 ([System.Drawing.Color]::FromArgb(27, 21, 31)) ([System.Drawing.Color]::FromArgb(22, 255, 255, 255)) 1
  $sidePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(36, 255, 255, 255), [single]3)
  $g.DrawLine($sidePen, 24, 112, 78, 112)
  $g.DrawLine($sidePen, 24, 124, 58, 124)
  $g.DrawLine($sidePen, 200, 136, 254, 136)
  $g.DrawLine($sidePen, 200, 148, 234, 148)
  $sidePen.Dispose()

  # Center 9:16 clip.
  Add-RoundBox $g 78 20 126 232 16 ([System.Drawing.Color]::FromArgb(38, 24, 32)) ([System.Drawing.Color]::FromArgb(96, 255, 122, 69)) 1
  $artRect = New-Object System.Drawing.Rectangle(80, 22, 122, 228)
  $artBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($artRect, [System.Drawing.Color]::FromArgb(74, 38, 35), [System.Drawing.Color]::FromArgb(14, 11, 17), 90)
  $artPath = New-RoundRect 80 22 122 228 15
  $g.FillPath($artBrush, $artPath)
  $artBrush.Dispose()
  $artPath.Dispose()
  Add-Glow $g 150 82 74 66 $ember 120

  # Play badge.
  $playBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(238, 247, 243, 238))
  $g.FillEllipse($playBrush, 118, 84, 46, 46)
  $playBrush.Dispose()
  $tri = New-Object System.Drawing.Drawing2D.GraphicsPath
  $tri.AddPolygon(@(
    (New-Object System.Drawing.PointF(136, 98)),
    (New-Object System.Drawing.PointF(136, 116)),
    (New-Object System.Drawing.PointF(151, 107))
  ))
  $triBrush = New-Object System.Drawing.SolidBrush($emberStrong)
  $g.FillPath($triBrush, $tri)
  $tri.Dispose(); $triBrush.Dispose()

  # Caption pill and subtitle bars.
  Add-RoundBox $g 91 178 100 18 9 ([System.Drawing.Color]::FromArgb(204, 18, 14, 15)) ([System.Drawing.Color]::FromArgb(40, 255, 255, 255)) 1
  $fCaption = & $fontSemi 7
  Draw-TextCentered $g 'SOUS-TITRES IA' $fCaption $emberPale 141 183
  $fCaption.Dispose()
  $capBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(230, 247, 243, 238))
  $g.FillRectangle($capBrush, 96, 204, 84, 5)
  $g.FillRectangle($capBrush, 108, 214, 62, 5)
  $capBrush.Dispose()

  # 9:16 badge.
  Add-RoundBox $g 90 30 40 16 8 ([System.Drawing.Color]::FromArgb(170, 18, 14, 15)) ([System.Drawing.Color]::FromArgb(50, 255, 255, 255)) 1
  $fBadge = & $fontSemi 7
  Draw-TextCentered $g '9:16' $fBadge $cream 110 34
  $fBadge.Dispose()

  # Timeline.
  Add-RoundBox $g 24 266 234 20 10 ([System.Drawing.Color]::FromArgb(23, 19, 28)) ([System.Drawing.Color]::FromArgb(24, 255, 255, 255)) 1
  Add-RoundBox $g 34 272 138 8 4 $ember ([System.Drawing.Color]::FromArgb(0, 0, 0)) 0
  $playhead = New-Object System.Drawing.SolidBrush($cream)
  $g.FillRectangle($playhead, 168, 269, 2, 14)
  $g.FillEllipse($playhead, 164, 266, 10, 10)
  $playhead.Dispose()

  # Bottom chips.
  $chips = @('1080p', 'SANS WATERMARK', 'LOCAL')
  $x = 24
  $fChip = & $fontSemi 7
  foreach ($chip in $chips) {
    $w = [Math]::Max(44, $g.MeasureString($chip, $fChip).Width + 18)
    Add-RoundBox $g $x 300 $w 22 11 ([System.Drawing.Color]::FromArgb(23, 19, 28)) ([System.Drawing.Color]::FromArgb(26, 255, 255, 255)) 1
    Draw-TextCentered $g $chip $fChip $dim ($x + $w / 2) 305
    $x += $w + 7
  }
  $fChip.Dispose()

  $fHint = & $fontRegular 8
  Draw-TextCentered $g 'Prêt à publier partout.' $fHint $faint 141 330
  $fHint.Dispose()

  Save-Canvas $canvas 'installerHero.bmp'
}

# --- Success icon (72 x 72) --------------------------------------------------
function New-Success {
  $canvas = New-Canvas 72 72 $bg $bg
  $g = $canvas.Graphics
  Add-Glow $g 36 36 34 34 $ember 80
  $rect = New-Object System.Drawing.Rectangle(4, 4, 64, 64)
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, $ember, $emberStrong, 90)
  $g.FillEllipse($brush, 4, 4, 64, 64)
  $brush.Dispose()
  $pen = New-Object System.Drawing.Pen($cream, [single]5)
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawLines($pen, @(
    (New-Object System.Drawing.PointF(21, 37)),
    (New-Object System.Drawing.PointF(32, 48)),
    (New-Object System.Drawing.PointF(52, 26))
  ))
  $pen.Dispose()
  Save-Canvas $canvas 'installerSuccess.bmp'
}

# --- Warning icon (64 x 64) --------------------------------------------------
function New-Warning {
  $canvas = New-Canvas 64 64 $bg $bg
  $g = $canvas.Graphics
  Add-Glow $g 32 32 30 30 $ember 55
  $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(40, 27, 32))
  $g.FillEllipse($brush, 4, 4, 56, 56)
  $brush.Dispose()
  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(180, 255, 122, 69), [single]2)
  $g.DrawEllipse($pen, 5, 5, 54, 54)
  $pen.Dispose()
  $fMark = & $fontExtra 30
  Draw-TextCentered $g '!' $fMark $ember 32 14
  $fMark.Dispose()
  Save-Canvas $canvas 'installerWarning.bmp'
}

# --- Rail accent (3 x 540) ---------------------------------------------------
function New-Rail {
  $canvas = New-Canvas 3 540 $emberPale $emberStrong 90
  Save-Canvas $canvas 'installerRail.bmp'
}

# --- Ambient corner glow (420 x 330, base matches dialog #0F0E12) ------------
function New-Glow {
  $base = [System.Drawing.Color]::FromArgb(18, 14, 15)
  $canvas = New-Canvas 420 330 $base $base
  $g = $canvas.Graphics
  Add-Glow $g 420 0 330 260 $ember 46
  Save-Canvas $canvas 'installerGlow.bmp'
}

New-Glow
New-Rail
New-Hero
New-Success
New-Warning

$logo.Dispose()
Write-Host 'Installer UI assets generated in build/.'

Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

# --- Brand fonts (Montserrat from the site assets when available) -----------
$pfc = New-Object System.Drawing.Text.PrivateFontCollection
$fontDir = Join-Path $root 'site\assets\fonts'
foreach ($file in @('Montserrat-Regular.ttf', 'Montserrat-SemiBold.ttf', 'Montserrat-ExtraBold.ttf')) {
  $path = Join-Path $fontDir $file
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
if (-not (Test-Path $logoPath)) { $logoPath = Join-Path $PSScriptRoot 'icon.png' }
$logo = [System.Drawing.Image]::FromFile($logoPath)

# --- Palette -----------------------------------------------------------------
$obsidian = [System.Drawing.Color]::FromArgb(11, 10, 13)
$obsidianA = [System.Drawing.Color]::FromArgb(22, 19, 28)
$cream = [System.Drawing.Color]::FromArgb(247, 243, 238)
$dim = [System.Drawing.Color]::FromArgb(181, 172, 161)
$faint = [System.Drawing.Color]::FromArgb(132, 122, 112)
$ember = [System.Drawing.Color]::FromArgb(255, 122, 69)
$emberStrong = [System.Drawing.Color]::FromArgb(236, 92, 37)
$emberPale = [System.Drawing.Color]::FromArgb(255, 217, 196)
$emberSoft = [System.Drawing.Color]::FromArgb(255, 176, 138)
$green = [System.Drawing.Color]::FromArgb(52, 211, 153)

function New-Canvas([int]$width, [int]$height, [System.Drawing.Color]$top, [System.Drawing.Color]$bottom) {
  $bmp = New-Object System.Drawing.Bitmap($width, $height, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $rect = New-Object System.Drawing.Rectangle(0, 0, $width, $height)
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, $top, $bottom, 90)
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
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function Add-RoundBox($g, [single]$x, [single]$y, [single]$w, [single]$h, [single]$r, [System.Drawing.Color]$fill, [System.Drawing.Color]$border) {
  $path = New-RoundRect $x $y $w $h $r
  $brush = New-Object System.Drawing.SolidBrush($fill)
  $g.FillPath($brush, $path)
  $brush.Dispose()
  $pen = New-Object System.Drawing.Pen($border, [single]1)
  $g.DrawPath($pen, $path)
  $pen.Dispose()
  $path.Dispose()
}

function Draw-Logo($g, [single]$x, [single]$y, [single]$size) {
  $g.DrawImage($logo, $x, $y, $size, $size)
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

function Draw-Paragraph($g, [string]$text, $font, [System.Drawing.Color]$color, [single]$x, [single]$y, [single]$w, [single]$h) {
  $brush = New-Object System.Drawing.SolidBrush($color)
  $rect = New-Object System.Drawing.RectangleF($x, $y, $w, $h)
  $format = New-Object System.Drawing.StringFormat
  $g.DrawString($text, $font, $brush, $rect, $format)
  $format.Dispose()
  $brush.Dispose()
}

function Save-Canvas($canvas, [string]$name) {
  $canvas.Graphics.Dispose()
  $canvas.Bitmap.Save((Join-Path $PSScriptRoot $name), [System.Drawing.Imaging.ImageFormat]::Bmp)
  $canvas.Bitmap.Dispose()
}

# --- Welcome page (452 x 338 px, full-window MUI page) -----------------------
function New-WelcomePage {
  $canvas = New-Canvas 495 314 ([System.Drawing.Color]::FromArgb(22, 19, 28)) ([System.Drawing.Color]::FromArgb(9, 8, 12))
  $g = $canvas.Graphics

  Add-Glow $g 460 10 290 220 $ember 54
  Add-Glow $g 10 330 210 150 $green 20

  # Ember rail on the far left.
  $railRect = New-Object System.Drawing.Rectangle(0, 0, 4, 314)
  $rail = New-Object System.Drawing.Drawing2D.LinearGradientBrush($railRect, $emberPale, $emberStrong, 90)
  $g.FillRectangle($rail, $railRect)
  $rail.Dispose()

  Draw-Logo $g 30 20 58

  $fWord = & $fontExtra 25
  $fTag = & $fontSemi 8.5
  $fBadge = & $fontSemi 7.5
  $fHead = & $fontExtra 28
  $fBody = & $fontRegular 9.2
  $fCardTitle = & $fontSemi 8.8
  $fCardSub = & $fontRegular 7.4
  $fHint = & $fontRegular 8

  Draw-Text $g 'ClipForge' $fWord $cream 100 28
  Draw-Text $g 'STUDIO DE CLIPPING LOCAL' $fTag $emberSoft 102 58

  Add-RoundBox $g 383 26 82 22 11 ([System.Drawing.Color]::FromArgb(44, 255, 122, 69)) ([System.Drawing.Color]::FromArgb(120, 255, 122, 69))
  Draw-TextCentered $g 'VERSION 1.6' $fBadge $emberPale 424 32

  Draw-Text $g 'Vos vidéos deviennent' $fHead $cream 32 96
  $gradRect = New-Object System.Drawing.RectangleF(32, 130, 430, 42)
  $grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush($gradRect, [System.Drawing.Color]::FromArgb(255, 217, 196), [System.Drawing.Color]::FromArgb(255, 122, 69), 0)
  $g.DrawString('des clips prêts à publier.', $fHead, $grad, 32, 129)
  $grad.Dispose()

  Draw-Paragraph $g "Style de sous-titres généré par IA locale, correction des sous-titres dans le Studio, passages compacts à ouvrir en grand et un montage professionnel — 100 % local, sans musique imposée." $fBody $dim 34 176 430 52

  $cardY = 236
  $cardW = 137
  $cardH = 40

  # Feature cards (rounded obsidian tiles with ember edging).
  $cards = @(
    @{ x = 32; dot = $green; title = 'Sous-titres IA'; sub = 'Style sur mesure' },
    @{ x = 179; dot = $ember; title = 'Studio intégré'; sub = 'Corrigez et montez' },
    @{ x = 326; dot = $ember; title = '100 % local'; sub = 'Windows 10/11' }
  )
  $fCardTitle = & $fontSemi 8.8
  $fCardSub = & $fontRegular 7.4
  foreach ($card in $cards) {
    Add-RoundBox $g $card.x $cardY $cardW $cardH 10 ([System.Drawing.Color]::FromArgb(24, 21, 30)) ([System.Drawing.Color]::FromArgb(40, 255, 255, 255))
    $dotBrush = New-Object System.Drawing.SolidBrush($card.dot)
    $g.FillEllipse($dotBrush, $card.x + 11, $cardY + 14, 6, 6)
    $dotBrush.Dispose()
    Draw-Text $g $card.title $fCardTitle $cream ($card.x + 22) ($cardY + 7)
    Draw-Text $g $card.sub $fCardSub $faint ($card.x + 22) ($cardY + 21)
  }

  Draw-Text $g 'Cliquez sur Suivant pour installer ClipForge.' $fHint $faint 34 286

  foreach ($font in @($fWord, $fTag, $fBadge, $fHead, $fBody, $fCardTitle, $fCardSub, $fHint)) { $font.Dispose() }

  Save-Canvas $canvas 'installerWelcome.bmp'
}

# --- Preferences page background (452 x 338 px) ------------------------------
function New-PrefsBackground {
  $mainBg = [System.Drawing.Color]::FromArgb(15, 14, 18)
  $canvas = New-Canvas 495 314 $mainBg $mainBg
  $g = $canvas.Graphics

  # Sidebar.
  $sideRect = New-Object System.Drawing.Rectangle(0, 0, 120, 314)
  $sideBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($sideRect, [System.Drawing.Color]::FromArgb(24, 20, 32), [System.Drawing.Color]::FromArgb(9, 8, 12), 90)
  $g.FillRectangle($sideBrush, $sideRect)
  $sideBrush.Dispose()
  Add-Glow $g 10 8 190 170 $ember 40
  $edgePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(190, 255, 122, 69), [single]2)
  $g.DrawLine($edgePen, 119, 0, 119, 314)
  $edgePen.Dispose()

  Draw-Logo $g 32 20 56

  $fWord = & $fontExtra 15
  $fVer = & $fontSemi 8
  $fRow = & $fontSemi 8.2
  $fCaption = & $fontSemi 7.2
  $fFoot = & $fontRegular 7

  Draw-TextCentered $g 'ClipForge' $fWord $cream 60 80
  Draw-TextCentered $g 'v1.6.0' $fVer $emberSoft 60 101

  $linePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(34, 255, 255, 255), [single]1)
  $g.DrawLine($linePen, 22, 120, 98, 120)
  $linePen.Dispose()

  $rows = @('Sous-titres IA', 'Studio & sous-titres', 'Passages compacts', '100 % local')
  $y = 136
  foreach ($row in $rows) {
    $dotBrush = New-Object System.Drawing.SolidBrush($ember)
    $g.FillEllipse($dotBrush, 22, $y + 4, 4, 4)
    $dotBrush.Dispose()
    Draw-Text $g $row $fRow $dim 32 $y
    $y += 20
  }

  Draw-TextCentered $g 'INSTALLATION' $fCaption $emberSoft 60 274
  Draw-TextCentered $g 'Windows 10/11 · 64 bits' $fFoot $faint 60 289

  foreach ($font in @($fWord, $fVer, $fRow, $fCaption, $fFoot)) { $font.Dispose() }

  Save-Canvas $canvas 'installerPrefsBg.bmp'
}

# --- Header bitmap (150 x 57 px) ---------------------------------------------
function New-InstallerHeader {
  $canvas = New-Canvas 150 57 ([System.Drawing.Color]::FromArgb(19, 16, 25)) ([System.Drawing.Color]::FromArgb(9, 8, 12))
  $g = $canvas.Graphics
  Add-Glow $g 150 0 110 70 $ember 60

  Draw-Logo $g 6 8 40

  $fWord = & $fontExtra 13
  $fSub = & $fontSemi 6.8
  Draw-Text $g 'ClipForge' $fWord $cream 51 14
  Draw-Text $g 'Studio de clips IA' $fSub $emberSoft 52 31
  $fWord.Dispose(); $fSub.Dispose()

  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(160, 255, 122, 69), [single]2)
  $g.DrawLine($pen, 148, 0, 148, 57)
  $pen.Dispose()

  Save-Canvas $canvas 'installerHeader.bmp'
}

# --- Sidebar bitmaps (164 x 314 px) ------------------------------------------
function New-InstallerSidebar([string]$fileName, [string]$caption) {
  $canvas = New-Canvas 164 314 ([System.Drawing.Color]::FromArgb(23, 19, 31)) ([System.Drawing.Color]::FromArgb(9, 8, 12))
  $g = $canvas.Graphics
  Add-Glow $g 20 0 230 190 $ember 46
  Add-Glow $g 140 314 200 130 $green 12

  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(220, 255, 122, 69), [single]3)
  $g.DrawLine($pen, 161, 0, 161, 314)
  $pen.Dispose()

  Draw-Logo $g 34 22 96

  $fWord = & $fontExtra 20
  $fTag = & $fontSemi 7.4
  $fRow = & $fontRegular 8.2
  $fCaption = & $fontSemi 8

  Draw-TextCentered $g 'ClipForge' $fWord $cream 82 132
  Draw-TextCentered $g 'STUDIO DE CLIPPING IA' $fTag $emberSoft 82 160

  $linePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(34, 255, 255, 255), [single]1)
  $g.DrawLine($linePen, 22, 180, 142, 180)
  $linePen.Dispose()

  $features = @('Sous-titres IA & Studio', 'Passages compacts', 'Montage pro + split-screen', '2 000+ polices')
  $y = 193
  foreach ($feature in $features) {
    $dot = New-Object System.Drawing.SolidBrush($ember)
    $g.FillEllipse($dot, 26, $y + 4, 5, 5)
    $dot.Dispose()
    Draw-Text $g $feature $fRow $dim 38 $y
    $y += 19
  }

  Draw-TextCentered $g $caption $fCaption $emberSoft 82 286

  foreach ($font in @($fWord, $fTag, $fRow, $fCaption)) { $font.Dispose() }

  Save-Canvas $canvas $fileName
}

New-WelcomePage
New-PrefsBackground
New-InstallerHeader
New-InstallerSidebar 'installerSidebar.bmp' 'Installation'
New-InstallerSidebar 'uninstallerSidebar.bmp' 'Désinstallation'

$logo.Dispose()
Write-Host 'Installer branding assets generated in build/.'

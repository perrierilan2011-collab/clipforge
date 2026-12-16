Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$iconPath = Join-Path $PSScriptRoot 'icon.png'
$icon = [System.Drawing.Image]::FromFile($iconPath)

function New-Canvas([int]$width, [int]$height) {
  $bmp = New-Object System.Drawing.Bitmap($width, $height, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
  $rect = New-Object System.Drawing.Rectangle(0, 0, $width, $height)
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $rect,
    [System.Drawing.Color]::FromArgb(9, 9, 13),
    [System.Drawing.Color]::FromArgb(18, 20, 28),
    90
  )
  $g.FillRectangle($brush, $rect)
  $brush.Dispose()

  # Soft blue glow in the upper area
  $glowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
  $glowPath.AddEllipse(-$width * 0.35, -$height * 0.55, $width * 1.2, $height * 1.1)
  $glow = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath)
  $glow.CenterColor = [System.Drawing.Color]::FromArgb(46, 77, 124, 255)
  $glow.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 77, 124, 255))
  $g.FillPath($glow, $glowPath)
  $glow.Dispose()
  $glowPath.Dispose()

  return @{ Bitmap = $bmp; Graphics = $g }
}

function Add-RoundedPanel($g, [int]$x, [int]$y, [int]$w, [int]$h, [int]$radius, [System.Drawing.Color]$color) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $radius * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  $brush = New-Object System.Drawing.SolidBrush($color)
  $g.FillPath($brush, $path)
  $brush.Dispose()
  $path.Dispose()
}

function New-InstallerHeader {
  $canvas = New-Canvas 150 57
  $g = $canvas.Graphics
  $g.DrawImage($icon, 9, 8, 41, 41)

  $titleFont = New-Object System.Drawing.Font('Segoe UI', 15, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $subFont = New-Object System.Drawing.Font('Segoe UI', 7.5, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 245, 250))
  $violet = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(164, 180, 255))
  $g.DrawString('ClipForge', $titleFont, $white, 56, 12)
  $g.DrawString('Montage & studio local', $subFont, $violet, 57, 31)
  $white.Dispose(); $violet.Dispose(); $titleFont.Dispose(); $subFont.Dispose()

  $g.Dispose()
  $canvas.Bitmap.Save((Join-Path $PSScriptRoot 'installerHeader.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
  $canvas.Bitmap.Dispose()
}

function New-InstallerSidebar([string]$fileName, [string]$caption) {
  $canvas = New-Canvas 164 314
  $g = $canvas.Graphics

  # Accent line on the right edge
  $accent = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(77, 124, 255))
  $g.FillRectangle($accent, 161, 0, 3, 314)
  $accent.Dispose()

  Add-RoundedPanel $g 32 24 100 100 22 ([System.Drawing.Color]::FromArgb(8, 8, 12))
  $g.DrawImage($icon, 48, 40, 68, 68)

  $titleFont = New-Object System.Drawing.Font('Segoe UI', 21, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $tagFont = New-Object System.Drawing.Font('Segoe UI', 8, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $bodyFont = New-Object System.Drawing.Font('Segoe UI', 10, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(248, 248, 252))
  $violet = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(160, 177, 255))
  $dim = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(154, 158, 174))

  $titleSize = $g.MeasureString('ClipForge', $titleFont)
  $g.DrawString('ClipForge', $titleFont, $white, (164 - $titleSize.Width) / 2, 140)
  $tag = 'STUDIO DE CLIPS IA'
  $tagSize = $g.MeasureString($tag, $tagFont)
  $g.DrawString($tag, $tagFont, $violet, (164 - $tagSize.Width) / 2, 167)

  $line = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(38, 255, 255, 255), 1)
  $g.DrawLine($line, 22, 191, 142, 191)
  $line.Dispose()

  $features = @('100 % local', 'Montage type CapCut', '2 000+ polices', 'Qualité sur mesure')
  $y = 205
  foreach ($feature in $features) {
    $dot = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(77, 124, 255))
    $g.FillEllipse($dot, 27, $y + 4, 5, 5)
    $dot.Dispose()
    $g.DrawString($feature, $bodyFont, $dim, 39, $y)
    $y += 19
  }

  $captionFont = New-Object System.Drawing.Font('Segoe UI', 8, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $captionSize = $g.MeasureString($caption, $captionFont)
  $g.DrawString($caption, $captionFont, $violet, (164 - $captionSize.Width) / 2, 292)

  $white.Dispose(); $violet.Dispose(); $dim.Dispose()
  $titleFont.Dispose(); $tagFont.Dispose(); $bodyFont.Dispose(); $captionFont.Dispose()

  $g.Dispose()
  $canvas.Bitmap.Save((Join-Path $PSScriptRoot $fileName), [System.Drawing.Imaging.ImageFormat]::Bmp)
  $canvas.Bitmap.Dispose()
}

New-InstallerHeader
New-InstallerSidebar 'installerSidebar.bmp' 'Installation'
New-InstallerSidebar 'uninstallerSidebar.bmp' 'Désinstallation'

$icon.Dispose()
Write-Host 'Installer branding assets generated in build/.'

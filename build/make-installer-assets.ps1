Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$iconPath = Join-Path $PSScriptRoot 'icon.png'
$icon = [System.Drawing.Image]::FromFile($iconPath)

function New-Canvas([int]$width, [int]$height) {
  $bmp = New-Object System.Drawing.Bitmap($width, $height, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
  $rect = New-Object System.Drawing.Rectangle(0, 0, $width, $height)
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $rect,
    [System.Drawing.Color]::FromArgb(8, 9, 12),
    [System.Drawing.Color]::FromArgb(18, 20, 26),
    90
  )
  $g.FillRectangle($brush, $rect)
  $brush.Dispose()

  # Subtle ember glow
  $glowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
  $glowPath.AddEllipse(-$width * 0.35, -$height * 0.55, $width * 1.2, $height * 1.1)
  $glow = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath)
  $glow.CenterColor = [System.Drawing.Color]::FromArgb(42, 255, 122, 69)
  $glow.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 255, 122, 69))
  $g.FillPath($glow, $glowPath)
  $glow.Dispose()
  $glowPath.Dispose()

  return @{ Bitmap = $bmp; Graphics = $g }
}

function Draw-LogoCentered($g, [int]$x, [int]$y, [int]$size) {
  # The icon file has a transparent background; draw it directly with no tile.
  $g.DrawImage($icon, $x, $y, $size, $size)
}

function New-InstallerHeader {
  $canvas = New-Canvas 150 57
  $g = $canvas.Graphics
  Draw-LogoCentered $g 6 10 52

  $titleFont = New-Object System.Drawing.Font('Segoe UI', 15, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $subFont = New-Object System.Drawing.Font('Segoe UI', 7.5, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 246, 249))
  $accent = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 176, 138))
  $g.DrawString('ClipForge', $titleFont, $white, 62, 12)
  $g.DrawString('Studio de clipping local', $subFont, $accent, 63, 31)
  $white.Dispose(); $accent.Dispose(); $titleFont.Dispose(); $subFont.Dispose()

  $g.Dispose()
  $canvas.Bitmap.Save((Join-Path $PSScriptRoot 'installerHeader.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
  $canvas.Bitmap.Dispose()
}

function New-InstallerSidebar([string]$fileName, [string]$caption) {
  $canvas = New-Canvas 164 314
  $g = $canvas.Graphics

  # Ember accent line on the right edge
  $accent = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 122, 69))
  $g.FillRectangle($accent, 161, 0, 3, 314)
  $accent.Dispose()

  Draw-LogoCentered $g 26 22 112

  $titleFont = New-Object System.Drawing.Font('Segoe UI', 21, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $tagFont = New-Object System.Drawing.Font('Segoe UI', 8, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $bodyFont = New-Object System.Drawing.Font('Segoe UI', 10, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(248, 248, 252))
  $accentText = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 176, 138))
  $dim = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(160, 166, 178))

  $titleSize = $g.MeasureString('ClipForge', $titleFont)
  $g.DrawString('ClipForge', $titleFont, $white, (164 - $titleSize.Width) / 2, 140)
  $tag = 'STUDIO DE CLIPPING IA'
  $tagSize = $g.MeasureString($tag, $tagFont)
  $g.DrawString($tag, $tagFont, $accentText, (164 - $tagSize.Width) / 2, 167)

  $line = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(34, 255, 255, 255), 1)
  $g.DrawLine($line, 22, 191, 142, 191)
  $line.Dispose()

  $features = @('100 % local', 'Hooks IA + split-screen', 'Montage pro au studio', '2 000+ polices')
  $y = 205
  foreach ($feature in $features) {
    $dot = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 122, 69))
    $g.FillEllipse($dot, 27, $y + 4, 5, 5)
    $dot.Dispose()
    $g.DrawString($feature, $bodyFont, $dim, 39, $y)
    $y += 19
  }

  $captionFont = New-Object System.Drawing.Font('Segoe UI', 8, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $captionSize = $g.MeasureString($caption, $captionFont)
  $g.DrawString($caption, $captionFont, $accentText, (164 - $captionSize.Width) / 2, 292)

  $white.Dispose(); $accentText.Dispose(); $dim.Dispose()
  $titleFont.Dispose(); $tagFont.Dispose(); $bodyFont.Dispose(); $captionFont.Dispose()

  $g.Dispose()
  $canvas.Bitmap.Save((Join-Path $PSScriptRoot $fileName), [System.Drawing.Imaging.ImageFormat]::Bmp)
  $canvas.Bitmap.Dispose()
}

New-InstallerHeader
New-InstallerSidebar 'installerSidebar.bmp' 'Installation'
New-InstallerSidebar 'uninstallerSidebar.bmp' 'Desinstallation'

$icon.Dispose()
Write-Host 'Installer branding assets generated in build/.'

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

/**
 * Executive theme palettes shared across Word, Excel, and PowerPoint.
 * Each color is #RRGGBB; converted to Office BGR OLE integer inside PowerShell.
 */
const OFFICE_THEMES = {
  midnight: {
    bg: '#0B1120',
    surface: '#131D33',
    surfaceAlt: '#1A2742',
    primary: '#0F172A',
    accent: '#38BDF8',
    accent2: '#818CF8',
    text: '#F1F5F9',
    muted: '#94A3B8',
    border: '#253352',
    docPrimary: '#0F172A',
    docAccent: '#0284C7',
    docSoft: '#E0F2FE',
    docZebra: '#F1F5F9',
    docText: '#1E293B',
    isDark: true,
  },
  corporate: {
    bg: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceAlt: '#EFF6FF',
    primary: '#0F2A56',
    accent: '#2563EB',
    accent2: '#0EA5E9',
    text: '#0F172A',
    muted: '#475569',
    border: '#CBD5E1',
    docPrimary: '#0F2A56',
    docAccent: '#2563EB',
    docSoft: '#EFF6FF',
    docZebra: '#F1F5F9',
    docText: '#1E293B',
    isDark: false,
  },
  ultron: {
    bg: '#0B0809',
    surface: '#171012',
    surfaceAlt: '#24171A',
    primary: '#1A0B0E',
    accent: '#FF3B30',
    accent2: '#FF8C42',
    text: '#F8FAFC',
    muted: '#A8A29E',
    border: '#3A2327',
    docPrimary: '#1A0B0E',
    docAccent: '#DC2626',
    docSoft: '#FEF2F2',
    docZebra: '#F9FAFB',
    docText: '#1C1917',
    isDark: true,
  },
  emerald: {
    bg: '#071916',
    surface: '#0E2823',
    surfaceAlt: '#153831',
    primary: '#064E3B',
    accent: '#10B981',
    accent2: '#2DD4BF',
    text: '#ECFDF5',
    muted: '#86EFAC',
    border: '#1F4D44',
    docPrimary: '#064E3B',
    docAccent: '#059669',
    docSoft: '#ECFDF5',
    docZebra: '#F0FDF4',
    docText: '#1F2937',
    isDark: true,
  },
  executive: {
    bg: '#FAF9F6',
    surface: '#FFFFFF',
    surfaceAlt: '#F5EFE6',
    primary: '#1C1917',
    accent: '#B45309',
    accent2: '#D97706',
    text: '#1C1917',
    muted: '#57534E',
    border: '#D6D3D1',
    docPrimary: '#1C1917',
    docAccent: '#B45309',
    docSoft: '#FEF3C7',
    docZebra: '#FAFAF9',
    docText: '#292524',
    isDark: false,
  },
  crimson: {
    bg: '#130D11',
    surface: '#21171D',
    surfaceAlt: '#2E2029',
    primary: '#4C0519',
    accent: '#F43F5E',
    accent2: '#FB7185',
    text: '#FFF1F2',
    muted: '#FDA4AF',
    border: '#442A39',
    docPrimary: '#4C0519',
    docAccent: '#E11D48',
    docSoft: '#FFF1F2',
    docZebra: '#F9FAFB',
    docText: '#1F2937',
    isDark: true,
  },
  ocean: {
    bg: '#F0F9FF',
    surface: '#FFFFFF',
    surfaceAlt: '#E0F2FE',
    primary: '#0C4A6E',
    accent: '#0284C7',
    accent2: '#06B6D4',
    text: '#0C4A6E',
    muted: '#334155',
    border: '#BAE6FD',
    docPrimary: '#0C4A6E',
    docAccent: '#0284C7',
    docSoft: '#E0F2FE',
    docZebra: '#F0F9FF',
    docText: '#0F172A',
    isDark: false,
  },
};

function getTheme(name, fallback = 'corporate') {
  const key = String(name || fallback).toLowerCase().trim();
  return { name: OFFICE_THEMES[key] ? key : fallback, ...(OFFICE_THEMES[key] || OFFICE_THEMES[fallback]) };
}

function sanitizeFileName(name, fallbackExt) {
  let clean = String(name || '')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/\.+$/, '');
  if (!clean) clean = `ULTRON_${Date.now()}${fallbackExt}`;
  if (!clean.toLowerCase().endsWith(fallbackExt.toLowerCase())) {
    clean += fallbackExt;
  }
  return clean;
}

/**
 * Guaranteed safe writable Windows file path.
 * - Bare filenames ("Sales.xlsx") ALWAYS go to user's Desktop (never Program Files / app dir!).
 * - Auto-appends extension if missing.
 * - Expands ~ and %USERPROFILE%.
 * - Ensures parent directory exists.
 * - If existing file is locked by Office, picks a sibling timestamped filename instead of failing.
 */
function resolveSafeOfficePath(rawPath, fallbackPrefix, ext, folder = 'Desktop') {
  const home = os.homedir();
  const baseFolder =
    String(folder || '').toLowerCase() === 'documents'
      ? path.join(home, 'Documents')
      : String(folder || '').toLowerCase() === 'downloads'
      ? path.join(home, 'Downloads')
      : path.join(home, 'Desktop');

  let candidate = String(rawPath || '').trim();
  if (candidate) {
    candidate = candidate
      .replace(/^%USERPROFILE%/i, home)
      .replace(/^~(?=[\\/]|$)/, home);
  }

  let fullPath;
  if (!candidate) {
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
    fullPath = path.join(baseFolder, `${fallbackPrefix}_${stamp}${ext}`);
  } else if (!path.isAbsolute(candidate) && !candidate.includes('/') && !candidate.includes('\\')) {
    fullPath = path.join(baseFolder, sanitizeFileName(candidate, ext));
  } else if (!path.isAbsolute(candidate)) {
    fullPath = path.join(baseFolder, candidate);
    if (!fullPath.toLowerCase().endsWith(ext.toLowerCase())) fullPath += ext;
  } else {
    const dir = path.dirname(candidate);
    const file = sanitizeFileName(path.basename(candidate), ext);
    fullPath = path.join(dir, file);
  }

  try {
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  } catch {
    fullPath = path.join(baseFolder, sanitizeFileName(`${fallbackPrefix}_${Date.now()}`, ext));
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  }

  // Test if existing file is locked (e.g. currently open in Word/Excel/PowerPoint)
  if (fs.existsSync(fullPath)) {
    try {
      const fd = fs.openSync(fullPath, 'r+');
      fs.closeSync(fd);
    } catch {
      const dir = path.dirname(fullPath);
      const base = path.basename(fullPath, ext);
      fullPath = path.join(dir, `${base}_${String(Date.now()).slice(-4)}${ext}`);
    }
  }

  return fullPath;
}

/**
 * Runs a PowerShell script stored in a temp UTF-8-BOM .ps1 file via -File.
 * Eliminates inline quoting bugs, command-line length limits, and Unicode/₹ corruption!
 */
function runPsFile(scriptContent, jsonPayload, timeoutMs = 90000) {
  const stamp = `${Date.now()}_${Math.floor(Math.random() * 100000)}`;
  const tmpPs1 = path.join(os.tmpdir(), `ultron_office_${stamp}.ps1`);
  const tmpJson = path.join(os.tmpdir(), `ultron_office_${stamp}.json`);

  try {
    fs.writeFileSync(tmpJson, '\uFEFF' + JSON.stringify(jsonPayload), 'utf8');
    fs.writeFileSync(tmpPs1, '\uFEFF' + scriptContent, 'utf8');
  } catch (err) {
    return Promise.resolve({ ok: false, stdout: '', stderr: err.message });
  }

  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpPs1, tmpJson],
      { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        try { fs.unlinkSync(tmpPs1); } catch {}
        try { fs.unlinkSync(tmpJson); } catch {}
        resolve({
          ok: !err,
          stdout: String(stdout || '').trim(),
          stderr: String(stderr || (err ? err.message : '')).trim().slice(0, 4000),
          exitCode: err && typeof err.code === 'number' ? err.code : err ? 1 : 0,
        });
      }
    );
  });
}

const SHARED_PS_HELPERS = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class UWin {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
}
"@ -ErrorAction SilentlyContinue

function HexToRgbInt([string]$hex) {
  if (-not $hex) { return 0 }
  $h = $hex.TrimStart('#')
  if ($h.Length -ne 6) { return 0 }
  $r = [Convert]::ToInt32($h.Substring(0, 2), 16)
  $g = [Convert]::ToInt32($h.Substring(2, 2), 16)
  $b = [Convert]::ToInt32($h.Substring(4, 2), 16)
  # Office COM uses BGR packed 24-bit integer
  return [int]($r + ($g * 256) + ($b * 65536))
}

function FocusProcess([string]$procName) {
  try {
    Start-Sleep -Milliseconds 120
    $p = Get-Process -Name $procName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Sort-Object StartTime -Descending | Select-Object -First 1
    if ($p) {
      [UWin]::ShowWindow($p.MainWindowHandle, 9) | Out-Null
      [UWin]::ShowWindow($p.MainWindowHandle, 3) | Out-Null
      [UWin]::BringWindowToTop($p.MainWindowHandle) | Out-Null
      [UWin]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
    }
  } catch {}
}

function LoadPayload([string]$jsonPath) {
  $raw = [System.IO.File]::ReadAllText($jsonPath, [System.Text.Encoding]::UTF8)
  if ($raw.Length -gt 0 -and $raw[0] -eq [char]0xFEFF) { $raw = $raw.Substring(1) }
  return $raw | ConvertFrom-Json
}
`;

function parseMarkdownToWordBlocks(title, subtitle, content) {
  const blocks = [];
  if (title) {
    blocks.push({ type: 'cover', title: String(title), subtitle: subtitle ? String(subtitle) : '' });
  }
  const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  let bulletBuf = [];
  let numBuf = [];

  const flushLists = () => {
    if (bulletBuf.length) { blocks.push({ type: 'bullets', items: bulletBuf }); bulletBuf = []; }
    if (numBuf.length) { blocks.push({ type: 'numbered', items: numBuf }); numBuf = []; }
  };

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();
    if (!line) {
      flushLists();
      i++;
      continue;
    }
    if (line === '---' || line === '***') {
      flushLists();
      blocks.push({ type: 'divider' });
      i++;
      continue;
    }
    // Markdown table detection
    if (line.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
      flushLists();
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const tLine = lines[i].trim().replace(/^\|/, '').replace(/\|$/, '');
        if (!/^[\s\-:|]+$/.test(tLine)) {
          rows.push(tLine.split('|').map((c) => c.trim()));
        }
        i++;
      }
      if (rows.length >= 2) {
        blocks.push({ type: 'table', headers: rows[0], rows: rows.slice(1) });
      }
      continue;
    }
    if (line.startsWith('### ')) {
      flushLists();
      blocks.push({ type: 'heading3', text: line.slice(4).trim() });
    } else if (line.startsWith('## ')) {
      flushLists();
      blocks.push({ type: 'heading2', text: line.slice(3).trim() });
    } else if (line.startsWith('# ')) {
      flushLists();
      blocks.push({ type: 'heading1', text: line.slice(2).trim() });
    } else if (line.startsWith('> ')) {
      flushLists();
      blocks.push({ type: 'callout', text: line.slice(2).trim() });
    } else if (/^[-*•]\s+/.test(line)) {
      if (numBuf.length) { blocks.push({ type: 'numbered', items: numBuf }); numBuf = []; }
      bulletBuf.push(line.replace(/^[-*•]\s+/, '').trim());
    } else if (/^\d+[.)]\s+/.test(line)) {
      if (bulletBuf.length) { blocks.push({ type: 'bullets', items: bulletBuf }); bulletBuf = []; }
      numBuf.push(line.replace(/^\d+[.)]\s+/, '').trim());
    } else {
      flushLists();
      blocks.push({ type: 'paragraph', text: line });
    }
    i++;
  }
  flushLists();
  return blocks;
}

// =========================================================================
// 1. PROFESSIONAL MICROSOFT WORD DESIGNER (.docx + optional .pdf)
// =========================================================================
async function officeWord(args = {}) {
  const {
    filePath,
    folder = 'Desktop',
    title = '',
    subtitle = '',
    author = 'ULTRON • Built for Fardeen',
    content = '',
    blocks,
    theme: themeName = 'corporate',
    watermark = '',
    includeToc = false,
    append = false,
    exportPdf = false,
    openAfter = true,
  } = args;

  const theme = getTheme(themeName, 'corporate');
  const outPath = resolveSafeOfficePath(filePath, 'ULTRON_Report', '.docx', folder);
  const pdfPath = exportPdf ? outPath.replace(/\.docx$/i, '.pdf') : '';
  const openExisting = Boolean(append && fs.existsSync(outPath));

  const finalBlocks = Array.isArray(blocks) && blocks.length
    ? blocks
    : parseMarkdownToWordBlocks(title, subtitle, content);

  const payload = {
    outPath,
    pdfPath,
    openExisting,
    openAfter: Boolean(openAfter),
    title: String(title || (finalBlocks.find((b) => b.type === 'cover' || b.type === 'heading1')?.title || finalBlocks.find((b) => b.type === 'heading1')?.text || 'Document')),
    author: String(author || 'ULTRON'),
    dateStr: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    watermark: String(watermark || '').trim().toUpperCase(),
    includeToc: Boolean(includeToc),
    theme,
    blocks: finalBlocks,
  };

  const ps = `
param([string]$JsonPath)
$ErrorActionPreference = 'Stop'
${SHARED_PS_HELPERS}
$p = LoadPayload $JsonPath
$cPrimary = HexToRgbInt $p.theme.docPrimary
$cAccent  = HexToRgbInt $p.theme.docAccent
$cSoft    = HexToRgbInt $p.theme.docSoft
$cZebra   = HexToRgbInt $p.theme.docZebra
$cText    = HexToRgbInt $p.theme.docText
$cMuted   = HexToRgbInt '#64748B'
$cWhite   = HexToRgbInt '#FFFFFF'
$cBorder  = HexToRgbInt '#CBD5E1'

$word = New-Object -ComObject Word.Application
$word.Visible = $true
$word.DisplayAlerts = 0
try { $word.WindowState = 1 } catch {}
FocusProcess 'WINWORD'

if ($p.openExisting -and (Test-Path -LiteralPath $p.outPath)) {
  $doc = $word.Documents.Open($p.outPath)
  $sel = $word.Selection
  $sel.EndKey(6) | Out-Null
  $sel.TypeParagraph()
} else {
  $doc = $word.Documents.Add()
  # Modern executive page margins (points: 1 in = 72 pt)
  $doc.PageSetup.TopMargin = 44
  $doc.PageSetup.BottomMargin = 44
  $doc.PageSetup.LeftMargin = 48
  $doc.PageSetup.RightMargin = 48
  $doc.PageSetup.DifferentFirstPageHeaderFooter = [bool]($p.blocks | Where-Object { $_.type -eq 'cover' })
  $doc.Content.Font.Name = 'Segoe UI'
  $doc.Content.Font.Size = 10.5
  $doc.Content.Font.Color = $cText

  # Optional diagonal watermark (DRAFT / CONFIDENTIAL / INTERNAL)
  if ($p.watermark) {
    try {
      $wmSec = $doc.Sections.Item(1)
      $wm = $wmSec.Headers.Item(1).Shapes.AddTextEffect(0, [string]$p.watermark, 'Segoe UI', 54, $true, $false, 0, 0)
      $wm.Name = 'UltronWatermark'
      $wm.Fill.Solid()
      $wm.Fill.ForeColor.RGB = (HexToRgbInt '#CBD5E1')
      $wm.Fill.Transparency = 0.65
      $wm.Line.Visible = 0
      $wm.Rotation = 315
      $wm.RelativeHorizontalPosition = 0
      $wm.RelativeVerticalPosition = 0
      $wm.Left = -999995
      $wm.Top = -999995
      $wm.WrapFormat.AllowOverlap = $true
      $wm.WrapFormat.Type = 3
    } catch {}
  }

  # Optional Table of Contents at top after cover
  $sel = $word.Selection
  if ($p.includeToc) {
    try {
      $sel.ParagraphFormat.SpaceBefore = 8
      $sel.ParagraphFormat.SpaceAfter = 4
      $sel.Font.Name = 'Segoe UI'; $sel.Font.Size = 14; $sel.Font.Bold = 1; $sel.Font.Color = $cPrimary
      $sel.TypeText('TABLE OF CONTENTS')
      $sel.TypeParagraph()
      $doc.TablesOfContents.Add($sel.Range, $true, 1, 3) | Out-Null
      $sel.EndKey(6) | Out-Null
      $sel.InsertBreak(7)
    } catch {}
  }

  # Clean running header & footer with real Word page fields
  $sec = $doc.Sections.Item(1)
  $hdr = $sec.Headers.Item(1).Range
  $hdr.Text = ([string]$p.title).ToUpper() + "  |  " + [string]$p.dateStr
  $hdr.Font.Name = 'Segoe UI'
  $hdr.Font.Size = 8
  $hdr.Font.Color = $cMuted
  $hdr.ParagraphFormat.Alignment = 2
  $hdr.Borders.Item(-3).LineStyle = 1
  $hdr.Borders.Item(-3).Color = $cBorder
  $hdr.Borders.Item(-3).LineWidth = 4

  $ftr = $sec.Footers.Item(1).Range
  $ftr.Text = ([string]$p.author) + "    •    Page "
  $ftr.Font.Name = 'Segoe UI'
  $ftr.Font.Size = 8
  $ftr.Font.Color = $cMuted
  $ftr.ParagraphFormat.Alignment = 1
  $ftr.Collapse(0)
  $doc.Fields.Add($ftr, 33) | Out-Null
  $ftr = $sec.Footers.Item(1).Range
  $ftr.Collapse(0)
  $ftr.Text = " of "
  $ftr.Collapse(0)
  $doc.Fields.Add($ftr, 26) | Out-Null
  $sec.Footers.Item(1).Range.Font.Name = 'Segoe UI'
  $sec.Footers.Item(1).Range.Font.Size = 8
  $sec.Footers.Item(1).Range.Font.Color = $cMuted
  $sec.Footers.Item(1).Range.Borders.Item(-1).LineStyle = 1
  $sec.Footers.Item(1).Range.Borders.Item(-1).Color = $cBorder
  $sec.Footers.Item(1).Range.Borders.Item(-1).LineWidth = 4
  $sel = $word.Selection
}

function WriteRichText($selection, [string]$txt, [double]$size, [int]$color, [bool]$baseBold=$false) {
  $selection.Font.Name = 'Segoe UI'
  $selection.Font.Size = $size
  $selection.Font.Color = $color
  $selection.Font.Bold = if ($baseBold) { 1 } else { 0 }
  $parts = [regex]::Split($txt, '(\\*\\*[^*]+\\*\\*)')
  foreach ($part in $parts) {
    if (-not $part) { continue }
    if ($part.StartsWith('**') -and $part.EndsWith('**') -and $part.Length -gt 4) {
      $selection.Font.Bold = 1
      $selection.TypeText($part.Substring(2, $part.Length - 4))
      $selection.Font.Bold = if ($baseBold) { 1 } else { 0 }
    } else {
      $selection.TypeText($part)
    }
  }
}

foreach ($b in $p.blocks) {
  $t = [string]$b.type
  switch ($t) {
    'cover' {
      $tbl = $doc.Tables.Add($sel.Range, 1, 1)
      $tbl.PreferredWidthType = 2
      $tbl.PreferredWidth = 100
      $tbl.Borders.Enable = 0
      $tbl.Borders.Item(-3).LineStyle = 1
      $tbl.Borders.Item(-3).LineWidth = 24
      $tbl.Borders.Item(-3).Color = $cAccent
      $cell = $tbl.Cell(1, 1)
      $cell.Shading.BackgroundPatternColor = $cPrimary
      $cell.TopPadding = 22
      $cell.BottomPadding = 22
      $cell.LeftPadding = 24
      $cell.RightPadding = 24
      $cellLines = New-Object System.Collections.Generic.List[string]
      $styles = New-Object System.Collections.Generic.List[hashtable]
      if ($b.kicker) {
        $cellLines.Add(([string]$b.kicker).ToUpper())
        $styles.Add(@{ size = 8.5; bold = 1; color = $cAccent })
      }
      $cellLines.Add([string]$b.title)
      $styles.Add(@{ size = 24; bold = 1; color = $cWhite })
      if ($b.subtitle) {
        $cellLines.Add([string]$b.subtitle)
        $styles.Add(@{ size = 11.5; bold = 0; color = (HexToRgbInt '#CBD5E1') })
      }
      $cellLines.Add(([string]$p.author) + "  •  " + ([string]$p.dateStr))
      $styles.Add(@{ size = 8.5; bold = 0; color = (HexToRgbInt '#94A3B8') })
      $cell.Range.Text = ($cellLines -join [char]13)
      for ($pi = 0; $pi -lt $styles.Count; $pi++) {
        $pr = $cell.Range.Paragraphs.Item($pi + 1).Range
        $pr.Font.Name = 'Segoe UI'
        $pr.Font.Size = [single]$styles[$pi].size
        $pr.Font.Bold = [int]$styles[$pi].bold
        $pr.Font.Color = [int]$styles[$pi].color
        $pr.ParagraphFormat.SpaceAfter = [single]4
      }
      $sel.EndKey(6) | Out-Null
      $sel.TypeParagraph()
      $sel.ParagraphFormat.SpaceAfter = 8
    }
    'heading1' {
      $sel.ParagraphFormat.SpaceBefore = 14
      $sel.ParagraphFormat.SpaceAfter = 5
      $sel.ParagraphFormat.KeepWithNext = $true
      $sel.Font.Name = 'Segoe UI'; $sel.Font.Size = 16; $sel.Font.Bold = 1; $sel.Font.Color = $cPrimary
      $sel.TypeText([string]$b.text)
      $sel.ParagraphFormat.Borders.Item(-3).LineStyle = 1
      $sel.ParagraphFormat.Borders.Item(-3).Color = $cAccent
      $sel.ParagraphFormat.Borders.Item(-3).LineWidth = 12
      $sel.TypeParagraph()
      $sel.ParagraphFormat.Borders.Enable = 0
      $sel.ParagraphFormat.KeepWithNext = $false
      $sel.ParagraphFormat.SpaceBefore = 0
    }
    'heading2' {
      $sel.ParagraphFormat.SpaceBefore = 10
      $sel.ParagraphFormat.SpaceAfter = 4
      $sel.ParagraphFormat.KeepWithNext = $true
      $sel.Font.Name = 'Segoe UI'; $sel.Font.Size = 12.5; $sel.Font.Bold = 1; $sel.Font.Color = $cAccent
      $sel.TypeText([string]$b.text)
      $sel.TypeParagraph()
      $sel.ParagraphFormat.KeepWithNext = $false
      $sel.ParagraphFormat.SpaceBefore = 0
    }
    'heading3' {
      $sel.ParagraphFormat.SpaceBefore = 7
      $sel.ParagraphFormat.SpaceAfter = 2
      $sel.ParagraphFormat.KeepWithNext = $true
      $sel.Font.Name = 'Segoe UI'; $sel.Font.Size = 10.5; $sel.Font.Bold = 1; $sel.Font.Color = $cPrimary
      $sel.TypeText([string]$b.text)
      $sel.TypeParagraph()
      $sel.ParagraphFormat.KeepWithNext = $false
      $sel.ParagraphFormat.SpaceBefore = 0
    }
    'paragraph' {
      $sel.ParagraphFormat.SpaceBefore = 0
      $sel.ParagraphFormat.SpaceAfter = 6
      $sel.ParagraphFormat.LineSpacingRule = 5
      $sel.ParagraphFormat.LineSpacing = 14
      $sel.ParagraphFormat.LeftIndent = 0
      WriteRichText $sel ([string]$b.text) 10 $cText $false
      $sel.TypeParagraph()
    }
    'bullets' {
      $items = @($b.items)
      foreach ($item in $items) {
        $sel.ParagraphFormat.SpaceBefore = 1
        $sel.ParagraphFormat.SpaceAfter = 3
        $sel.ParagraphFormat.LeftIndent = 18
        $sel.ParagraphFormat.FirstLineIndent = -10
        $sel.Font.Name = 'Segoe UI'; $sel.Font.Size = 10; $sel.Font.Bold = 1; $sel.Font.Color = $cAccent
        $sel.TypeText("▪  ")
        WriteRichText $sel ([string]$item) 10 $cText $false
        $sel.TypeParagraph()
      }
      $sel.ParagraphFormat.LeftIndent = 0
      $sel.ParagraphFormat.FirstLineIndent = 0
      $sel.ParagraphFormat.SpaceAfter = 5
    }
    'numbered' {
      $items = @($b.items)
      for ($ni = 0; $ni -lt $items.Count; $ni++) {
        $sel.ParagraphFormat.SpaceBefore = 1
        $sel.ParagraphFormat.SpaceAfter = 3
        $sel.ParagraphFormat.LeftIndent = 20
        $sel.ParagraphFormat.FirstLineIndent = -14
        $sel.Font.Name = 'Segoe UI'; $sel.Font.Size = 10; $sel.Font.Bold = 1; $sel.Font.Color = $cAccent
        $sel.TypeText(("$($ni + 1).  "))
        WriteRichText $sel ([string]$items[$ni]) 10 $cText $false
        $sel.TypeParagraph()
      }
      $sel.ParagraphFormat.LeftIndent = 0
      $sel.ParagraphFormat.FirstLineIndent = 0
      $sel.ParagraphFormat.SpaceAfter = 5
    }
    'callout' {
      $tbl = $doc.Tables.Add($sel.Range, 1, 1)
      $tbl.PreferredWidthType = 2
      $tbl.PreferredWidth = 100
      $tbl.Borders.Enable = 0
      $tbl.Borders.Item(-2).LineStyle = 1
      $tbl.Borders.Item(-2).LineWidth = 24
      $tbl.Borders.Item(-2).Color = $cAccent
      $cell = $tbl.Cell(1, 1)
      $cell.Shading.BackgroundPatternColor = $cSoft
      $cell.TopPadding = 9; $cell.BottomPadding = 9; $cell.LeftPadding = 14; $cell.RightPadding = 12
      if ($b.title) {
        $cell.Range.Text = ([string]$b.title) + [char]13 + [string]$b.text
        $cell.Range.Font.Name = 'Segoe UI'; $cell.Range.Font.Size = 9.5; $cell.Range.Font.Color = $cPrimary
        $cell.Range.Paragraphs.Item(1).Range.Font.Bold = 1
        $cell.Range.Paragraphs.Item(1).Range.Font.Size = 10
        $cell.Range.Paragraphs.Item(1).Range.ParagraphFormat.SpaceAfter = 2
        if ($cell.Range.Paragraphs.Count -ge 2) {
          $cell.Range.Paragraphs.Item(2).Range.Font.Bold = 0
        }
      } else {
        $cell.Range.Text = [string]$b.text
        $cell.Range.Font.Name = 'Segoe UI'; $cell.Range.Font.Size = 9.5; $cell.Range.Font.Bold = 0; $cell.Range.Font.Color = $cPrimary
      }
      $sel.EndKey(6) | Out-Null
      $sel.TypeParagraph()
      $sel.ParagraphFormat.SpaceAfter = 6
    }
    'kpi_row' {
      $items = @($b.items)
      if ($items.Count -gt 0) {
        $tbl = $doc.Tables.Add($sel.Range, 1, $items.Count)
        $tbl.PreferredWidthType = 2
        $tbl.PreferredWidth = 100
        $tbl.Borders.Enable = 0
        for ($ki = 0; $ki -lt $items.Count; $ki++) {
          $cell = $tbl.Cell(1, $ki + 1)
          $cell.Shading.BackgroundPatternColor = $cZebra
          $cell.Borders.Item(-1).LineStyle = 1
          $cell.Borders.Item(-1).LineWidth = 18
          $cell.Borders.Item(-1).Color = $cAccent
          $cell.Borders.Item(-2).LineStyle = 1; $cell.Borders.Item(-2).Color = $cWhite; $cell.Borders.Item(-2).LineWidth = 12
          $cell.Borders.Item(-4).LineStyle = 1; $cell.Borders.Item(-4).Color = $cWhite; $cell.Borders.Item(-4).LineWidth = 12
          $cell.TopPadding = 10; $cell.BottomPadding = 10; $cell.LeftPadding = 10; $cell.RightPadding = 10
          $kLines = New-Object System.Collections.Generic.List[string]
          $kLines.Add(([string]$items[$ki].label).ToUpper())
          $kLines.Add([string]$items[$ki].value)
          if ($items[$ki].sub) { $kLines.Add([string]$items[$ki].sub) }
          $cell.Range.Text = ($kLines -join [char]13)
          $p1 = $cell.Range.Paragraphs.Item(1).Range
          $p1.Font.Name = 'Segoe UI'; $p1.Font.Size = 7.5; $p1.Font.Bold = 1; $p1.Font.Color = $cMuted
          if ($cell.Range.Paragraphs.Count -ge 2) {
            $p2 = $cell.Range.Paragraphs.Item(2).Range
            $p2.Font.Name = 'Segoe UI'; $p2.Font.Size = 18; $p2.Font.Bold = 1; $p2.Font.Color = $cPrimary
          }
          if ($items[$ki].sub -and $cell.Range.Paragraphs.Count -ge 3) {
            $p3 = $cell.Range.Paragraphs.Item(3).Range
            $p3.Font.Name = 'Segoe UI'; $p3.Font.Size = 8; $p3.Font.Bold = 0; $p3.Font.Color = $cAccent
          }
        }
        $sel.EndKey(6) | Out-Null
        $sel.TypeParagraph()
        $sel.ParagraphFormat.SpaceAfter = 8
      }
    }
    'table' {
      $headers = @($b.headers)
      $rows = @($b.rows)
      $colCount = if ($headers.Count -gt 0) { $headers.Count } elseif ($rows.Count -gt 0) { @($rows[0]).Count } else { 0 }
      $rowCount = $rows.Count + $(if ($headers.Count -gt 0) { 1 } else { 0 })
      if ($colCount -gt 0 -and $rowCount -gt 0) {
        $tbl = $doc.Tables.Add($sel.Range, $rowCount, $colCount)
        $tbl.PreferredWidthType = 2
        $tbl.PreferredWidth = 100
        $tbl.Borders.Enable = 0
        $tbl.Borders.Item(-5).LineStyle = 1; $tbl.Borders.Item(-5).Color = $cBorder; $tbl.Borders.Item(-5).LineWidth = 4
        $tbl.Borders.Item(-3).LineStyle = 1; $tbl.Borders.Item(-3).Color = $cPrimary; $tbl.Borders.Item(-3).LineWidth = 8
        $ri = 1
        if ($headers.Count -gt 0) {
          $tbl.Rows.Item(1).HeadingFormat = -1
          for ($ci = 0; $ci -lt $colCount; $ci++) {
            $cell = $tbl.Cell(1, $ci + 1)
            $cell.Shading.BackgroundPatternColor = $cPrimary
            $cell.TopPadding = 6; $cell.BottomPadding = 6; $cell.LeftPadding = 8; $cell.RightPadding = 8
            $cell.Range.Text = [string]$headers[$ci]
            $cell.Range.Font.Name = 'Segoe UI'; $cell.Range.Font.Size = 9.5; $cell.Range.Font.Bold = 1; $cell.Range.Font.Color = $cWhite
          }
          $ri = 2
        }
        for ($rIdx = 0; $rIdx -lt $rows.Count; $rIdx++) {
          $rowArr = @($rows[$rIdx])
          $bg = if ($rIdx % 2 -eq 1) { $cZebra } else { $cWhite }
          for ($ci = 0; $ci -lt $colCount; $ci++) {
            $cell = $tbl.Cell($ri + $rIdx, $ci + 1)
            $cell.Shading.BackgroundPatternColor = $bg
            $cell.TopPadding = 5; $cell.BottomPadding = 5; $cell.LeftPadding = 8; $cell.RightPadding = 8
            $val = if ($ci -lt $rowArr.Count) { [string]$rowArr[$ci] } else { '' }
            $cell.Range.Text = $val
            $cell.Range.Font.Name = 'Segoe UI'; $cell.Range.Font.Size = 9.5; $cell.Range.Font.Bold = 0; $cell.Range.Font.Color = $cText
          }
        }
        $tbl.AutoFitBehavior(2)
        $sel.EndKey(6) | Out-Null
        $sel.TypeParagraph()
        $sel.ParagraphFormat.SpaceAfter = 8
      }
    }
    'divider' {
      $sel.ParagraphFormat.Borders.Item(-3).LineStyle = 1
      $sel.ParagraphFormat.Borders.Item(-3).Color = $cBorder
      $sel.ParagraphFormat.Borders.Item(-3).LineWidth = 6
      $sel.TypeParagraph()
      $sel.ParagraphFormat.Borders.Enable = 0
    }
    'page_break' {
      $sel.InsertBreak(7)
    }
    'signature' {
      $sel.ParagraphFormat.SpaceBefore = 18
      $sel.ParagraphFormat.SpaceAfter = 2
      $sel.Font.Name = 'Segoe UI'; $sel.Font.Size = 9.5; $sel.Font.Bold = 0; $sel.Font.Color = $cMuted
      $sel.TypeText($(if ($b.label) { [string]$b.label } else { 'Authorized Signatory' }))
      $sel.TypeParagraph()
      $sel.TypeText('______________________________')
      $sel.TypeParagraph()
      $sel.Font.Size = 10.5; $sel.Font.Bold = 1; $sel.Font.Color = $cPrimary
      $sel.TypeText($(if ($b.name) { [string]$b.name } else { [string]$p.author }))
      if ($b.role) {
        $sel.TypeParagraph()
        $sel.Font.Size = 9; $sel.Font.Bold = 0; $sel.Font.Color = $cAccent
        $sel.TypeText([string]$b.role)
      }
      $sel.TypeParagraph()
    }
    default {
      if ($b.text) {
        WriteRichText $sel ([string]$b.text) 10 $cText $false
        $sel.TypeParagraph()
      }
    }
  }
}

$doc.SaveAs2([string]$p.outPath, 16)
if ($p.pdfPath) {
  $doc.ExportAsFixedFormat([string]$p.pdfPath, 17)
}
if (-not (Test-Path -LiteralPath $p.outPath)) { throw "File was not saved to $($p.outPath)" }
$sizeKB = [Math]::Round((Get-Item -LiteralPath $p.outPath).Length / 1024, 1)
if (-not $p.openAfter) {
  $doc.Close()
  $word.Quit()
} else {
  $doc.Activate()
  FocusProcess 'WINWORD'
}
Write-Output ("OK|" + $p.outPath + "|" + $sizeKB + "|" + $p.pdfPath)
`;

  const r = await runPsFile(ps, payload, 90000);
  if (r.ok && r.stdout.includes('OK|')) {
    const line = r.stdout.split(/\r?\n/).find((l) => l.startsWith('OK|')) || '';
    const [, savedPath, sizeKB, savedPdf] = line.split('|');
    return {
      ok: true,
      app: 'Word',
      path: savedPath || outPath,
      pdfPath: savedPdf || undefined,
      sizeKB: Number(sizeKB) || undefined,
      theme: theme.name,
      blocks: finalBlocks.length,
      opened: Boolean(openAfter),
      visible: true,
    };
  }
  return {
    ok: false,
    app: 'Word',
    path: outPath,
    error: r.stderr || r.stdout || 'Microsoft Word COM error (is MS Word installed?)',
  };
}

// =========================================================================
// 2. PROFESSIONAL MICROSOFT EXCEL DASHBOARD & FORMULA ENGINE (.xlsx)
// =========================================================================
async function officeExcel(args = {}) {
  const {
    filePath,
    folder = 'Desktop',
    sheetName = 'Dashboard',
    title = '',
    subtitle = '',
    rows = [],
    sheets,
    kpis = [],
    charts = [],
    columnFormats = {},
    totalsRow = false,
    theme: themeName = 'corporate',
    exportPdf = false,
    openAfter = true,
  } = args;

  const theme = getTheme(themeName, 'corporate');
  const outPath = resolveSafeOfficePath(filePath, 'ULTRON_Workbook', '.xlsx', folder);
  const pdfPath = exportPdf ? outPath.replace(/\.xlsx$/i, '.pdf') : '';

  let normalizedSheets = [];
  if (Array.isArray(sheets) && sheets.length) {
    normalizedSheets = sheets.map((s, idx) => ({
      name: String(s.name || `Sheet${idx + 1}`).replace(/[\\/?*[\]:]/g, '').slice(0, 30) || `Sheet${idx + 1}`,
      title: String(s.title || s.name || title || ''),
      subtitle: String(s.subtitle || subtitle || ''),
      kpis: Array.isArray(s.kpis) ? s.kpis : [],
      headers: Array.isArray(s.headers) ? s.headers : [],
      rows: Array.isArray(s.rows) ? s.rows : [],
      totalsRow: Boolean(s.totalsRow),
      freezeHeader: s.freezeHeader !== false,
      conditionalFormatting: Array.isArray(s.conditionalFormatting) ? s.conditionalFormatting : [],
      columnFormats: s.columnFormats || {},
      charts: Array.isArray(s.charts) ? s.charts : [],
    }));
  } else {
    const rawRows = Array.isArray(rows) ? rows : [];
    const headers = rawRows.length > 0 && Array.isArray(rawRows[0]) ? rawRows[0] : [];
    const bodyRows = rawRows.length > 1 ? rawRows.slice(1) : [];
    normalizedSheets = [{
      name: String(sheetName || 'Dashboard').replace(/[\\/?*[\]:]/g, '').slice(0, 30) || 'Dashboard',
      title: String(title || sheetName || 'ULTRON Report'),
      subtitle: String(subtitle || `Prepared by ULTRON  •  ${new Date().toLocaleDateString('en-IN')}`),
      kpis: Array.isArray(kpis) ? kpis : [],
      headers,
      rows: bodyRows,
      totalsRow: Boolean(totalsRow),
      columnFormats: columnFormats || {},
      charts: Array.isArray(charts) ? charts : [],
    }];
  }

  const payload = { outPath, pdfPath, openAfter: Boolean(openAfter), theme, sheets: normalizedSheets };

  const ps = `
param([string]$JsonPath)
$ErrorActionPreference = 'Stop'
${SHARED_PS_HELPERS}
$p = LoadPayload $JsonPath
$cPrimary = HexToRgbInt $p.theme.docPrimary
$cAccent  = HexToRgbInt $p.theme.docAccent
$cSoft    = HexToRgbInt $p.theme.docSoft
$cZebra   = HexToRgbInt $p.theme.docZebra
$cText    = HexToRgbInt $p.theme.docText
$cWhite   = HexToRgbInt '#FFFFFF'
$cMuted   = HexToRgbInt '#64748B'
$cBorder  = HexToRgbInt '#CBD5E1'

$excel = New-Object -ComObject Excel.Application
$excel.Visible = $true
$excel.DisplayAlerts = $false
try { $excel.WindowState = -4137 } catch {} # xlMaximized
FocusProcess 'EXCEL'

$wb = $excel.Workbooks.Add()
while ($wb.Worksheets.Count -gt 1) { $wb.Worksheets.Item($wb.Worksheets.Count).Delete() }

function ColLetter([int]$colNum) {
  $n = $colNum; $s = ''
  while ($n -gt 0) {
    $m = ($n - 1) % 26
    $s = [char](65 + $m) + $s
    $n = [math]::Floor(($n - $m) / 26)
  }
  return $s
}

function ApplyNumFmt($rng, [string]$fmtKey) {
  switch ($fmtKey.ToLower()) {
    'currency_inr' { $rng.NumberFormat = '₹#,##0' }
    'currency_usd' { $rng.NumberFormat = '$#,##0.00' }
    'currency'     { $rng.NumberFormat = '₹#,##0' }
    'percent'      { $rng.NumberFormat = '0.0%' }
    'decimal'      { $rng.NumberFormat = '#,##0.00' }
    'number'       { $rng.NumberFormat = '#,##0' }
    'date'         { $rng.NumberFormat = 'dd-mmm-yyyy' }
    default        { if ($fmtKey) { $rng.NumberFormat = $fmtKey } }
  }
}

for ($si = 0; $si -lt $p.sheets.Count; $si++) {
  $sh = $p.sheets[$si]
  $ws = if ($si -eq 0) { $wb.Worksheets.Item(1) } else { $wb.Worksheets.Add([System.Type]::Missing, $wb.Worksheets.Item($wb.Worksheets.Count)) }
  $ws.Name = [string]$sh.name
  $ws.Activate()
  try { $excel.ActiveWindow.DisplayGridlines = $false } catch {}
  $ws.Cells.Font.Name = 'Segoe UI'
  $ws.Cells.Font.Size = 10
  $ws.Tab.Color = if ($si -eq 0) { $cAccent } else { $cPrimary }

  $headers = @($sh.headers)
  $rows = @($sh.rows)
  $maxCols = $headers.Count
  foreach ($rw in $rows) { if (@($rw).Count -gt $maxCols) { $maxCols = @($rw).Count } }
  if ($maxCols -lt 4) { $maxCols = 4 }

  $curRow = 1

  # 1. Title Banner
  if ($sh.title) {
    $banner = $ws.Range($ws.Cells.Item($curRow, 1), $ws.Cells.Item($curRow, $maxCols))
    $banner.Merge()
    $banner.Value2 = [string]$sh.title
    $banner.Interior.Color = $cPrimary
    $banner.Font.Color = $cWhite
    $banner.Font.Size = 16
    $banner.Font.Bold = $true
    $banner.VerticalAlignment = -4108
    $banner.IndentLevel = 1
    $ws.Rows.Item($curRow).RowHeight = 36
    $curRow++

    if ($sh.subtitle) {
      $subRng = $ws.Range($ws.Cells.Item($curRow, 1), $ws.Cells.Item($curRow, $maxCols))
      $subRng.Merge()
      $subRng.Value2 = [string]$sh.subtitle
      $subRng.Interior.Color = $cSoft
      $subRng.Font.Color = $cPrimary
      $subRng.Font.Size = 9.5
      $subRng.IndentLevel = 1
      $subRng.Borders.Item(9).LineStyle = 1
      $subRng.Borders.Item(9).Weight = 3
      $subRng.Borders.Item(9).Color = $cAccent
      $ws.Rows.Item($curRow).RowHeight = 22
      $curRow++
    }
    $ws.Rows.Item($curRow).RowHeight = 10
    $curRow++
  }

  # 2. KPI Summary Cards
  $kpis = @($sh.kpis)
  if ($kpis.Count -gt 0) {
    $colSpan = [Math]::Max(1, [Math]::Floor($maxCols / $kpis.Count))
    for ($ki = 0; $ki -lt $kpis.Count; $ki++) {
      $cStart = 1 + ($ki * $colSpan)
      $cEnd = if ($ki -eq $kpis.Count - 1) { $maxCols } else { [Math]::Min($maxCols, $cStart + $colSpan - 1) }
      if ($cStart -gt $maxCols) { break }
      $lblRng = $ws.Range($ws.Cells.Item($curRow, $cStart), $ws.Cells.Item($curRow, $cEnd))
      $valRng = $ws.Range($ws.Cells.Item($curRow + 1, $cStart), $ws.Cells.Item($curRow + 1, $cEnd))
      $lblRng.Merge(); $valRng.Merge()
      $lblRng.Value2 = ([string]$kpis[$ki].label).ToUpper()
      $lblRng.Interior.Color = $cZebra; $lblRng.Font.Color = $cMuted; $lblRng.Font.Size = 8; $lblRng.Font.Bold = $true
      $lblRng.HorizontalAlignment = -4108; $lblRng.VerticalAlignment = -4108
      $lblRng.Borders.Item(8).LineStyle = 1; $lblRng.Borders.Item(8).Weight = 3; $lblRng.Borders.Item(8).Color = $cAccent

      $kv = [string]$kpis[$ki].value
      if ($kpis[$ki].formula) {
        $ws.Cells.Item($curRow + 1, $cStart).Formula = [string]$kpis[$ki].formula
      } elseif ($kv.StartsWith('=')) {
        $ws.Cells.Item($curRow + 1, $cStart).Formula = $kv
      } else {
        $ws.Cells.Item($curRow + 1, $cStart).Value2 = $kpis[$ki].value
      }
      if ($kpis[$ki].format) { ApplyNumFmt $valRng ([string]$kpis[$ki].format) }
      $valRng.Interior.Color = $cZebra; $valRng.Font.Color = $cPrimary; $valRng.Font.Size = 16; $valRng.Font.Bold = $true
      $valRng.HorizontalAlignment = -4108; $valRng.VerticalAlignment = -4108
      $valRng.Borders.Item(9).LineStyle = 1; $valRng.Borders.Item(9).Color = $cBorder
      $valRng.Borders.Item(7).LineStyle = 1; $valRng.Borders.Item(7).Color = $cWhite; $valRng.Borders.Item(7).Weight = 3
      $valRng.Borders.Item(10).LineStyle = 1; $valRng.Borders.Item(10).Color = $cWhite; $valRng.Borders.Item(10).Weight = 3
    }
    $ws.Rows.Item($curRow).RowHeight = 18
    $ws.Rows.Item($curRow + 1).RowHeight = 32
    $ws.Rows.Item($curRow + 2).RowHeight = 12
    $curRow += 3
  }

  # 3. Styled Data Table Header
  $headerRow = $curRow
  $dataCols = if ($headers.Count -gt 0) { $headers.Count } else { $maxCols }
  if ($headers.Count -gt 0) {
    for ($ci = 0; $ci -lt $headers.Count; $ci++) {
      $cell = $ws.Cells.Item($headerRow, $ci + 1)
      $cell.Value2 = [string]$headers[$ci]
      $cell.Interior.Color = $cPrimary
      $cell.Font.Color = $cWhite
      $cell.Font.Bold = $true
      $cell.Font.Size = 10
      $cell.VerticalAlignment = -4108
      $cell.HorizontalAlignment = if ($ci -eq 0) { -4131 } else { -4108 }
    }
    $ws.Rows.Item($headerRow).RowHeight = 26
    $curRow++
  }

  $dataStartRow = $curRow
  for ($ri = 0; $ri -lt $rows.Count; $ri++) {
    $rowArr = @($rows[$ri])
    $bg = if ($ri % 2 -eq 1) { $cZebra } else { $cWhite }
    for ($ci = 0; $ci -lt $rowArr.Count; $ci++) {
      $cell = $ws.Cells.Item($curRow, $ci + 1)
      $rawVal = $rowArr[$ci]
      $strVal = [string]$rawVal
      if ($strVal.StartsWith('=')) {
        $cell.Formula = $strVal
      } elseif ($rawVal -is [int] -or $rawVal -is [long] -or $rawVal -is [double] -or $rawVal -is [decimal]) {
        $cell.Value2 = [double]$rawVal
      } else {
        $num = 0.0
        if ($strVal -match '^-?\d+(\.\d+)?$' -and [double]::TryParse($strVal, [ref]$num)) {
          $cell.Value2 = $num
        } else {
          $cell.Value2 = $rawVal
        }
      }
      $cell.Interior.Color = $bg
      $cell.Font.Color = $cText
      $cell.VerticalAlignment = -4108
      $cell.Borders.Item(9).LineStyle = 1
      $cell.Borders.Item(9).Color = $cBorder
      $cell.Borders.Item(9).Weight = 1
    }
    $ws.Rows.Item($curRow).RowHeight = 21
    $curRow++
  }
  $dataEndRow = $curRow - 1

  # Auto totals row if requested
  if ($sh.totalsRow -and $dataEndRow -ge $dataStartRow -and $dataCols -ge 2) {
    $ws.Cells.Item($curRow, 1).Value2 = 'TOTAL'
    for ($ci = 1; $ci -lt $dataCols; $ci++) {
      $colL = ColLetter ($ci + 1)
      $sampleCell = $ws.Cells.Item($dataStartRow, $ci + 1).Value2
      if ($sampleCell -is [double] -or $sampleCell -is [int] -or $sampleCell -is [decimal]) {
        $ws.Cells.Item($curRow, $ci + 1).Formula = "=SUM($($colL)$($dataStartRow):$($colL)$($dataEndRow))"
      }
    }
    $totRng = $ws.Range($ws.Cells.Item($curRow, 1), $ws.Cells.Item($curRow, $dataCols))
    $totRng.Interior.Color = $cSoft
    $totRng.Font.Bold = $true
    $totRng.Font.Color = $cPrimary
    $totRng.Borders.Item(8).LineStyle = 1; $totRng.Borders.Item(8).Color = $cPrimary; $totRng.Borders.Item(8).Weight = 2
    $totRng.Borders.Item(9).LineStyle = -4119; $totRng.Borders.Item(9).Color = $cPrimary
    $ws.Rows.Item($curRow).RowHeight = 24
    $curRow++
  }

  # Apply column number formats
  if ($sh.columnFormats) {
    $props = $sh.columnFormats.PSObject.Properties
    foreach ($pr in $props) {
      $colIdx = 0
      if ([int]::TryParse($pr.Name, [ref]$colIdx) -and $colIdx -ge 1 -and $dataEndRow -ge $dataStartRow) {
        $endR = if ($sh.totalsRow) { $curRow - 1 } else { $dataEndRow }
        ApplyNumFmt ($ws.Range($ws.Cells.Item($dataStartRow, $colIdx), $ws.Cells.Item($endR, $colIdx))) ([string]$pr.Value)
      }
    }
  }

  # AutoFilter, Conditional Formatting & Freeze Panes
  if ($headers.Count -gt 0 -and $dataEndRow -ge $dataStartRow) {
    try {
      $ws.Range($ws.Cells.Item($headerRow, 1), $ws.Cells.Item($dataEndRow, $dataCols)).AutoFilter() | Out-Null
    } catch {}
    if ($sh.freezeHeader) {
      try {
        $ws.Cells.Item($dataStartRow, 1).Select() | Out-Null
        $excel.ActiveWindow.FreezePanes = $true
      } catch {}
    }
    $cfList = @($sh.conditionalFormatting)
    foreach ($cf in $cfList) {
      try {
        $cCol = if ($cf.col) { [int]$cf.col } else { 2 }
        $cfRng = $ws.Range($ws.Cells.Item($dataStartRow, $cCol), $ws.Cells.Item($dataEndRow, $cCol))
        $cType = ([string]$cf.type).ToLower()
        if ($cType -eq 'data_bar') {
          $db = $cfRng.FormatConditions.AddDatabar()
          $db.BarColor.Color = $cAccent
        } elseif ($cType -eq 'color_scale') {
          $cfRng.FormatConditions.AddColorScale(3) | Out-Null
        } elseif ($cType -eq 'variance') {
          $pos = $cfRng.FormatConditions.Add(1, 5, '0')
          $pos.Font.Color = (HexToRgbInt '#059669')
          $pos.Interior.Color = (HexToRgbInt '#ECFDF5')
          $neg = $cfRng.FormatConditions.Add(1, 6, '0')
          $neg.Font.Color = (HexToRgbInt '#DC2626')
          $neg.Interior.Color = (HexToRgbInt '#FEF2F2')
        }
      } catch {}
    }
  }

  # AutoFit columns with generous padding to prevent ### truncation
  $ws.Columns.AutoFit() | Out-Null
  for ($ci = 1; $ci -le $maxCols; $ci++) {
    $w = [double]$ws.Columns.Item($ci).ColumnWidth
    $ws.Columns.Item($ci).ColumnWidth = [Math]::Max(13, [Math]::Min(44, $w + 5))
  }

  # 4. Embedded Native Excel Charts
  $chList = @($sh.charts)
  $chartTop = [double]$ws.Rows.Item($curRow + 1).Top
  $chartLeft = 10
  for ($chi = 0; $chi -lt $chList.Count; $chi++) {
    $ch = $chList[$chi]
    if ($dataEndRow -lt $dataStartRow) { continue }
    $chType = switch (([string]$ch.type).ToLower()) {
      'bar'      { 57 }  # xlBarClustered
      'line'     { 4 }   # xlLine
      'pie'      { 5 }   # xlPie
      'doughnut' { -4120 }
      'area'     { 1 }
      default    { 51 }  # xlColumnClustered
    }
    $co = $ws.ChartObjects().Add($chartLeft, $chartTop, 420, 260)
    $chart = $co.Chart
    $chart.ChartType = $chType
    $lblCol = if ($ch.labelCol) { [int]$ch.labelCol } else { 1 }
    $valCols = if ($ch.valueCols -and @($ch.valueCols).Count -gt 0) { @($ch.valueCols) } else { @(2) }
    $firstVC = [int]$valCols[0]
    $lastVC = [int]$valCols[$valCols.Count - 1]
    if ($firstVC -eq ($lblCol + 1)) {
      $chart.SetSourceData($ws.Range($ws.Cells.Item($headerRow, $lblCol), $ws.Cells.Item($dataEndRow, $lastVC)))
    } else {
      $rngLbl = $ws.Range($ws.Cells.Item($dataStartRow, $lblCol), $ws.Cells.Item($dataEndRow, $lblCol))
      foreach ($vc in $valCols) {
        $vci = [int]$vc
        $ns = $chart.SeriesCollection().NewSeries()
        $ns.Name = [string]$ws.Cells.Item($headerRow, $vci).Value2
        $ns.XValues = $rngLbl
        $ns.Values = $ws.Range($ws.Cells.Item($dataStartRow, $vci), $ws.Cells.Item($dataEndRow, $vci))
      }
    }
    $chart.HasTitle = $true
    $chart.ChartTitle.Text = if ($ch.title) { [string]$ch.title } else { 'Overview' }
    $chart.ChartTitle.Font.Name = 'Segoe UI'; $chart.ChartTitle.Font.Size = 11; $chart.ChartTitle.Font.Bold = $true; $chart.ChartTitle.Font.Color = $cPrimary
    $chart.HasLegend = ($valCols.Count -gt 1 -or $chType -eq 5)
    try {
      $sc = $chart.SeriesCollection()
      if ($sc.Count -ge 1 -and $chType -ne 5) {
        $sc.Item(1).Format.Fill.ForeColor.RGB = $cAccent
        if ($sc.Count -ge 2) { $sc.Item(2).Format.Fill.ForeColor.RGB = $cPrimary }
      }
      if ($chType -eq 5 -or $chType -eq -4120) {
        $sc.Item(1).HasDataLabels = $true
      }
    } catch {}
    $chartLeft += 438
    if ($chi % 2 -eq 1) { $chartLeft = 10; $chartTop += 276 }
  }
}

$wb.Worksheets.Item(1).Activate()
$excel.CalculateFull()
$wb.SaveAs([string]$p.outPath, 51)
if ($p.pdfPath) {
  try {
    $wsPrint = $wb.Worksheets.Item(1)
    $wsPrint.PageSetup.Orientation = 2
    $wsPrint.PageSetup.Zoom = $false
    $wsPrint.PageSetup.FitToPagesWide = 1
    $wsPrint.PageSetup.FitToPagesTall = 1
    $wb.ExportAsFixedFormat(0, [string]$p.pdfPath)
  } catch {}
}
if (-not (Test-Path -LiteralPath $p.outPath)) { throw "File was not saved to $($p.outPath)" }
$sizeKB = [Math]::Round((Get-Item -LiteralPath $p.outPath).Length / 1024, 1)
if (-not $p.openAfter) {
  $wb.Close()
  $excel.Quit()
} else {
  FocusProcess 'EXCEL'
}
Write-Output ("OK|" + $p.outPath + "|" + $sizeKB + "|" + $p.pdfPath)
`;

  const r = await runPsFile(ps, payload, 90000);
  if (r.ok && r.stdout.includes('OK|')) {
    const line = r.stdout.split(/\r?\n/).find((l) => l.startsWith('OK|')) || '';
    const [, savedPath, sizeKB, savedPdf] = line.split('|');
    return {
      ok: true,
      app: 'Excel',
      path: savedPath || outPath,
      pdfPath: savedPdf || undefined,
      sizeKB: Number(sizeKB) || undefined,
      sheets: normalizedSheets.length,
      theme: theme.name,
      opened: Boolean(openAfter),
      visible: true,
    };
  }
  return {
    ok: false,
    app: 'Excel',
    path: outPath,
    error: r.stderr || r.stdout || 'Microsoft Excel COM error (is MS Excel installed?)',
  };
}

// =========================================================================
// 3. PROFESSIONAL MICROSOFT POWERPOINT DESIGNER (16:9 Widescreen, 10 Layouts)
// =========================================================================
async function officePowerPoint(args = {}) {
  const {
    filePath,
    folder = 'Desktop',
    deckTitle = '',
    author = 'ULTRON • Built for Fardeen',
    theme: themeName = 'midnight',
    slides = [],
    exportPdf = false,
    openAfter = true,
  } = args;

  const theme = getTheme(themeName, 'midnight');
  const outPath = resolveSafeOfficePath(filePath, 'ULTRON_Presentation', '.pptx', folder);
  const pdfPath = exportPdf ? outPath.replace(/\.pptx$/i, '.pdf') : '';

  const normalizedSlides = Array.isArray(slides) && slides.length
    ? slides.map((s, idx) => {
        const layout = s.layout || (idx === 0 ? 'title' : s.cards ? 'cards' : s.stats ? 'stats' : s.timeline ? 'timeline' : s.table ? 'table' : s.chart ? 'chart' : s.left || s.right ? 'two_column' : 'bullets');
        return { ...s, layout };
      })
    : [{ layout: 'title', title: deckTitle || 'Presentation', subtitle: 'Crafted by ULTRON' }];

  const payload = {
    outPath,
    pdfPath,
    openAfter: Boolean(openAfter),
    deckTitle: String(deckTitle || normalizedSlides[0]?.title || 'ULTRON Deck'),
    author: String(author || 'ULTRON'),
    dateStr: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    theme,
    slides: normalizedSlides,
  };

  const ps = `
param([string]$JsonPath)
$ErrorActionPreference = 'Stop'
${SHARED_PS_HELPERS}
$p = LoadPayload $JsonPath

$cBg        = HexToRgbInt $p.theme.bg
$cSurface   = HexToRgbInt $p.theme.surface
$cSurfAlt   = HexToRgbInt $p.theme.surfaceAlt
$cPrimary   = HexToRgbInt $p.theme.primary
$cAccent    = HexToRgbInt $p.theme.accent
$cAccent2   = HexToRgbInt $p.theme.accent2
$cText      = HexToRgbInt $p.theme.text
$cMuted     = HexToRgbInt $p.theme.muted
$cBorder    = HexToRgbInt $p.theme.border
$cWhite     = HexToRgbInt '#FFFFFF'
$isDark     = [bool]$p.theme.isDark

$ppt = New-Object -ComObject PowerPoint.Application
$ppt.Visible = [Microsoft.Office.Core.MsoTriState]::msoTrue
try { $ppt.WindowState = 3 } catch {} # ppWindowMaximized
FocusProcess 'POWERPNT'

$pres = $ppt.Presentations.Add()
# True 16:9 Widescreen (960 x 540 pt)
$pres.PageSetup.SlideWidth = 960
$pres.PageSetup.SlideHeight = 540
$total = $p.slides.Count

function AddRect($slide, [double]$x, [double]$y, [double]$w, [double]$h, [int]$fill, [double]$trans=0.0, [int]$shapeType=1) {
  $sh = $slide.Shapes.AddShape($shapeType, $x, $y, $w, $h)
  $sh.Fill.Solid()
  $sh.Fill.ForeColor.RGB = $fill
  if ($trans -gt 0) { $sh.Fill.Transparency = $trans }
  $sh.Line.Visible = 0
  return $sh
}

function AddCard($slide, [double]$x, [double]$y, [double]$w, [double]$h, [int]$fill, [int]$borderCol) {
  $sh = $slide.Shapes.AddShape(5, $x, $y, $w, $h) # msoShapeRoundedRectangle
  $sh.Adjustments.Item(1) = 0.04
  $sh.Fill.Solid()
  $sh.Fill.ForeColor.RGB = $fill
  $sh.Line.Visible = -1
  $sh.Line.ForeColor.RGB = $borderCol
  $sh.Line.Weight = 0.85
  return $sh
}

function AddText($slide, [double]$x, [double]$y, [double]$w, [double]$h, [string]$txt, [double]$size, [int]$color, [bool]$bold=$false, [int]$align=1, [string]$font='Segoe UI') {
  $tb = $slide.Shapes.AddTextbox(1, $x, $y, $w, $h)
  $tf = $tb.TextFrame
  $tf.WordWrap = -1
  $tf.MarginLeft = 0; $tf.MarginRight = 0; $tf.MarginTop = 0; $tf.MarginBottom = 0
  $tr = $tf.TextRange
  $tr.Text = $txt
  $tr.Font.Name = $font
  $tr.Font.Size = $size
  $tr.Font.Color.RGB = $color
  $tr.Font.Bold = if ($bold) { -1 } else { 0 }
  $tr.ParagraphFormat.Alignment = $align
  return $tb
}

function SetSlideBg($slide, [int]$bgColor) {
  $slide.FollowMasterBackground = 0
  try {
    # Subtle 2-color executive gradient background for depth (zero flat cheap look!)
    $slide.Background.Fill.TwoColorGradient(1, 1)
    $slide.Background.Fill.ForeColor.RGB = $bgColor
    $slide.Background.Fill.BackColor.RGB = $(if ($isDark) { $cSurface } else { $cSurfAlt })
  } catch {
    $slide.Background.Fill.Solid()
    $slide.Background.Fill.ForeColor.RGB = $bgColor
  }
}

function AddSlideChrome($slide, [int]$idx, [string]$kicker, [string]$title, [string]$subtitle) {
  SetSlideBg $slide $cBg
  # Top glowing accent hairline
  AddRect $slide 0 0 960 4 $cAccent | Out-Null
  AddRect $slide 0 0 260 4 $cAccent2 | Out-Null
  # Subtle corner ambient geometric art
  AddRect $slide 820 -90 220 220 $cAccent 0.92 9 | Out-Null

  if ($kicker) {
    $kp = AddCard $slide 46 28 190 21 $cSurfAlt $cAccent
    $kp.Adjustments.Item(1) = 0.45
    AddText $slide 46 31 190 16 ($kicker.ToUpper()) 8.5 $cAccent $true 2 | Out-Null
  }
  AddText $slide 46 56 868 42 $title 26 $cText $true 1 | Out-Null
  if ($subtitle) {
    AddText $slide 46 96 840 22 $subtitle 11.5 $cMuted $false 1 | Out-Null
  }
  # Thin divider under header
  $divY = if ($subtitle) { 122 } else { 104 }
  AddRect $slide 46 $divY 868 1 $cBorder | Out-Null
  AddRect $slide 46 $divY 76 2.5 $cAccent | Out-Null

  # Clean Footer
  AddRect $slide 46 502 868 0.75 $cBorder | Out-Null
  AddText $slide 46 508 500 18 ($p.deckTitle + "  •  " + $p.author) 8.5 $cMuted $false 1 | Out-Null
  $numPill = AddCard $slide 854 506 60 20 $cSurfAlt $cBorder
  $numPill.Adjustments.Item(1) = 0.45
  AddText $slide 854 509 60 15 ("$($idx.ToString('00')) / $($total.ToString('00'))") 8.5 $cAccent $true 2 | Out-Null
}

function GetBodyItems($sObj) {
  if ($sObj.bullets -and @($sObj.bullets).Count -gt 0) { return @($sObj.bullets) }
  if ($sObj.items -and @($sObj.items).Count -gt 0) { return @($sObj.items) }
  if ($sObj.body) {
    return ([string]$sObj.body -split '\r?\n' | ForEach-Object { $_.Trim() -replace '^[-*•]\s*', '' } | Where-Object { $_ -ne '' })
  }
  return @()
}

for ($i = 0; $i -lt $total; $i++) {
  $s = $p.slides[$i]
  $layout = ([string]$s.layout).ToLower()
  $slide = $pres.Slides.Add($i + 1, 12) # ppLayoutBlank
  # Subtle smooth fade transition
  try {
    $slide.SlideShowTransition.EntryEffect = 3849
    $slide.SlideShowTransition.Duration = 0.5
  } catch {}

  # Show slide LIVE while designing it!
  try { $ppt.ActiveWindow.View.GotoSlide($i + 1) } catch {}

  switch ($layout) {
    { $_ -in @('title','hero') } {
      SetSlideBg $slide $cBg
      # Dramatic architectural background shapes
      AddRect $slide 0 0 14 540 $cAccent | Out-Null
      AddRect $slide 650 -120 460 460 $cAccent 0.88 9 | Out-Null
      AddRect $slide 730 220 320 320 $cAccent2 0.88 9 | Out-Null
      # Framed accent visual panel on right
      AddCard $slide 665 110 235 320 $cSurface $cBorder | Out-Null
      AddRect $slide 685 140 60 5 $cAccent | Out-Null
      AddText $slide 685 162 195 24 'EXECUTIVE DECK' 10 $cAccent $true 1 | Out-Null
      AddText $slide 685 196 195 100 ("$($total) Slides" + [char]13 + $p.dateStr + [char]13 + $p.theme.name.ToUpper() + ' THEME') 13 $cMuted $false 1 | Out-Null
      AddRect $slide 685 330 195 1 $cBorder | Out-Null
      AddText $slide 685 352 195 40 $p.author 11 $cText $true 1 | Out-Null

      # Kicker pill
      $kicker = if ($s.kicker) { [string]$s.kicker } else { 'ULTRON PRESENTATION STUDIO' }
      $kp = AddCard $slide 68 118 250 26 $cSurfAlt $cAccent
      $kp.Adjustments.Item(1) = 0.45
      AddText $slide 68 123 250 18 ($kicker.ToUpper()) 9 $cAccent $true 2 | Out-Null

      AddText $slide 68 164 560 150 ([string]$s.title) 38 $cText $true 1 | Out-Null
      AddRect $slide 68 334 110 4 $cAccent | Out-Null
      if ($s.subtitle -or $s.body) {
        $sub = if ($s.subtitle) { [string]$s.subtitle } else { [string]$s.body }
        AddText $slide 68 356 540 80 $sub 15 $cMuted $false 1 | Out-Null
      }
      AddText $slide 68 470 500 22 ($p.author + '  •  ' + $p.dateStr) 10 $cMuted $false 1 | Out-Null
    }

    'section' {
      SetSlideBg $slide $(if ($isDark) { $cSurface } else { $cPrimary })
      AddRect $slide 0 0 960 6 $cAccent | Out-Null
      AddRect $slide -60 280 340 340 $cAccent 0.85 9 | Out-Null
      $numTxt = if ($s.number) { [string]$s.number } else { $i.ToString('00') }
      AddText $slide 80 120 260 130 $numTxt 92 $cAccent $true 1 | Out-Null
      AddRect $slide 86 260 90 5 $cAccent2 | Out-Null
      AddText $slide 80 282 780 90 ([string]$s.title) 36 $cWhite $true 1 | Out-Null
      if ($s.subtitle -or $s.body) {
        AddText $slide 80 374 700 60 ($(if ($s.subtitle) { [string]$s.subtitle } else { [string]$s.body })) 15 (HexToRgbInt '#CBD5E1') $false 1 | Out-Null
      }
    }

    'cards' {
      AddSlideChrome $slide ($i + 1) ([string]$s.kicker) ([string]$s.title) ([string]$s.subtitle)
      $cards = @($s.cards)
      if ($cards.Count -eq 0) {
        $items = GetBodyItems $s
        foreach ($it in $items) { $cards += @{ title = ($it -split ':')[0]; body = ($it -replace '^[^:]+:\s*', '') } }
      }
      $cnt = [Math]::Max(1, [Math]::Min(4, $cards.Count))
      $gap = 20
      $totalW = 868
      $cardW = ($totalW - ($gap * ($cnt - 1))) / $cnt
      $y = 152; $h = 318
      for ($ci = 0; $ci -lt $cnt; $ci++) {
        $cObj = $cards[$ci]
        $cx = 46 + ($ci * ($cardW + $gap))
        AddCard $slide $cx $y $cardW $h $cSurface $cBorder | Out-Null
        $barCol = if ($ci % 2 -eq 0) { $cAccent } else { $cAccent2 }
        AddRect $slide $cx $y $cardW 6 $barCol | Out-Null
        $badge = AddCard $slide ($cx + 20) ($y + 24) 40 28 $cSurfAlt $barCol
        $badge.Adjustments.Item(1) = 0.35
        AddText $slide ($cx + 20) ($y + 29) 40 18 (($ci + 1).ToString('00')) 12 $barCol $true 2 | Out-Null
        if ($cObj.tag) {
          AddText $slide ($cx + 70) ($y + 31) ($cardW - 86) 16 ([string]$cObj.tag).ToUpper() 8.5 $cMuted $true 1 | Out-Null
        }
        AddText $slide ($cx + 20) ($y + 68) ($cardW - 40) 56 ([string]$cObj.title) 16 $cText $true 1 | Out-Null
        AddRect $slide ($cx + 20) ($y + 128) 42 2 $barCol | Out-Null
        AddText $slide ($cx + 20) ($y + 144) ($cardW - 40) 150 ([string]$cObj.body) 11.5 $cMuted $false 1 | Out-Null
      }
    }

    'two_column' {
      AddSlideChrome $slide ($i + 1) ([string]$s.kicker) ([string]$s.title) ([string]$s.subtitle)
      $leftTitle = if ($s.leftTitle) { [string]$s.leftTitle } else { 'Column A' }
      $rightTitle = if ($s.rightTitle) { [string]$s.rightTitle } else { 'Column B' }
      $leftItems = @($s.left)
      $rightItems = @($s.right)
      foreach ($col in @(@{ x = 46; title = $leftTitle; items = $leftItems; bar = $cAccent }, @{ x = 492; title = $rightTitle; items = $rightItems; bar = $cAccent2 })) {
        AddCard $slide $col.x 150 422 322 $cSurface $cBorder | Out-Null
        AddRect $slide $col.x 150 422 6 $col.bar | Out-Null
        AddText $slide ($col.x + 22) 172 378 30 $col.title 17 $cText $true 1 | Out-Null
        AddRect $slide ($col.x + 22) 206 378 1 $cBorder | Out-Null
        $iy = 224
        foreach ($it in $col.items) {
          if ($iy -gt 440) { break }
          AddRect $slide ($col.x + 22) ($iy + 6) 8 8 $col.bar 0 9 | Out-Null
          AddText $slide ($col.x + 40) $iy 356 44 ([string]$it) 12 $cText $false 1 | Out-Null
          $iy += 48
        }
      }
    }

    'stats' {
      AddSlideChrome $slide ($i + 1) ([string]$s.kicker) ([string]$s.title) ([string]$s.subtitle)
      $stats = @($s.stats)
      $cnt = [Math]::Max(1, [Math]::Min(4, $stats.Count))
      $gap = 20
      $cardW = (868 - ($gap * ($cnt - 1))) / $cnt
      for ($si = 0; $si -lt $cnt; $si++) {
        $st = $stats[$si]
        $cx = 46 + ($si * ($cardW + $gap))
        AddCard $slide $cx 162 $cardW 200 $cSurface $cBorder | Out-Null
        $barCol = if ($si % 2 -eq 0) { $cAccent } else { $cAccent2 }
        AddRect $slide $cx 162 $cardW 6 $barCol | Out-Null
        AddText $slide ($cx + 18) 186 ($cardW - 36) 20 ([string]$st.label).ToUpper() 9.5 $cMuted $true 2 | Out-Null
        AddText $slide ($cx + 18) 218 ($cardW - 36) 66 ([string]$st.value) 38 $barCol $true 2 | Out-Null
        if ($st.sub) {
          AddText $slide ($cx + 18) 294 ($cardW - 36) 44 ([string]$st.sub) 11 $cText $false 2 | Out-Null
        }
      }
      if ($s.takeaway -or $s.body) {
        AddCard $slide 46 392 868 78 $cSurfAlt $cAccent | Out-Null
        AddRect $slide 46 392 8 78 $cAccent | Out-Null
        AddText $slide 74 406 814 52 ([string]$(if ($s.takeaway) { $s.takeaway } else { $s.body })) 13 $cText $false 1 | Out-Null
      }
    }

    'timeline' {
      AddSlideChrome $slide ($i + 1) ([string]$s.kicker) ([string]$s.title) ([string]$s.subtitle)
      $steps = @($s.timeline)
      $cnt = [Math]::Max(1, [Math]::Min(5, $steps.Count))
      # Connecting horizontal line
      AddRect $slide 80 232 800 4 $cBorder | Out-Null
      AddRect $slide 80 232 420 4 $cAccent | Out-Null
      $colW = 868 / $cnt
      for ($ti = 0; $ti -lt $cnt; $ti++) {
        $st = $steps[$ti]
        $cx = 46 + ($ti * $colW)
        $dotCol = if ($ti % 2 -eq 0) { $cAccent } else { $cAccent2 }
        $midX = $cx + ($colW / 2) - 22
        $node = AddRect $slide $midX 212 44 44 $dotCol 0 9
        AddText $slide $midX 223 44 22 (($ti + 1).ToString('00')) 13 $(if ($isDark) { $cBg } else { $cWhite }) $true 2 | Out-Null
        if ($st.date -or $st.phase) {
          AddText $slide ($cx + 8) 174 ($colW - 16) 24 ([string]$(if ($st.phase) { $st.phase } else { $st.date })).ToUpper() 10 $dotCol $true 2 | Out-Null
        }
        AddCard $slide ($cx + 8) 278 ($colW - 16) 190 $cSurface $cBorder | Out-Null
        AddText $slide ($cx + 20) 296 ($colW - 40) 42 ([string]$st.title) 14 $cText $true 2 | Out-Null
        AddText $slide ($cx + 20) 346 ($colW - 40) 108 ([string]$st.body) 10.5 $cMuted $false 2 | Out-Null
      }
    }

    'table' {
      AddSlideChrome $slide ($i + 1) ([string]$s.kicker) ([string]$s.title) ([string]$s.subtitle)
      $hdrs = @($s.table.headers)
      $rows = @($s.table.rows)
      $cc = $hdrs.Count
      $rc = $rows.Count + 1
      if ($cc -gt 0 -and $rc -gt 1) {
        $tShape = $slide.Shapes.AddTable($rc, $cc, 46, 152, 868, [Math]::Min(320, $rc * 46))
        $tbl = $tShape.Table
        for ($ci = 0; $ci -lt $cc; $ci++) {
          $cell = $tbl.Cell(1, $ci + 1)
          $cell.Shape.Fill.Solid(); $cell.Shape.Fill.ForeColor.RGB = $cAccent
          $tr = $cell.Shape.TextFrame.TextRange
          $tr.Text = [string]$hdrs[$ci]
          $tr.Font.Name = 'Segoe UI'; $tr.Font.Size = 11.5; $tr.Font.Bold = -1
          $tr.Font.Color.RGB = if ($isDark) { $cBg } else { $cWhite }
        }
        for ($ri = 0; $ri -lt $rows.Count; $ri++) {
          $rowArr = @($rows[$ri])
          $bg = if ($ri % 2 -eq 1) { $cSurfAlt } else { $cSurface }
          for ($ci = 0; $ci -lt $cc; $ci++) {
            $cell = $tbl.Cell($ri + 2, $ci + 1)
            $cell.Shape.Fill.Solid(); $cell.Shape.Fill.ForeColor.RGB = $bg
            $tr = $cell.Shape.TextFrame.TextRange
            $tr.Text = if ($ci -lt $rowArr.Count) { [string]$rowArr[$ci] } else { '' }
            $tr.Font.Name = 'Segoe UI'; $tr.Font.Size = 11; $tr.Font.Color.RGB = $cText
          }
        }
      }
    }

    'chart' {
      # Ultra-fast native PowerPoint VECTOR chart (zero blocking Excel popup, 100% theme-matched!)
      AddSlideChrome $slide ($i + 1) ([string]$s.kicker) ([string]$s.title) ([string]$s.subtitle)
      $ch = $s.chart
      $labels = @($ch.labels)
      $values = @($ch.values | ForEach-Object { [double]$_ })
      $chartKind = ([string]$ch.type).ToLower()
      $hasAside = [bool]($s.takeaway -or $s.body -or $s.bullets)
      $panelW = if ($hasAside) { 548 } else { 868 }
      AddCard $slide 46 148 $panelW 324 $cSurface $cBorder | Out-Null
      if ($ch.seriesName) {
        AddText $slide 70 164 ($panelW - 48) 20 ([string]$ch.seriesName).ToUpper() 10 $cMuted $true 1 | Out-Null
      }
      if ($labels.Count -gt 0 -and $values.Count -gt 0) {
        $maxVal = ($values | Measure-Object -Maximum).Maximum
        if ($maxVal -le 0) { $maxVal = 1 }
        $cnt = [Math]::Min($labels.Count, $values.Count)

        if ($chartKind -eq 'bar' -or $chartKind -eq 'pie') {
          $sumVal = ($values | Measure-Object -Sum).Sum
          if ($sumVal -le 0) { $sumVal = 1 }
          $rowH = [Math]::Min(44, [Math]::Floor(246 / [Math]::Max(1, $cnt)))
          $by = 198
          $barMaxW = $panelW - 210
          for ($k = 0; $k -lt $cnt; $k++) {
            $val = $values[$k]
            $pct = if ($chartKind -eq 'pie') { [Math]::Round(($val / $sumVal) * 100) } else { [Math]::Round(($val / $maxVal) * 100) }
            $bw = [Math]::Max(10, ($val / $maxVal) * $barMaxW)
            $bCol = if ($k % 2 -eq 0) { $cAccent } else { $cAccent2 }
            AddText $slide 68 ($by + 4) 110 22 ([string]$labels[$k]) 10.5 $cText $true 1 | Out-Null
            AddCard $slide 182 ($by + 5) $barMaxW 20 $cSurfAlt $cBorder | Out-Null
            AddRect $slide 182 ($by + 5) $bw 20 $bCol | Out-Null
            $lblTxt = if ($chartKind -eq 'pie') { "$val ($pct%)" } else { "$val" }
            AddText $slide ($panelW - 14) ($by + 4) 56 22 $lblTxt 10 $bCol $true 1 | Out-Null
            $by += $rowH
          }
        } else {
          # Column / Line modern vector chart
          $plotX = 76; $plotY = 200; $plotW = $panelW - 60; $plotH = 216
          # Subtle horizontal gridlines
          for ($g = 0; $g -le 3; $g++) {
            $gy = $plotY + ($g * ($plotH / 3))
            AddRect $slide $plotX $gy $plotW 0.75 $cBorder | Out-Null
          }
          $slotW = $plotW / [Math]::Max(1, $cnt)
          $barW = [Math]::Min(62, $slotW * 0.54)
          for ($k = 0; $k -lt $cnt; $k++) {
            $val = $values[$k]
            $bh = [Math]::Max(8, ($val / $maxVal) * ($plotH - 14))
            $bx = $plotX + ($k * $slotW) + (($slotW - $barW) / 2)
            $by = $plotY + $plotH - $bh
            $bCol = if ($k % 2 -eq 0) { $cAccent } else { $cAccent2 }
            if ($chartKind -eq 'line') {
              AddRect $slide ($bx + ($barW / 2) - 8) ($by - 8) 16 16 $bCol 0 9 | Out-Null
              AddRect $slide ($bx + ($barW / 2) - 1) $by 2 $bh $cBorder | Out-Null
            } else {
              AddRect $slide $bx $by $barW $bh $bCol | Out-Null
              AddRect $slide $bx $by $barW 3 $cWhite 0.35 | Out-Null
            }
            AddText $slide ($bx - 8) ($by - 20) ($barW + 16) 18 ([string]$val) 10.5 $cText $true 2 | Out-Null
            AddText $slide ($plotX + ($k * $slotW)) ($plotY + $plotH + 10) $slotW 26 ([string]$labels[$k]) 10 $cMuted $true 2 | Out-Null
          }
        }
      }

      if ($hasAside) {
        AddCard $slide 616 150 298 322 $cSurface $cBorder | Out-Null
        AddRect $slide 616 150 298 6 $cAccent | Out-Null
        AddText $slide 638 176 254 26 'KEY INSIGHTS' 11 $cAccent $true 1 | Out-Null
        $items = GetBodyItems $s
        if ($items.Count -gt 0) {
          $iy = 216
          foreach ($it in $items) {
            if ($iy -gt 430) { break }
            AddText $slide 638 $iy 254 58 ('▪  ' + [string]$it) 11.5 $cText $false 1 | Out-Null
            $iy += 62
          }
        } elseif ($s.takeaway) {
          AddText $slide 638 216 254 220 ([string]$s.takeaway) 12.5 $cText $false 1 | Out-Null
        }
      }
    }

    'closing' {
      SetSlideBg $slide $cBg
      AddRect $slide 0 0 960 6 $cAccent | Out-Null
      AddRect $slide -80 -80 340 340 $cAccent 0.88 9 | Out-Null
      AddRect $slide 720 300 340 340 $cAccent2 0.88 9 | Out-Null
      AddText $slide 120 170 720 80 ([string]$s.title) 42 $cText $true 2 | Out-Null
      AddRect $slide 415 262 130 4 $cAccent | Out-Null
      if ($s.subtitle -or $s.body) {
        AddText $slide 160 288 640 70 ($(if ($s.subtitle) { [string]$s.subtitle } else { [string]$s.body })) 16 $cMuted $false 2 | Out-Null
      }
      $cta = AddCard $slide 330 388 300 44 $cAccent $cAccent
      $cta.Adjustments.Item(1) = 0.45
      AddText $slide 330 400 300 24 ([string]$(if ($s.cta) { $s.cta } else { $p.author })) 12 $(if ($isDark) { $cBg } else { $cWhite }) $true 2 | Out-Null
    }

    'agenda' {
      AddSlideChrome $slide ($i + 1) ([string]$(if ($s.kicker) { $s.kicker } else { 'AGENDA' })) ([string]$s.title) ([string]$s.subtitle)
      $items = GetBodyItems $s
      $cnt = [Math]::Max(1, [Math]::Min(6, $items.Count))
      $rowH = [Math]::Min(54, [Math]::Floor(320 / $cnt) - 6)
      $ay = 148
      for ($ai = 0; $ai -lt $cnt; $ai++) {
        $col = if ($ai % 2 -eq 0) { $cAccent } else { $cAccent2 }
        $numBox = AddCard $slide 46 $ay 58 $rowH $col $col
        $numBox.Adjustments.Item(1) = 0.2
        AddText $slide 46 ($ay + ($rowH / 2) - 11) 58 22 (($ai + 1).ToString('00')) 15 $(if ($isDark) { $cBg } else { $cWhite }) $true 2 | Out-Null
        AddCard $slide 116 $ay 798 $rowH $cSurface $cBorder | Out-Null
        AddText $slide 138 ($ay + ($rowH / 2) - 10) 756 24 ([string]$items[$ai]) 13.5 $cText $true 1 | Out-Null
        $ay += $rowH + 8
      }
    }

    'swot' {
      AddSlideChrome $slide ($i + 1) ([string]$(if ($s.kicker) { $s.kicker } else { 'STRATEGIC MATRIX' })) ([string]$s.title) ([string]$s.subtitle)
      $sw = $s.swot
      $quads = @(
        @{ x = 46;  y = 144; label = 'STRENGTHS';     col = (HexToRgbInt '#10B981'); items = @($sw.strengths) },
        @{ x = 492; y = 144; label = 'WEAKNESSES';    col = (HexToRgbInt '#F59E0B'); items = @($sw.weaknesses) },
        @{ x = 46;  y = 318; label = 'OPPORTUNITIES'; col = $cAccent;                items = @($sw.opportunities) },
        @{ x = 492; y = 318; label = 'THREATS';       col = (HexToRgbInt '#EF4444'); items = @($sw.threats) }
      )
      foreach ($q in $quads) {
        AddCard $slide $q.x $q.y 422 158 $cSurface $cBorder | Out-Null
        AddRect $slide $q.x $q.y 422 5 $q.col | Out-Null
        AddText $slide ($q.x + 18) ($q.y + 14) 380 20 $q.label 10.5 $q.col $true 1 | Out-Null
        $iy = $q.y + 40
        foreach ($it in $q.items) {
          if ($iy -gt ($q.y + 136)) { break }
          AddText $slide ($q.x + 18) $iy 384 26 ('▪  ' + [string]$it) 10.5 $cText $false 1 | Out-Null
          $iy += 28
        }
      }
    }

    'funnel' {
      AddSlideChrome $slide ($i + 1) ([string]$(if ($s.kicker) { $s.kicker } else { 'PROCESS FUNNEL' })) ([string]$s.title) ([string]$s.subtitle)
      $stages = @($s.funnel)
      $cnt = [Math]::Max(1, [Math]::Min(5, $stages.Count))
      $fh = [Math]::Min(58, [Math]::Floor(316 / $cnt) - 6)
      $fy = 152
      for ($fi = 0; $fi -lt $cnt; $fi++) {
        $st = $stages[$fi]
        $fw = 820 - ($fi * 105)
        if ($fw -lt 320) { $fw = 320 }
        $fx = (960 - $fw) / 2
        $fCol = if ($fi % 2 -eq 0) { $cAccent } else { $cAccent2 }
        $bar = AddCard $slide $fx $fy $fw $fh $cSurface $fCol
        $bar.Adjustments.Item(1) = 0.25
        AddRect $slide $fx $fy 10 $fh $fCol | Out-Null
        $lbl = if ($st.value) { ([string]$st.label) + '  —  ' + ([string]$st.value) } else { [string]$st.label }
        AddText $slide ($fx + 22) ($fy + ($fh / 2) - 11) ($fw - 40) 24 $lbl 13 $cText $true 2 | Out-Null
        $fy += $fh + 9
      }
    }

    'quote' {
      SetSlideBg $slide $cBg
      AddRect $slide 0 0 10 540 $cAccent | Out-Null
      AddRect $slide 700 -80 380 380 $cAccent 0.90 9 | Out-Null
      AddText $slide 90 96 140 120 '"' 120 $cAccent $true 1 | Out-Null
      AddText $slide 110 185 740 180 ([string]$(if ($s.quote) { $s.quote } else { $s.title })) 28 $cText $true 1 | Out-Null
      AddRect $slide 110 386 100 4 $cAccent | Out-Null
      if ($s.author -or $s.subtitle) {
        AddText $slide 110 406 600 32 ($(if ($s.author) { '— ' + [string]$s.author } else { [string]$s.subtitle })) 14 $cMuted $false 1 | Out-Null
      }
    }

    'big_number' {
      SetSlideBg $slide $cBg
      AddRect $slide 0 0 960 5 $cAccent | Out-Null
      AddRect $slide 260 60 440 440 $cAccent 0.93 9 | Out-Null
      if ($s.kicker) {
        AddText $slide 120 88 720 24 ([string]$s.kicker).ToUpper() 11 $cAccent $true 2 | Out-Null
      }
      AddText $slide 80 128 800 150 ([string]$(if ($s.value) { $s.value } else { '10x' })) 108 $cAccent $true 2 | Out-Null
      AddText $slide 120 296 720 56 ([string]$s.title) 26 $cText $true 2 | Out-Null
      if ($s.subtitle -or $s.body) {
        AddText $slide 180 364 600 72 ($(if ($s.subtitle) { [string]$s.subtitle } else { [string]$s.body })) 14.5 $cMuted $false 2 | Out-Null
      }
    }

    'comparison_matrix' {
      AddSlideChrome $slide ($i + 1) ([string]$(if ($s.kicker) { $s.kicker } else { 'COMPARISON' })) ([string]$s.title) ([string]$s.subtitle)
      $hdrs = @($s.table.headers)
      $rows = @($s.table.rows)
      $cc = $hdrs.Count; $rc = $rows.Count + 1
      if ($cc -gt 0 -and $rc -gt 1) {
        $tShape = $slide.Shapes.AddTable($rc, $cc, 46, 150, 868, [Math]::Min(326, $rc * 48))
        $tbl = $tShape.Table
        for ($ci = 0; $ci -lt $cc; $ci++) {
          $cell = $tbl.Cell(1, $ci + 1)
          $cell.Shape.Fill.Solid()
          $cell.Shape.Fill.ForeColor.RGB = if ($ci -eq ($cc - 1)) { $cAccent } else { $cPrimary }
          $tr = $cell.Shape.TextFrame.TextRange
          $tr.Text = [string]$hdrs[$ci]
          $tr.Font.Name = 'Segoe UI'; $tr.Font.Size = 11.5; $tr.Font.Bold = -1
          $tr.Font.Color.RGB = if ($ci -eq ($cc - 1) -and $isDark) { $cBg } else { $cWhite }
        }
        for ($ri = 0; $ri -lt $rows.Count; $ri++) {
          $rowArr = @($rows[$ri])
          $bg = if ($ri % 2 -eq 1) { $cSurfAlt } else { $cSurface }
          for ($ci = 0; $ci -lt $cc; $ci++) {
            $cell = $tbl.Cell($ri + 2, $ci + 1)
            $cell.Shape.Fill.Solid(); $cell.Shape.Fill.ForeColor.RGB = $bg
            $tr = $cell.Shape.TextFrame.TextRange
            $tr.Text = if ($ci -lt $rowArr.Count) { [string]$rowArr[$ci] } else { '' }
            $tr.Font.Name = 'Segoe UI'; $tr.Font.Size = 11; $tr.Font.Bold = if ($ci -eq 0) { -1 } else { 0 }
            $tr.Font.Color.RGB = if ($ci -eq ($cc - 1)) { $cAccent } else { $cText }
          }
        }
      }
    }

    default {
      # Upgraded modern bullets layout (rounded visual row cards + optional takeaway sidebar!)
      AddSlideChrome $slide ($i + 1) ([string]$s.kicker) ([string]$s.title) ([string]$s.subtitle)
      $items = GetBodyItems $s
      $hasAside = [bool]$s.takeaway
      $listW = if ($hasAside) { 576 } else { 868 }
      $rowH = [Math]::Max(46, [Math]::Min(64, [Math]::Floor(318 / [Math]::Max(1, $items.Count)) - 10))
      $ry = 148
      for ($bi = 0; $bi -lt $items.Count; $bi++) {
        if ($ry + $rowH -gt 488) { break }
        AddCard $slide 46 $ry $listW $rowH $cSurface $cBorder | Out-Null
        $bCol = if ($bi % 2 -eq 0) { $cAccent } else { $cAccent2 }
        AddRect $slide 46 $ry 7 $rowH $bCol | Out-Null
        AddText $slide 68 ($ry + ($rowH / 2) - 11) 30 22 (($bi + 1).ToString('00')) 12 $bCol $true 1 | Out-Null
        AddText $slide 102 ($ry + 10) ($listW - 72) ($rowH - 18) ([string]$items[$bi]) 12.5 $cText $false 1 | Out-Null
        $ry += $rowH + 10
      }
      if ($hasAside) {
        AddCard $slide 646 148 268 322 $cSurfAlt $cAccent | Out-Null
        AddRect $slide 646 148 268 6 $cAccent | Out-Null
        AddText $slide 668 176 224 22 'KEY TAKEAWAY' 10 $cAccent $true 1 | Out-Null
        AddText $slide 668 208 224 236 ([string]$s.takeaway) 14 $cText $true 1 | Out-Null
      }
    }
  }

  # Add speaker notes if supplied
  if ($s.notes) {
    try {
      $slide.NotesPage.Shapes.Placeholders.Item(2).TextFrame.TextRange.Text = [string]$s.notes
    } catch {}
  }
}

try { $ppt.ActiveWindow.View.GotoSlide(1) } catch {}
$pres.SaveAs([string]$p.outPath, 24)
if ($p.pdfPath) {
  $pres.SaveAs([string]$p.pdfPath, 32)
}
if (-not (Test-Path -LiteralPath $p.outPath)) { throw "File was not saved to $($p.outPath)" }
$sizeKB = [Math]::Round((Get-Item -LiteralPath $p.outPath).Length / 1024, 1)
if (-not $p.openAfter) {
  $pres.Close()
  $ppt.Quit()
} else {
  FocusProcess 'POWERPNT'
}
Write-Output ("OK|" + $p.outPath + "|" + $sizeKB + "|" + $p.pdfPath)
`;

  const r = await runPsFile(ps, payload, 120000);
  if (r.ok && r.stdout.includes('OK|')) {
    const line = r.stdout.split(/\r?\n/).find((l) => l.startsWith('OK|')) || '';
    const [, savedPath, sizeKB, savedPdf] = line.split('|');
    return {
      ok: true,
      app: 'PowerPoint',
      path: savedPath || outPath,
      pdfPath: savedPdf || undefined,
      sizeKB: Number(sizeKB) || undefined,
      slideCount: normalizedSlides.length,
      theme: theme.name,
      opened: Boolean(openAfter),
      visible: true,
    };
  }
  return {
    ok: false,
    app: 'PowerPoint',
    path: outPath,
    error: r.stderr || r.stdout || 'Microsoft PowerPoint COM error (is MS PowerPoint installed?)',
  };
}

// =========================================================================
// 4. MICROSOFT OUTLOOK DESKTOP COM (Mail & Calendar — zero API key needed!)
// =========================================================================
async function officeOutlook(args = {}) {
  const {
    action = 'list_inbox',
    to = '',
    subject = '',
    body = '',
    start = '',
    durationMin = 30,
    location = '',
    limit = 8,
  } = args;
  const payload = { action: String(action || 'list_inbox').toLowerCase(), to, subject, body, start, durationMin: Number(durationMin) || 30, location, limit: Math.min(20, Number(limit) || 8) };
  const ps = `
param([string]$JsonPath)
$ErrorActionPreference = 'Stop'
${SHARED_PS_HELPERS}
$p = LoadPayload $JsonPath
$ol = New-Object -ComObject Outlook.Application
$ns = $ol.GetNamespace('MAPI')
switch ($p.action) {
  'list_inbox' {
    $inbox = $ns.GetDefaultFolder(6)
    $items = $inbox.Items
    $items.Sort('[ReceivedTime]', $true)
    $out = @()
    $cnt = 0
    foreach ($it in $items) {
      if ($cnt -ge $p.limit) { break }
      try {
        $out += @{ subject = [string]$it.Subject; from = [string]$it.SenderName; received = [string]$it.ReceivedTime; unread = [bool]$it.UnRead }
        $cnt++
      } catch {}
    }
    Write-Output ('OK|' + ($out | ConvertTo-Json -Compress))
  }
  'draft_email' {
    $mail = $ol.CreateItem(0)
    $mail.To = [string]$p.to
    $mail.Subject = [string]$p.subject
    $mail.Body = [string]$p.body
    $mail.Display($false)
    FocusProcess 'OUTLOOK'
    Write-Output 'OK|{"drafted":true}'
  }
  'send_email' {
    $mail = $ol.CreateItem(0)
    $mail.To = [string]$p.to
    $mail.Subject = [string]$p.subject
    $mail.Body = [string]$p.body
    $mail.Send()
    Write-Output 'OK|{"sent":true}'
  }
  'create_event' {
    $appt = $ol.CreateItem(1)
    $appt.Subject = [string]$p.subject
    $appt.Body = [string]$p.body
    $appt.Location = [string]$p.location
    if ($p.start) { $appt.Start = [datetime]$p.start } else { $appt.Start = (Get-Date).AddHours(1) }
    $appt.Duration = [int]$p.durationMin
    $appt.Save()
    Write-Output ('OK|' + (@{ created = $true; subject = [string]$appt.Subject; start = [string]$appt.Start } | ConvertTo-Json -Compress))
  }
  'list_events' {
    $cal = $ns.GetDefaultFolder(9)
    $items = $cal.Items
    $items.IncludeRecurrences = $true
    $items.Sort('[Start]')
    $now = Get-Date
    $out = @()
    foreach ($it in $items) {
      if ($out.Count -ge $p.limit) { break }
      try {
        if ($it.Start -ge $now) {
          $out += @{ subject = [string]$it.Subject; start = [string]$it.Start; location = [string]$it.Location }
        }
      } catch {}
    }
    Write-Output ('OK|' + ($out | ConvertTo-Json -Compress))
  }
  default { throw "Unknown Outlook action: $($p.action)" }
}
`;
  const r = await runPsFile(ps, payload, 35000);
  if (r.ok && r.stdout.includes('OK|')) {
    const rawJson = r.stdout.split('OK|').slice(1).join('OK|').trim();
    try { return { ok: true, app: 'Outlook', action: payload.action, data: JSON.parse(rawJson) }; }
    catch { return { ok: true, app: 'Outlook', action: payload.action, raw: rawJson }; }
  }
  return { ok: false, app: 'Outlook', error: r.stderr || r.stdout || 'Outlook COM unavailable (is desktop Outlook signed in?)' };
}

// =========================================================================
// 5. TRUE IN-PLACE MS OFFICE EDITING (GetActiveObject -> Edit -> .Save()!)
//    NEVER rebuilds the file from scratch or creates duplicate copies!
// =========================================================================
const EDIT_ATTACH_HELPERS = `
function FindLocalDoc([string]$nameOrPath, [string]$ext) {
  if (-not $nameOrPath) { return '' }
  if (Test-Path -LiteralPath $nameOrPath) { return $nameOrPath }
  $homeDir = [Environment]::GetFolderPath('UserProfile')
  $dirs = @((Join-Path $homeDir 'Desktop'), (Join-Path $homeDir 'Documents'), (Join-Path $homeDir 'Downloads'))
  $clean = [System.IO.Path]::GetFileName($nameOrPath)
  if (-not $clean.ToLower().EndsWith($ext.ToLower())) { $cleanWithExt = $clean + $ext } else { $cleanWithExt = $clean }
  foreach ($d in $dirs) {
    $cand = Join-Path $d $cleanWithExt
    if (Test-Path -LiteralPath $cand) { return $cand }
  }
  # Fuzzy partial filename match across Desktop/Documents/Downloads
  $base = [System.IO.Path]::GetFileNameWithoutExtension($clean)
  foreach ($d in $dirs) {
    $m = Get-ChildItem -Path $d -Filter "*$base*$ext" -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($m) { return $m.FullName }
  }
  return ''
}

function LatestDesktopDoc([string]$ext) {
  $desk = [Environment]::GetFolderPath('Desktop')
  $m = Get-ChildItem -Path $desk -Filter "*$ext" -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if ($m) { return $m.FullName }
  return ''
}

function GetOrOpenWord([string]$filePath) {
  $app = $null
  try { $app = [Runtime.InteropServices.Marshal]::GetActiveObject('Word.Application') } catch {}
  if (-not $app) {
    $app = New-Object -ComObject Word.Application
    $app.Visible = $true
  }
  $doc = $null
  $found = FindLocalDoc $filePath '.docx'
  if ($found) {
    $normTarget = [System.IO.Path]::GetFullPath($found).ToLower()
    foreach ($d in $app.Documents) {
      try { if ([System.IO.Path]::GetFullPath($d.FullName).ToLower() -eq $normTarget) { $doc = $d; break } } catch {}
    }
    if (-not $doc) { $doc = $app.Documents.Open($found) }
  }
  if (-not $doc -and $app.Documents.Count -gt 0) { $doc = $app.ActiveDocument }
  if (-not $doc -and -not $filePath) {
    $latest = LatestDesktopDoc '.docx'
    if ($latest) { $doc = $app.Documents.Open($latest) }
  }
  if (-not $doc) { throw 'No open or matching Word document found to edit.' }
  $doc.Activate(); $app.Visible = $true
  return @{ app = $app; doc = $doc }
}

function GetOrOpenExcel([string]$filePath) {
  $app = $null
  try { $app = [Runtime.InteropServices.Marshal]::GetActiveObject('Excel.Application') } catch {}
  if (-not $app) {
    $app = New-Object -ComObject Excel.Application
    $app.Visible = $true
  }
  $wb = $null
  $found = FindLocalDoc $filePath '.xlsx'
  if ($found) {
    $normTarget = [System.IO.Path]::GetFullPath($found).ToLower()
    foreach ($w in $app.Workbooks) {
      try { if ([System.IO.Path]::GetFullPath($w.FullName).ToLower() -eq $normTarget) { $wb = $w; break } } catch {}
    }
    if (-not $wb) { $wb = $app.Workbooks.Open($found) }
  }
  if (-not $wb -and $app.Workbooks.Count -gt 0) { $wb = $app.ActiveWorkbook }
  if (-not $wb -and -not $filePath) {
    $latest = LatestDesktopDoc '.xlsx'
    if ($latest) { $wb = $app.Workbooks.Open($latest) }
  }
  if (-not $wb) { throw 'No open or matching Excel workbook found to edit.' }
  $wb.Activate(); $app.Visible = $true
  return @{ app = $app; wb = $wb }
}

function GetOrOpenPpt([string]$filePath) {
  $app = $null
  try { $app = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application') } catch {}
  if (-not $app) {
    $app = New-Object -ComObject PowerPoint.Application
    $app.Visible = [Microsoft.Office.Core.MsoTriState]::msoTrue
  }
  $pres = $null
  $found = FindLocalDoc $filePath '.pptx'
  if ($found) {
    $normTarget = [System.IO.Path]::GetFullPath($found).ToLower()
    foreach ($pr in $app.Presentations) {
      try { if ([System.IO.Path]::GetFullPath($pr.FullName).ToLower() -eq $normTarget) { $pres = $pr; break } } catch {}
    }
    if (-not $pres) { $pres = $app.Presentations.Open($found) }
  }
  if (-not $pres -and $app.Presentations.Count -gt 0) { $pres = $app.ActivePresentation }
  if (-not $pres -and -not $filePath) {
    $latest = LatestDesktopDoc '.pptx'
    if ($latest) { $pres = $app.Presentations.Open($latest) }
  }
  if (-not $pres) { throw 'No open or matching PowerPoint presentation found to edit.' }
  return @{ app = $app; pres = $pres }
}

function RetryCom([scriptblock]$block) {
  for ($try = 0; $try -lt 4; $try++) {
    try { return & $block } catch {
      if ($try -eq 3) { throw }
      Start-Sleep -Milliseconds 300
    }
  }
}
`;

async function officeEditWord(args = {}) {
  const { action = 'get_text', filePath = '', find = '', replace = '', paragraphIndex = 0, text = '', pdfPath = '' } = args;
  const resolved = filePath ? (path.isAbsolute(filePath) ? filePath : path.join(os.homedir(), 'Desktop', filePath)) : '';
  const payload = { action: String(action).toLowerCase(), filePath: resolved, find: String(find), replace: String(replace), paragraphIndex: Number(paragraphIndex) || 0, text: String(text), pdfPath: String(pdfPath) };
  const ps = `
param([string]$JsonPath)
$ErrorActionPreference = 'Stop'
${SHARED_PS_HELPERS}
${EDIT_ATTACH_HELPERS}
$p = LoadPayload $JsonPath
$ctx = RetryCom { GetOrOpenWord $p.filePath }
$word = $ctx.app; $doc = $ctx.doc
$docPath = try { [string]$doc.FullName } catch { '' }
switch ($p.action) {
  'get_text' {
    $t = [string]$doc.Content.Text
    if ($t.Length -gt 8000) { $t = $t.Substring(0, 8000) }
    Write-Output ('OK|' + (@{ path = $docPath; paragraphs = $doc.Paragraphs.Count; text = $t } | ConvertTo-Json -Compress))
  }
  'find_replace' {
    if (-not $p.find) { throw 'find text required' }
    $rng = $doc.Content
    $rng.Find.ClearFormatting(); $rng.Find.Replacement.ClearFormatting()
    $ok = $rng.Find.Execute([string]$p.find, $false, $false, $false, $false, $false, $true, 1, $false, [string]$p.replace, 2)
    if ($doc.Path) { $doc.Save() }
    FocusProcess 'WINWORD'
    Write-Output ('OK|' + (@{ path = $docPath; replaced = [bool]$ok; saved = [bool]$doc.Path } | ConvertTo-Json -Compress))
  }
  'update_paragraph' {
    $idx = [int]$p.paragraphIndex
    if ($idx -lt 1 -or $idx -gt $doc.Paragraphs.Count) { throw "Paragraph $idx out of range (1..$($doc.Paragraphs.Count))" }
    $pr = $doc.Paragraphs.Item($idx).Range
    $pr.Text = [string]$p.text + [char]13
    if ($doc.Path) { $doc.Save() }
    FocusProcess 'WINWORD'
    Write-Output ('OK|' + (@{ path = $docPath; updatedParagraph = $idx; saved = [bool]$doc.Path } | ConvertTo-Json -Compress))
  }
  'append_text' {
    $sel = $word.Selection
    $sel.EndKey(6) | Out-Null
    $sel.TypeParagraph()
    $sel.Font.Name = 'Segoe UI'; $sel.Font.Size = 10.5; $sel.Font.Bold = 0
    $sel.TypeText([string]$p.text)
    if ($doc.Path) { $doc.Save() }
    FocusProcess 'WINWORD'
    Write-Output ('OK|' + (@{ path = $docPath; appended = $true; saved = [bool]$doc.Path } | ConvertTo-Json -Compress))
  }
  'export_pdf' {
    $outPdf = if ($p.pdfPath) { $p.pdfPath } elseif ($docPath) { [System.IO.Path]::ChangeExtension($docPath, '.pdf') } else { throw 'Save document first' }
    $doc.ExportAsFixedFormat($outPdf, 17)
    Write-Output ('OK|' + (@{ path = $docPath; pdfPath = $outPdf } | ConvertTo-Json -Compress))
  }
  default { throw "Unknown Word edit action: $($p.action)" }
}
`;
  const r = await runPsFile(ps, payload, 40000);
  if (r.ok && r.stdout.includes('OK|')) {
    const rawJson = r.stdout.split('OK|').slice(1).join('OK|').trim();
    try { return { ok: true, app: 'Word', action: payload.action, ...JSON.parse(rawJson) }; }
    catch { return { ok: true, app: 'Word', action: payload.action, raw: rawJson }; }
  }
  return { ok: false, app: 'Word', error: r.stderr || r.stdout || 'Word edit failed' };
}

async function officeEditExcel(args = {}) {
  const { action = 'read_sheet', filePath = '', sheetName = '', cells = [], row = [], newSheetName = '' } = args;
  const resolved = filePath ? (path.isAbsolute(filePath) ? filePath : path.join(os.homedir(), 'Desktop', filePath)) : '';
  const payload = { action: String(action).toLowerCase(), filePath: resolved, sheetName: String(sheetName), cells: Array.isArray(cells) ? cells : [], row: Array.isArray(row) ? row : [], newSheetName: String(newSheetName) };
  const ps = `
param([string]$JsonPath)
$ErrorActionPreference = 'Stop'
${SHARED_PS_HELPERS}
${EDIT_ATTACH_HELPERS}
$p = LoadPayload $JsonPath
$ctx = RetryCom { GetOrOpenExcel $p.filePath }
$excel = $ctx.app; $wb = $ctx.wb
$wbPath = try { [string]$wb.FullName } catch { '' }
$ws = if ($p.sheetName) { $wb.Worksheets.Item([string]$p.sheetName) } else { $wb.ActiveSheet }
$ws.Activate()
switch ($p.action) {
  'read_sheet' {
    $ur = $ws.UsedRange
    $rMax = [Math]::Min(30, $ur.Rows.Count)
    $cMax = [Math]::Min(12, $ur.Columns.Count)
    $rowsOut = @()
    for ($r = 1; $r -le $rMax; $r++) {
      $rw = @()
      for ($c = 1; $c -le $cMax; $c++) { $rw += [string]$ur.Cells.Item($r, $c).Text }
      $rowsOut += ,$rw
    }
    Write-Output ('OK|' + (@{ path = $wbPath; sheet = [string]$ws.Name; sheets = @($wb.Worksheets | ForEach-Object { $_.Name }); rows = $rowsOut } | ConvertTo-Json -Depth 4 -Compress))
  }
  'set_cells' {
    foreach ($it in @($p.cells)) {
      $ref = [string]$it.cell
      $val = [string]$it.value
      $rng = $ws.Range($ref)
      if ($val.StartsWith('=')) { $rng.Formula = $val } else { $rng.Value2 = $it.value }
    }
    $excel.CalculateFull()
    if ($wb.Path) { $wb.Save() }
    FocusProcess 'EXCEL'
    Write-Output ('OK|' + (@{ path = $wbPath; sheet = [string]$ws.Name; updated = @($p.cells).Count; saved = [bool]$wb.Path } | ConvertTo-Json -Compress))
  }
  'append_row' {
    $lastR = $ws.UsedRange.Row + $ws.UsedRange.Rows.Count
    $arr = @($p.row)
    for ($c = 0; $c -lt $arr.Count; $c++) {
      $v = [string]$arr[$c]
      if ($v.StartsWith('=')) { $ws.Cells.Item($lastR, $c + 1).Formula = $v } else { $ws.Cells.Item($lastR, $c + 1).Value2 = $arr[$c] }
    }
    $ws.Columns.AutoFit() | Out-Null
    $excel.CalculateFull()
    if ($wb.Path) { $wb.Save() }
    FocusProcess 'EXCEL'
    Write-Output ('OK|' + (@{ path = $wbPath; sheet = [string]$ws.Name; appendedRow = $lastR; saved = [bool]$wb.Path } | ConvertTo-Json -Compress))
  }
  'add_sheet' {
    $ns = $wb.Worksheets.Add([System.Type]::Missing, $wb.Worksheets.Item($wb.Worksheets.Count))
    if ($p.newSheetName) { $ns.Name = [string]$p.newSheetName }
    if ($wb.Path) { $wb.Save() }
    FocusProcess 'EXCEL'
    Write-Output ('OK|' + (@{ path = $wbPath; addedSheet = [string]$ns.Name; saved = [bool]$wb.Path } | ConvertTo-Json -Compress))
  }
  default { throw "Unknown Excel edit action: $($p.action)" }
}
`;
  const r = await runPsFile(ps, payload, 40000);
  if (r.ok && r.stdout.includes('OK|')) {
    const rawJson = r.stdout.split('OK|').slice(1).join('OK|').trim();
    try { return { ok: true, app: 'Excel', action: payload.action, ...JSON.parse(rawJson) }; }
    catch { return { ok: true, app: 'Excel', action: payload.action, raw: rawJson }; }
  }
  return { ok: false, app: 'Excel', error: r.stderr || r.stdout || 'Excel edit failed' };
}

async function officeEditPpt(args = {}) {
  const { action = 'read_slides', filePath = '', slideNumber = 1, find = '', replace = '', title = '', body = '', notes = '' } = args;
  const resolved = filePath ? (path.isAbsolute(filePath) ? filePath : path.join(os.homedir(), 'Desktop', filePath)) : '';
  const payload = { action: String(action).toLowerCase(), filePath: resolved, slideNumber: Number(slideNumber) || 1, find: String(find), replace: String(replace), title: String(title), body: String(body), notes: String(notes) };
  const ps = `
param([string]$JsonPath)
$ErrorActionPreference = 'Stop'
${SHARED_PS_HELPERS}
${EDIT_ATTACH_HELPERS}
$p = LoadPayload $JsonPath
$ctx = RetryCom { GetOrOpenPpt $p.filePath }
$ppt = $ctx.app; $pres = $ctx.pres
$presPath = try { [string]$pres.FullName } catch { '' }
switch ($p.action) {
  'read_slides' {
    $out = @()
    for ($si = 1; $si -le $pres.Slides.Count; $si++) {
      $sl = $pres.Slides.Item($si)
      $texts = @()
      foreach ($sh in $sl.Shapes) {
        try { if ($sh.HasTextFrame -and $sh.TextFrame.HasText) { $texts += ([string]$sh.TextFrame.TextRange.Text).Trim() } } catch {}
      }
      $out += @{ slide = $si; texts = $texts }
    }
    Write-Output ('OK|' + (@{ path = $presPath; count = $pres.Slides.Count; slides = $out } | ConvertTo-Json -Depth 4 -Compress))
  }
  'replace_text' {
    if (-not $p.find) { throw 'find text required' }
    $hits = 0
    foreach ($sl in $pres.Slides) {
      foreach ($sh in $sl.Shapes) {
        try {
          if ($sh.HasTextFrame -and $sh.TextFrame.HasText) {
            $cur = [string]$sh.TextFrame.TextRange.Text
            if ($cur.Contains([string]$p.find)) {
              $sh.TextFrame.TextRange.Text = $cur.Replace([string]$p.find, [string]$p.replace)
              $hits++
            }
          }
        } catch {}
      }
    }
    if ($pres.Path) { $pres.Save() }
    FocusProcess 'POWERPNT'
    Write-Output ('OK|' + (@{ path = $presPath; replacedCount = $hits; saved = [bool]$pres.Path } | ConvertTo-Json -Compress))
  }
  'update_slide_text' {
    $sn = [int]$p.slideNumber
    if ($sn -lt 1 -or $sn -gt $pres.Slides.Count) { throw "Slide $sn out of range (1..$($pres.Slides.Count))" }
    $sl = $pres.Slides.Item($sn)
    try { $ppt.ActiveWindow.View.GotoSlide($sn) } catch {}
    $txShapes = @()
    foreach ($sh in $sl.Shapes) {
      try {
        if ($sh.HasTextFrame -and $sh.TextFrame.HasText) {
          $fs = [double]$sh.TextFrame.TextRange.Font.Size
          $txShapes += [pscustomobject]@{ shape = $sh; size = $fs; top = [double]$sh.Top }
        }
      } catch {}
    }
    # Sort largest font first so title ALWAYS targets the actual slide headline (not tiny kicker pill!)
    $txShapes = $txShapes | Sort-Object -Property @{Expression='size';Descending=$true}, @{Expression='top';Ascending=$true}
    if ($p.title -and $txShapes.Count -ge 1) { $txShapes[0].shape.TextFrame.TextRange.Text = [string]$p.title }
    if ($p.body -and $txShapes.Count -ge 2) { $txShapes[1].shape.TextFrame.TextRange.Text = [string]$p.body }
    if ($p.notes) { try { $sl.NotesPage.Shapes.Placeholders.Item(2).TextFrame.TextRange.Text = [string]$p.notes } catch {} }
    if ($pres.Path) { $pres.Save() }
    FocusProcess 'POWERPNT'
    Write-Output ('OK|' + (@{ path = $presPath; updatedSlide = $sn; saved = [bool]$pres.Path } | ConvertTo-Json -Compress))
  }
  'add_slide' {
    $pos = [Math]::Max(1, [Math]::Min($pres.Slides.Count + 1, [int]$p.slideNumber))
    $sl = $pres.Slides.Add($pos, 2)
    if ($p.title) { try { $sl.Shapes.Title.TextFrame.TextRange.Text = [string]$p.title } catch {} }
    if ($p.body -and $sl.Shapes.Count -ge 2) { try { $sl.Shapes.Item(2).TextFrame.TextRange.Text = [string]$p.body } catch {} }
    try { $ppt.ActiveWindow.View.GotoSlide($pos) } catch {}
    if ($pres.Path) { $pres.Save() }
    FocusProcess 'POWERPNT'
    Write-Output ('OK|' + (@{ path = $presPath; addedSlide = $pos; totalSlides = $pres.Slides.Count; saved = [bool]$pres.Path } | ConvertTo-Json -Compress))
  }
  'delete_slide' {
    $sn = [int]$p.slideNumber
    if ($sn -lt 1 -or $sn -gt $pres.Slides.Count) { throw "Slide $sn out of range" }
    $pres.Slides.Item($sn).Delete()
    if ($pres.Path) { $pres.Save() }
    FocusProcess 'POWERPNT'
    Write-Output ('OK|' + (@{ path = $presPath; deletedSlide = $sn; totalSlides = $pres.Slides.Count; saved = [bool]$pres.Path } | ConvertTo-Json -Compress))
  }
  default { throw "Unknown PowerPoint edit action: $($p.action)" }
}
`;
  const r = await runPsFile(ps, payload, 40000);
  if (r.ok && r.stdout.includes('OK|')) {
    const rawJson = r.stdout.split('OK|').slice(1).join('OK|').trim();
    try { return { ok: true, app: 'PowerPoint', action: payload.action, ...JSON.parse(rawJson) }; }
    catch { return { ok: true, app: 'PowerPoint', action: payload.action, raw: rawJson }; }
  }
  return { ok: false, app: 'PowerPoint', error: r.stderr || r.stdout || 'PowerPoint edit failed' };
}

module.exports = {
  OFFICE_THEMES,
  resolveSafeOfficePath,
  officeWord,
  officeExcel,
  officePowerPoint,
  officeOutlook,
  officeEditWord,
  officeEditExcel,
  officeEditPpt,
};

import QRCode from 'qrcode';

export type StickerLayoutPreset = 'thermal_40x30' | 'thermal_50x30' | 'a4_grid_24';

export interface StickerPrintEntry {
  id: string;
  code: string;
  name: string;
  pathString: string;
  qrPayload: string;
  summaryText: string;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function generateQrSvgString(payload: string): Promise<string> {
  return QRCode.toString(payload, {
    type: 'svg',
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#111827',
      light: '#FFFFFF',
    },
  });
}

function renderStickerCardHtml(entry: StickerPrintEntry, qrSvg: string, compact: boolean): string {
  return `
    <div class="sticker ${compact ? 'compact' : ''}">
      <div class="qr-box">${qrSvg}</div>
      <div class="meta">
        <div class="title-row">
          <span class="code-badge">${escapeHtml(entry.code || 'BOX')}</span>
          <span class="name">${escapeHtml(entry.name)}</span>
        </div>
        <div class="path">${escapeHtml(entry.pathString)}</div>
        <div class="summary">${escapeHtml(entry.summaryText || '扫码查看箱内物品')}</div>
      </div>
    </div>
  `;
}

/**
 * Renders print-ready HTML (with embedded vector SVG QR codes) for `expo-print`.
 */
export async function buildStickerSheetHtml(
  entries: StickerPrintEntry[],
  preset: StickerLayoutPreset
): Promise<string> {
  if (entries.length === 0) {
    throw new Error('请至少选择一个容器再导出贴纸');
  }

  const svgs = await Promise.all(entries.map((e) => generateQrSvgString(e.qrPayload)));

  if (preset === 'a4_grid_24') {
    const cards = entries.map((e, idx) => renderStickerCardHtml(e, svgs[idx], false)).join('\n');
    return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4 portrait; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif; color: #111827; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm; }
  .sticker {
    border: 0.3mm dashed #9CA3AF;
    border-radius: 2mm;
    padding: 2.5mm;
    height: 31mm;
    display: flex;
    align-items: center;
    gap: 2.5mm;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .qr-box { width: 23mm; height: 23mm; flex-shrink: 0; }
  .qr-box svg { width: 100%; height: 100%; display: block; }
  .meta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1mm; }
  .title-row { display: flex; align-items: center; gap: 1.5mm; }
  .code-badge { background: #111827; color: #FFFFFF; font-size: 7pt; font-weight: 700; padding: 0.4mm 1.5mm; border-radius: 1mm; flex-shrink: 0; }
  .name { font-size: 8.5pt; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .path { font-size: 6.5pt; color: #4B5563; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .summary { font-size: 6.5pt; color: #374151; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
</style>
</head>
<body>
  <div class="grid">${cards}</div>
</body>
</html>`;
  }

  const is40 = preset === 'thermal_40x30';
  const pageWidth = is40 ? '40mm' : '50mm';
  const pageHeight = '30mm';
  const qrSize = is40 ? '18mm' : '21mm';

  const pages = entries
    .map(
      (e, idx) => `
      <div class="thermal-page">
        ${renderStickerCardHtml(e, svgs[idx], is40)}
      </div>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  @page { size: ${pageWidth} ${pageHeight}; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif; color: #111827; }
  .thermal-page {
    width: ${pageWidth};
    height: ${pageHeight};
    padding: 1.8mm;
    display: flex;
    align-items: center;
    page-break-after: always;
    break-after: page;
  }
  .thermal-page:last-child { page-break-after: auto; break-after: auto; }
  .sticker { width: 100%; display: flex; align-items: center; gap: 2mm; }
  .qr-box { width: ${qrSize}; height: ${qrSize}; flex-shrink: 0; }
  .qr-box svg { width: 100%; height: 100%; display: block; }
  .meta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.8mm; }
  .title-row { display: flex; align-items: center; gap: 1mm; }
  .code-badge { background: #111827; color: #FFFFFF; font-size: 6pt; font-weight: 700; padding: 0.3mm 1mm; border-radius: 0.8mm; flex-shrink: 0; }
  .name { font-size: ${is40 ? '7.5pt' : '8.5pt'}; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .path { font-size: 5.5pt; color: #4B5563; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .summary { font-size: 5.5pt; color: #374151; line-height: 1.2; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
</style>
</head>
<body>
  ${pages}
</body>
</html>`;
}

import { Platform } from 'react-native';
import { RefObject } from 'react';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { Bill, CRMSettings } from '../types/crm';
import { formatFullDate, formatTermLabel } from './dates';
import { amountInWords, formatCurrency, getInitials } from './format';

async function loadImageOnWeb(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Generates a high-resolution, genuine telecom-style PNG invoice on Web using Canvas 2D.
 * 100% white-labeled with the ISP's own logo (or monogram), brand color, GSTIN, address & words total.
 */
async function renderBillPngBlobOnWeb(
  bill: Bill,
  settings: CRMSettings
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;

  const scale = 2;
  const W = 820;
  const H = 1040;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);

  const brand = settings.brandColor || '#1F2421';
  const discount = bill.discountAmount ?? 0;
  const taxRate = bill.taxRate ?? (settings.gstEnabled ? settings.taxRate : 0);
  const taxLabel = bill.taxLabel ?? settings.taxLabel ?? 'GST';
  const taxInclusive = bill.taxInclusive ?? settings.taxInclusive;
  const hasGst = Boolean(
    (bill.taxAmount && bill.taxAmount > 0 && taxRate > 0) ||
      (settings.gstEnabled && taxRate > 0)
  );
  const computedTax =
    bill.taxAmount !== undefined
      ? bill.taxAmount
      : hasGst
      ? taxInclusive
        ? Math.round((bill.amount * taxRate) / (100 + taxRate))
        : Math.round((bill.amount * taxRate) / 100)
      : 0;
  const preTaxNet = hasGst ? Math.max(0, bill.amount - computedTax) : bill.amount;
  const rawBase = discount > 0 && bill.baseAmount ? bill.baseAmount : undefined;
  const subtotal = Math.max(
    preTaxNet,
    rawBase
      ? taxInclusive && taxRate > 0
        ? Math.round(rawBase / (1 + taxRate / 100))
        : rawBase
      : preTaxNet + discount
  );
  const monthlyRate =
    bill.termMonths > 0 ? Math.round(subtotal / bill.termMonths) : subtotal;
  const isPaid = bill.status === 'paid';
  const modeLabel =
    bill.mode === 'online' ? 'Online (UPI / Bank)' : 'Cash (Offline)';
  const font = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  // Pure white sheet + sharp neutral border
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#C9CED6';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);

  const pad = 48;

  // Logo image OR crisp initials monogram
  const logoSize = 62;
  let drewLogo = false;
  if (settings.logoUri) {
    const img = await loadImageOnWeb(settings.logoUri);
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(pad, 48, logoSize, logoSize, 6);
      ctx.clip();
      ctx.drawImage(img, pad, 48, logoSize, logoSize);
      ctx.restore();
      ctx.strokeStyle = '#E2E4E8';
      ctx.lineWidth = 1;
      ctx.strokeRect(pad, 48, logoSize, logoSize);
      drewLogo = true;
    }
  }
  if (!drewLogo) {
    ctx.fillStyle = brand;
    ctx.beginPath();
    ctx.roundRect(pad, 48, logoSize, logoSize, 6);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 24px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      getInitials(settings.businessName),
      pad + logoSize / 2,
      48 + logoSize / 2 + 1
    );
  }

  // Left Issuer Header
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#111315';
  ctx.font = `700 26px ${font}`;
  ctx.fillText(settings.businessName, pad + 78, 49);
  ctx.fillStyle = '#5C636E';
  ctx.font = `500 14px ${font}`;
  ctx.fillText(
    settings.tagline || 'Broadband & Internet Services',
    pad + 78,
    82
  );

  let my = 126;
  ctx.fillStyle = '#5C636E';
  ctx.font = `400 13.5px ${font}`;
  if (settings.address) {
    ctx.fillText(settings.address.slice(0, 62), pad, my);
    my += 20;
  }
  if (settings.gstin) {
    ctx.fillText(`GSTIN: ${settings.gstin}`, pad, my);
    my += 20;
  }
  const contact = [settings.supportPhone, settings.supportEmail]
    .filter(Boolean)
    .join('  ·  ');
  if (contact) {
    ctx.fillText(contact, pad, my);
  }

  // Right Document Header
  ctx.textAlign = 'right';
  ctx.fillStyle = brand;
  ctx.font = `800 18px ${font}`;
  ctx.fillText('PAYMENT RECEIPT', W - pad, 50);

  ctx.fillStyle = '#6B7280';
  ctx.font = `400 13.5px ${font}`;
  ctx.fillText(`Receipt No.   `, W - pad - 108, 84);
  ctx.fillStyle = '#111315';
  ctx.font = `700 15px ${font}`;
  ctx.fillText(bill.billNumber, W - pad, 83);

  ctx.fillStyle = '#6B7280';
  ctx.font = `400 13.5px ${font}`;
  ctx.fillText(`Date   `, W - pad - 108, 108);
  ctx.fillStyle = '#111315';
  ctx.font = `600 14px ${font}`;
  ctx.fillText(formatFullDate(bill.issuedDate), W - pad, 108);

  // Flat hairline status box
  const sText = isPaid ? 'STATUS: PAID' : 'STATUS: VOID';
  ctx.strokeStyle = isPaid ? brand : '#8B2626';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(W - pad - 122, 138, 122, 28);
  ctx.fillStyle = isPaid ? brand : '#8B2626';
  ctx.font = `800 11.5px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(sText, W - pad - 61, 152.5);

  // Solid Brand Divider
  ctx.fillStyle = brand;
  ctx.fillRect(pad, 204, W - pad * 2, 3);

  // Two-column Info Block
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#6B7280';
  ctx.font = `700 11.5px ${font}`;
  ctx.fillText('BILLED TO', pad, 232);
  ctx.fillStyle = '#111315';
  ctx.font = `700 20px ${font}`;
  ctx.fillText(bill.customerName, pad, 256);
  ctx.font = `600 14px ${font}`;
  ctx.fillText(`Account ID: ${bill.customerUserId}`, pad, 286);

  ctx.fillStyle = '#4B5563';
  ctx.font = `400 13.5px ${font}`;
  let ly = 310;
  if (bill.customerPhone) {
    ctx.fillText(`Ph: ${bill.customerPhone}`, pad, ly);
    ly += 21;
  }
  if (bill.customerAddress) {
    ctx.fillText(bill.customerAddress.slice(0, 48), pad, ly);
    ly += 21;
  }
  ctx.fillText(`Zone: ${bill.areaName}`, pad, ly);

  // Middle hairline divider
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(410, 232);
  ctx.lineTo(410, 382);
  ctx.stroke();

  // Right Subscription Summary
  const rx = 434;
  ctx.fillStyle = '#6B7280';
  ctx.font = `700 11.5px ${font}`;
  ctx.fillText('SUBSCRIPTION DETAILS', rx, 232);

  const sumRows: [string, string, boolean][] = [
    ['Plan Period Start', formatFullDate(bill.validFrom), false],
    ['Valid Till', formatFullDate(bill.validTill), true],
    ['Next Due Date', formatFullDate(bill.validTill), false],
    ['Payment Mode', modeLabel, false],
    ['Collected By', bill.collectorName, false],
  ];
  let sy = 258;
  for (const [k, v, bold] of sumRows) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6B7280';
    ctx.font = `400 13.5px ${font}`;
    ctx.fillText(k, rx, sy);
    ctx.textAlign = 'right';
    ctx.fillStyle = bold ? '#111315' : '#1F2937';
    ctx.font = `${bold ? '700' : '500'} 13.5px ${font}`;
    ctx.fillText(v, W - pad, sy);
    sy += 24;
  }

  // Ledger Table
  const ty = 420;
  const tw = W - pad * 2;
  ctx.fillStyle = '#F5F6F8';
  ctx.fillRect(pad, ty, tw, 42);

  ctx.strokeStyle = '#1F2937';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad, ty);
  ctx.lineTo(W - pad, ty);
  ctx.stroke();

  ctx.strokeStyle = '#D1D5DB';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, ty + 42);
  ctx.lineTo(W - pad, ty + 42);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#374151';
  ctx.font = `700 11.5px ${font}`;
  ctx.fillText('DESCRIPTION', pad + 12, ty + 15);
  ctx.textAlign = 'center';
  ctx.fillText('TERM', pad + tw * 0.56, ty + 15);
  ctx.textAlign = 'right';
  ctx.fillText('RATE', pad + tw * 0.76, ty + 15);
  ctx.fillText('AMOUNT', W - pad - 12, ty + 15);

  // Item row 1
  let ry = ty + 62;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#111315';
  ctx.font = `600 16px ${font}`;
  ctx.fillText(`${bill.planName} (${bill.speedMbps} Mbps)`, pad + 12, ry);
  ctx.fillStyle = '#6B7280';
  ctx.font = `400 13px ${font}`;
  ctx.fillText(
    `Internet broadband subscription · ${bill.billingCycle}`,
    pad + 12,
    ry + 24
  );
  ctx.textAlign = 'center';
  ctx.fillStyle = '#374151';
  ctx.font = `500 15px ${font}`;
  ctx.fillText(formatTermLabel(bill.termMonths, true), pad + tw * 0.56, ry + 8);
  ctx.textAlign = 'right';
  ctx.fillText(
    formatCurrency(monthlyRate, settings.currencySymbol),
    pad + tw * 0.76,
    ry + 8
  );
  ctx.fillStyle = '#111315';
  ctx.font = `700 15.5px ${font}`;
  ctx.fillText(
    formatCurrency(subtotal, settings.currencySymbol),
    W - pad - 12,
    ry + 8
  );
  ry += 68;

  if (discount > 0) {
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, ry - 8);
    ctx.lineTo(W - pad, ry - 8);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1F513A';
    ctx.font = `500 14.5px ${font}`;
    ctx.fillText('Less: Term / Plan Discount', pad + 12, ry + 8);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6B7280';
    ctx.fillText('—', pad + tw * 0.56, ry + 8);
    ctx.textAlign = 'right';
    ctx.fillText('—', pad + tw * 0.76, ry + 8);
    ctx.fillStyle = '#1F513A';
    ctx.font = `600 15px ${font}`;
    ctx.fillText(
      `-${formatCurrency(discount, settings.currencySymbol)}`,
      W - pad - 12,
      ry + 8
    );
    ry += 48;
  }

  // Bottom border of table
  ctx.strokeStyle = '#1F2937';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad, ry);
  ctx.lineTo(W - pad, ry);
  ctx.stroke();

  // Bottom Totals + Amount in Words
  const botY = ry + 32;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#6B7280';
  ctx.font = `700 11.5px ${font}`;
  ctx.fillText('AMOUNT IN WORDS', pad, botY);
  ctx.fillStyle = '#374151';
  ctx.font = `italic 14.5px ${font}`;
  const words = amountInWords(bill.amount, settings.currencySymbol);
  ctx.fillText(words.slice(0, 48), pad, botY + 24);
  if (words.length > 48) {
    ctx.fillText(words.slice(48), pad, botY + 44);
  }
  if (settings.upiId) {
    ctx.fillStyle = '#6B7280';
    ctx.font = `400 12.5px ${font}`;
    ctx.fillText(`UPI Reference: ${settings.upiId}`, pad, botY + 72);
  }

  // Right Totals
  const tx = 456;
  let tty = botY;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#6B7280';
  ctx.font = `400 14.5px ${font}`;
  ctx.fillText('Subtotal', tx, tty);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#111315';
  ctx.font = `600 15px ${font}`;
  ctx.fillText(formatCurrency(subtotal, settings.currencySymbol), W - pad, tty);
  tty += 28;

  if (discount > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6B7280';
    ctx.font = `400 14.5px ${font}`;
    ctx.fillText('Discount', tx, tty);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#1F513A';
    ctx.font = `600 15px ${font}`;
    ctx.fillText(
      `-${formatCurrency(discount, settings.currencySymbol)}`,
      W - pad,
      tty
    );
    tty += 28;
  }

  if (hasGst && computedTax > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6B7280';
    ctx.font = `400 14.5px ${font}`;
    ctx.fillText(
      `${taxLabel} (${taxRate}%${taxInclusive ? ' incl.' : ''})`,
      tx,
      tty
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = '#111315';
    ctx.font = `600 15px ${font}`;
    ctx.fillText(
      formatCurrency(computedTax, settings.currencySymbol),
      W - pad,
      tty
    );
    tty += 28;
  }

  ctx.strokeStyle = '#111315';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(tx, tty + 6);
  ctx.lineTo(W - pad, tty + 6);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#111315';
  ctx.font = `700 15px ${font}`;
  ctx.fillText(isPaid ? 'Total Paid' : 'Total Due', tx, tty + 22);
  ctx.textAlign = 'right';
  ctx.fillStyle = brand;
  ctx.font = `800 24px ${font}`;
  ctx.fillText(
    formatCurrency(bill.amount, settings.currencySymbol),
    W - pad,
    tty + 16
  );

  ctx.strokeStyle = '#D1D5DB';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(tx, tty + 56);
  ctx.lineTo(W - pad, tty + 56);
  ctx.stroke();

  // Footer Rule
  const fy = 860;
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad, fy);
  ctx.lineTo(W - pad, fy);
  ctx.stroke();

  // Clean corporate footer notice (no QR code)
  ctx.textAlign = 'left';
  ctx.fillStyle = '#374151';
  ctx.font = `700 12px ${font}`;
  ctx.fillText('TERMS & NOTICE', pad, fy + 38);
  ctx.fillStyle = '#6B7280';
  ctx.font = `400 12.5px ${font}`;
  const notice =
    settings.invoiceTerms ||
    `This is a computer-generated receipt issued by ${settings.businessName}.`;
  ctx.fillText(notice.slice(0, 62), pad, fy + 62);
  if (notice.length > 62) {
    ctx.fillText(notice.slice(62, 124), pad, fy + 82);
  }

  // Signatory
  ctx.textAlign = 'center';
  ctx.fillStyle = '#374151';
  ctx.font = `600 12.5px ${font}`;
  ctx.fillText(`For ${settings.businessName}`, W - pad - 92, fy + 38);
  ctx.strokeStyle = '#9CA3AF';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(W - pad - 184, fy + 92);
  ctx.lineTo(W - pad, fy + 92);
  ctx.stroke();
  ctx.fillStyle = '#6B7280';
  ctx.font = `400 12px ${font}`;
  ctx.fillText('Authorized Signatory', W - pad - 92, fy + 100);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png', 1);
  });
}

export async function shareBillImage(params: {
  viewRef: RefObject<any>;
  bill: Bill;
  settings: CRMSettings;
  mode: 'share' | 'download';
}): Promise<{ ok: boolean; method: 'share' | 'download' | 'error'; message?: string }> {
  const { viewRef, bill, settings, mode } = params;
  const filename = `${settings.businessName.replace(/\s+/g, '')}-${bill.billNumber}.png`;

  try {
    if (Platform.OS === 'web') {
      const blob = await renderBillPngBlobOnWeb(bill, settings);
      if (!blob) {
        return { ok: false, method: 'error', message: 'Could not render bill image' };
      }

      if (mode === 'share' && typeof navigator !== 'undefined' && navigator.share) {
        const file = new File([blob], filename, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `${settings.businessName} Receipt ${bill.billNumber}`,
            files: [file],
          });
          return { ok: true, method: 'share' };
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return { ok: true, method: 'download', message: `Saved ${filename}` };
    }

    const uri = await captureRef(viewRef, {
      format: 'png',
      quality: 1,
      result: 'tmpfile',
    });

    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      return { ok: false, method: 'error', message: 'Sharing not available on device' };
    }

    await Sharing.shareAsync(uri, {
      mimeType: 'image/png',
      UTI: 'public.png',
      dialogTitle: `Share ${settings.businessName} Receipt ${bill.billNumber}`,
    });
    return { ok: true, method: 'share' };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { ok: true, method: 'share' };
    }
    return {
      ok: false,
      method: 'error',
      message: 'Could not export bill image',
    };
  }
}

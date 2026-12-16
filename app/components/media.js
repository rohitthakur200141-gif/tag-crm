'use client';
// Browser-side helpers for the property library: read brochure PDFs (cover image and text),
// shrink photos before upload, and upload one file at a time with progress.

const importUrl = new Function('url', 'return import(url)'); // keeps the bundler away from /public files

async function openPdf(file) {
  const reader = await importUrl(new URL('/vendor/pdf.min.mjs', location.origin).href);
  reader.GlobalWorkerOptions.workerSrc = new URL('/vendor/pdf.worker.min.mjs', location.origin).href;
  return reader.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
}

const canvasBlob = (canvas, quality = 0.82) => new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));

// Reads a brochure: the first page as a JPEG cover, and the text of the first pages.
// Never throws: a locked or broken PDF just gives no cover and no text.
export async function readBrochure(file) {
  try {
    const pdf = await openPdf(file);
    const first = await pdf.getPage(1);
    const base = first.getViewport({ scale: 1 });
    const viewport = first.getViewport({ scale: Math.min(2, 1400 / Math.max(base.width, base.height)) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await first.render({ canvasContext: ctx, viewport }).promise;
    const cover = await canvasBlob(canvas);
    let text = '';
    for (let n = 1; n <= Math.min(pdf.numPages, 8) && text.length < 12000; n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      text += content.items.map(i => i.str).join(' ') + '\n';
    }
    pdf.destroy?.();
    return { cover: cover && new File([cover], file.name.replace(/\.pdf$/i, '') + '-cover.jpg', { type: 'image/jpeg' }), text: text.trim() };
  } catch {
    return { cover: null, text: '' };
  }
}

// Shrinks a photo to at most 1800px on the long side as a JPEG (keeps uploads and pages fast).
export async function shrinkImage(file, max = 1800) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 900 * 1024 && file.type !== 'image/heic') return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await canvasBlob(canvas, 0.84);
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}

// "skyline_residency-brochure FINAL v2.pdf" → "Skyline Residency"
export function nameFromFile(name) {
  const words = name.replace(/\.[^.]+$/, '').replace(/[_\-.]+/g, ' ')
    .replace(/\b(brochure|e ?brochure|final|v\d+|new|copy|compressed|low ?res|hi ?res|pdf)\b/gi, ' ')
    .replace(/\(\d+\)/g, ' ').replace(/\s+/g, ' ').trim();
  return (words || 'New property').replace(/\b[a-z]/g, c => c.toUpperCase()).slice(0, 140);
}

// Uploads one file (multipart). onProgress(0..1).
export function uploadFile(propertyId, file, kind, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/properties/${propertyId}/files`);
    xhr.upload.onprogress = e => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data.file);
      else reject(new Error(data.error || 'The upload failed. Please try again.'));
    };
    xhr.onerror = () => reject(new Error('The upload failed. Check your internet and try again.'));
    const form = new FormData();
    form.append('kind', kind);
    form.append('file', file);
    xhr.send(form);
  });
}

export const sizeText = b => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

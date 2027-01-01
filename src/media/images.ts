type Browser = Window & typeof globalThis;

export function decodeImage(browser: Browser, source: string): Blob {
  const comma = source.indexOf(',');
  if (comma < 0) throw new Error('Invalid data URL');
  const header = source.slice(5, comma);
  const body = source.slice(comma + 1);
  if (!/;base64$/i.test(header)) {
    // Percent escapes denote bytes, not necessarily valid UTF-8 (e.g. a binary PNG).
    const bytes = new TextEncoder().encode(body);
    let size = 0;
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] === 37 && i + 2 < bytes.length) {
        const hex = String.fromCharCode(bytes[i + 1], bytes[i + 2]);
        if (/^[0-9a-f]{2}$/i.test(hex)) {
          bytes[size++] = parseInt(hex, 16);
          i += 2;
          continue;
        }
      }
      bytes[size++] = bytes[i];
    }
    return new browser.Blob([bytes.subarray(0, size)], { type: header });
  }
  const binary = browser.atob(body.includes('%') ? decodeURIComponent(body) : body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return new browser.Blob([bytes], { type: header.slice(0, -7) });
}

export function asDataUrl(browser: Browser, blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new browser.FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reader.onabort = () => reject(reader.error ?? new Error('Image read failed'));
    reader.readAsDataURL(blob);
  });
}

async function decode(browser: Browser, blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await browser.createImageBitmap(blob);
  } catch {
    // Some SVGs have a viewBox but no dimensions and only decode through <img>.
    const image = browser.document.createElement('img');
    if (!image.decode) throw new Error('Image decoding unavailable');
    image.src = await asDataUrl(browser, blob);
    await image.decode();
    return image;
  }
}

async function webp(document: Document, bitmap: ImageBitmap | HTMLImageElement, edge: number, quality: number) {
  if (!bitmap.width || !bitmap.height) return;
  const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  try {
    const context = canvas.getContext('2d');
    if (!context) return;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const result = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', quality));
    if (result?.type === 'image/webp' && result.size) return result;
  } finally {
    canvas.width = 0;
  }
}

export async function prepareImage(window: Browser, blob: Blob, compress: boolean) {
  if (!/^image\/[a-z0-9.+-]+(?:;[^,\r\n]*)?$/i.test(blob.type) || !blob.size) {
    throw new Error('Expected a non-empty image');
  }
  let original = blob;
  let thumbnail: Blob | undefined;
  let bitmap: ImageBitmap | HTMLImageElement | undefined;
  try {
    bitmap = await decode(window, blob);
    thumbnail = await webp(window.document, bitmap, 256, 0.75);
    if (compress && /^image\/(?:jpeg|png|bmp)$/i.test(blob.type)) {
      const smaller = await webp(window.document, bitmap, 3840, 0.86);
      if (smaller && smaller.size < blob.size) original = smaller;
    }
  } catch {
    // Formats the canvas cannot decode or re-encode can still work as CSS images.
  } finally {
    if (bitmap && 'close' in bitmap) bitmap.close();
  }
  return { original, thumbnail };
}

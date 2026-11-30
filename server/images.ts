/** Product photo uploads: square WebP in three sizes, like the site's existing photos. */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { UPLOAD_DIR } from './db';
import { bad } from './util';

export type Fit = 'whole' | 'fill';

/**
 * whole = keep the entire photo and fill the sides with its edge colour (best for product cut-outs);
 * fill  = crop to fill the square (best for lifestyle photos).
 * Returns the public URL of the 800px version; the -480 and -240 copies sit beside it.
 */
export async function saveProductPhoto(productId: string, data: Buffer, fit: Fit): Promise<string> {
  let img = sharp(data, { failOn: 'error' }).rotate();
  const meta = await img.metadata().catch(() => bad('That file isn’t a photo we can read. Try a JPG or PNG.'));
  if (!meta.width || !meta.height) bad('That file isn’t a photo we can read. Try a JPG or PNG.');

  // edge colour from the top-left pixel, for "whole" mode padding
  const { data: px } = await sharp(data).rotate().extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  const background = { r: px[0] ?? 255, g: px[1] ?? 255, b: px[2] ?? 255, alpha: 1 };

  img = img.flatten({ background: '#ffffff' }).resize(800, 800, { fit: fit === 'whole' ? 'contain' : 'cover', background, position: 'centre' });
  const master = await img.webp({ quality: 80 }).toBuffer();

  const hash = createHash('sha256').update(master).digest('hex').slice(0, 8);
  const base = `${productId}-${hash}`;
  const dir = resolve(UPLOAD_DIR, 'products');
  writeFileSync(resolve(dir, `${base}.webp`), master);
  for (const size of [480, 240]) {
    writeFileSync(resolve(dir, `${base}-${size}.webp`), await sharp(master).resize(size, size).webp({ quality: 78 }).toBuffer());
  }
  return `/uploads/products/${base}.webp`;
}

import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';

const MAX_SIDE = 1600;

/** Makes an uploaded photo light enough for the store, keeping it upright. */
export async function prepareImage(file: Buffer): Promise<Buffer> {
  try {
    return await sharp(file)
      .autoOrient()
      .resize({
        width: MAX_SIDE,
        height: MAX_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    throw new BadRequestException(
      'No se pudo leer la imagen. Súbela en formato JPG, PNG o WebP.',
    );
  }
}

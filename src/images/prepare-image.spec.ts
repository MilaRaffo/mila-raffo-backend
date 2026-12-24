import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';
import { prepareImage } from './prepare-image';

const photo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#DC7F4E' } });

describe('prepareImage', () => {
  it('shrinks a phone photo and applies its rotation', async () => {
    const input = await photo(4000, 3000)
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();

    const { format, width, height, orientation } = await sharp(
      await prepareImage(input),
    ).metadata();

    expect({ format, width, height, orientation }).toEqual({
      format: 'webp',
      width: 1200,
      height: 1600,
      orientation: undefined,
    });
  });

  it('does not enlarge a small image', async () => {
    const input = await photo(300, 200).png().toBuffer();
    const { width, height } = await sharp(await prepareImage(input)).metadata();
    expect([width, height]).toEqual([300, 200]);
  });

  it('rejects a file that is not an image', async () => {
    await expect(prepareImage(Buffer.from('no es una foto'))).rejects.toThrow(
      BadRequestException,
    );
  });
});

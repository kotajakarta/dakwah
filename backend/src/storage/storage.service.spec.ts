import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageService } from './storage.service';

describe('StorageService', () => {
  const createService = (env: Record<string, string> = {}): StorageService => {
    const config = {
      get: (key: string): string | undefined => env[key],
    } as unknown as ConfigService;
    return new StorageService(config);
  };

  it('menerima file PNG valid dengan magic bytes sesuai', () => {
    const service = createService();
    const pngBuffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
    ]);

    const result = service.validateFile(
      {
        buffer: pngBuffer,
        mimetype: 'image/png',
        size: pngBuffer.length,
        originalname: 'foto.png',
      },
      'image',
    );

    expect(result).toEqual({ ext: 'png', mime: 'image/png' });
  });

  it('menolak file dengan magic bytes palsu (spoofed MIME)', () => {
    const service = createService();
    const fakePng = Buffer.from('<script>alert(1)</script>');

    expect(() =>
      service.validateFile(
        {
          buffer: fakePng,
          mimetype: 'image/png',
          size: fakePng.length,
          originalname: 'xss.png',
        },
        'image',
      ),
    ).toThrow(BadRequestException);
  });

  it('menolak file melebihi batas 5MB', () => {
    const service = createService();
    const jpegHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

    expect(() =>
      service.validateFile(
        {
          buffer: jpegHeader,
          mimetype: 'image/jpeg',
          size: 5 * 1024 * 1024 + 1,
          originalname: 'besar.jpg',
        },
        'image',
      ),
    ).toThrow(BadRequestException);
  });

  it('menolak PDF jika mode hanya image, dan menerima jika mode image-or-pdf', () => {
    const service = createService();
    const pdfBuffer = Buffer.from('%PDF-1.7\n...');

    expect(() =>
      service.validateFile(
        {
          buffer: pdfBuffer,
          mimetype: 'application/pdf',
          size: pdfBuffer.length,
          originalname: 'dok.pdf',
        },
        'image',
      ),
    ).toThrow(BadRequestException);

    const allowed = service.validateFile(
      {
        buffer: pdfBuffer,
        mimetype: 'application/pdf',
        size: pdfBuffer.length,
        originalname: 'dok.pdf',
      },
      'image-or-pdf',
    );
    expect(allowed).toEqual({ ext: 'pdf', mime: 'application/pdf' });
  });
});

import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';

export type AllowedUploadKind = 'image' | 'image-or-pdf';

export interface UploadedFilePayload {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname: string;
}

export interface UploadResult {
  key: string;
  contentType: string;
  size: number;
}

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const IMAGE_OR_PDF_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: S3Client | null;
  private readonly bucket: string;

  constructor(private readonly config: ConfigService) {
    const endpoint = this.resolveEndpoint();
    const region = this.config.get<string>('S3_REGION')?.trim() || 'us-east-1';
    const accessKeyId =
      this.config.get<string>('S3_ACCESS_KEY')?.trim() ||
      this.config.get<string>('MINIO_ACCESS_KEY')?.trim() ||
      '';
    const secretAccessKey =
      this.config.get<string>('S3_SECRET_KEY')?.trim() ||
      this.config.get<string>('MINIO_SECRET_KEY')?.trim() ||
      '';
    this.bucket =
      this.config.get<string>('S3_BUCKET')?.trim() ||
      this.config.get<string>('MINIO_BUCKET')?.trim() ||
      '';

    if (endpoint && accessKeyId && secretAccessKey && this.bucket) {
      this.client = new S3Client({
        endpoint,
        region,
        forcePathStyle: true,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      });
    } else {
      this.client = null;
      this.logger.warn(
        'Konfigurasi S3/MinIO belum lengkap; fitur upload tidak aktif sampai variabel env lengkap.',
      );
    }
  }

  private resolveEndpoint(): string {
    const s3Endpoint = this.config.get<string>('S3_ENDPOINT')?.trim();
    if (s3Endpoint) {
      return s3Endpoint;
    }

    const minioHost = this.config.get<string>('MINIO_ENDPOINT')?.trim();
    if (!minioHost) {
      return '';
    }

    if (minioHost.startsWith('http://') || minioHost.startsWith('https://')) {
      return minioHost;
    }

    const useSsl =
      this.config.get<string>('MINIO_USE_SSL')?.trim().toLowerCase() === 'true';
    const port = this.config.get<string>('MINIO_PORT')?.trim();
    const protocol = useSsl ? 'https' : 'http';
    const portSuffix =
      port && !((useSsl && port === '443') || (!useSsl && port === '80'))
        ? `:${port}`
        : '';

    return `${protocol}://${minioHost}${portSuffix}`;
  }

  private ensureClient(): S3Client {
    if (!this.client || !this.bucket) {
      throw new InternalServerErrorException(
        'Object storage belum dikonfigurasi dengan lengkap.',
      );
    }
    return this.client;
  }

  validateFile(
    file: UploadedFilePayload,
    kind: AllowedUploadKind = 'image',
  ): { ext: string; mime: string } {
    if (!file || !file.buffer || file.size <= 0) {
      throw new BadRequestException('File tidak boleh kosong.');
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException('Ukuran file maksimal 5MB.');
    }

    const allowedSet =
      kind === 'image-or-pdf' ? IMAGE_OR_PDF_MIMES : IMAGE_MIMES;
    if (!allowedSet.has(file.mimetype)) {
      throw new BadRequestException(
        kind === 'image-or-pdf'
          ? 'Format file harus JPG, PNG, WebP, atau PDF.'
          : 'Format file harus gambar JPG, PNG, atau WebP.',
      );
    }

    if (!this.matchesMagicBytes(file.buffer, file.mimetype)) {
      throw new BadRequestException(
        'Isi file tidak sesuai dengan tipe MIME yang dikirim.',
      );
    }

    const ext = MIME_TO_EXT[file.mimetype];
    if (!ext) {
      throw new BadRequestException('Ekstensi file tidak didukung.');
    }

    return { ext, mime: file.mimetype };
  }

  private matchesMagicBytes(buffer: Buffer, mime: string): boolean {
    if (buffer.length < 4) {
      return false;
    }

    if (mime === 'image/jpeg') {
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }

    if (mime === 'image/png') {
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    }

    if (mime === 'image/webp') {
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    }

    if (mime === 'application/pdf') {
      return (
        buffer.length >= 5 &&
        buffer.subarray(0, 5).toString('ascii') === '%PDF-'
      );
    }

    return false;
  }

  private sanitizeFolder(folder: string): string {
    const cleaned = folder.replace(/[^a-zA-Z0-9/_-]/g, '').replace(/^\/+|\/+$/g, '');
    if (!cleaned || cleaned.includes('..')) {
      throw new BadRequestException('Folder penyimpanan tidak valid.');
    }
    return cleaned;
  }

  async uploadFile(
    file: UploadedFilePayload,
    folder: string,
    kind: AllowedUploadKind = 'image',
  ): Promise<UploadResult> {
    const client = this.ensureClient();
    const { ext, mime } = this.validateFile(file, kind);
    const safeFolder = this.sanitizeFolder(folder);
    const key = `${safeFolder}/${randomUUID()}.${ext}`;

    await client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: mime,
      }),
    );

    return {
      key,
      contentType: mime,
      size: file.size,
    };
  }

  async getPresignedUrl(
    key: string,
    expiresInSeconds = 900,
  ): Promise<string> {
    const client = this.ensureClient();
    const trimmedKey = key.trim();
    if (!trimmedKey || trimmedKey.includes('..')) {
      throw new BadRequestException('Object key tidak valid.');
    }

    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: trimmedKey,
    });

    return getSignedUrl(client, command, { expiresIn: expiresInSeconds });
  }

  async deleteFile(key: string): Promise<void> {
    const client = this.ensureClient();
    const trimmedKey = key.trim();
    if (!trimmedKey || trimmedKey.includes('..')) {
      throw new BadRequestException('Object key tidak valid.');
    }

    await client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: trimmedKey,
      }),
    );
  }
}

import { Injectable } from '@nestjs/common';
import { v2 as cloudinary } from 'cloudinary';
import { randomUUID } from 'crypto';
import { Readable } from 'stream';

const CLOUDINARY_UPLOAD_TIMEOUT_MS = 180_000;

@Injectable()
export class CloudinaryService {
  async uploadFile(fileBuffer: Buffer, folder: string, mimeType: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const isPdf = mimeType === 'application/pdf';
      const upload = cloudinary.uploader.upload_stream(
        {
          folder,
          resource_type: isPdf ? 'raw' : 'image',
          timeout: CLOUDINARY_UPLOAD_TIMEOUT_MS,
          ...(isPdf && { public_id: `${randomUUID()}.pdf` }),
        },
        (error, result) => {
          if (error || !result) return reject(error);
          resolve(result.secure_url);
        },
      );
      Readable.from([fileBuffer]).pipe(upload);
    });
  }

  async uploadImage(fileBuffer: Buffer, folder: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const upload = cloudinary.uploader.upload_stream(
        {
          folder,
          resource_type: 'image',
          timeout: CLOUDINARY_UPLOAD_TIMEOUT_MS,
        },
        (error, result) => {
          if (error || !result) return reject(error);
          resolve(result.secure_url);
        },
      );
      // A Buffer is iterable as numbers; wrap it so the stream emits one Buffer chunk.
      Readable.from([fileBuffer]).pipe(upload);
    });
  }

  async uploadPdfPreviewPages(
    fileBuffer: Buffer,
    folder: string,
  ): Promise<string[]> {
    if (!Buffer.isBuffer(fileBuffer) || fileBuffer.toString('ascii', 0, 5) !== '%PDF-') {
      throw new Error('Tệp PDF không hợp lệ');
    }

    const loadPdfJs = new Function(
      'return import("pdfjs-dist/legacy/build/pdf.mjs")',
    ) as () => Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')>;
    const pdfjs = await loadPdfJs();
    const { createCanvas } = require('@napi-rs/canvas') as {
      createCanvas: (width: number, height: number) => any;
    };

    const pdf = await pdfjs.getDocument({ data: new Uint8Array(fileBuffer) }).promise;
    if (pdf.numPages > 200) {
      await pdf.destroy();
      throw new Error('PDF không được vượt quá 200 trang');
    }

    const previewUrls: string[] = [];
    try {
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const initialViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(2000 / initialViewport.width, 2000 / initialViewport.height);
        const viewport = page.getViewport({ scale });
        const canvas = createCanvas(
          Math.ceil(viewport.width),
          Math.ceil(viewport.height),
        );

        await page.render({
          canvasContext: canvas.getContext('2d'),
          viewport,
        }).promise;

        const imageBuffer = canvas.toBuffer('image/png');
        canvas.width = 0;
        canvas.height = 0;
        previewUrls.push(await this.uploadImage(imageBuffer, `${folder}/preview-pages`));
      }
      return previewUrls;
    } finally {
      await pdf.destroy();
    }
  }
}

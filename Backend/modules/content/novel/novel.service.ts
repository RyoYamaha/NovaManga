



import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { ChapterService } from '../chapter/chapter.service';
import { CloudinaryService } from '../../../common/cloudinary/cloudinary.service';
import { isCommunityTranslationVisible } from '../content/content-visibility';
import { UnlockService } from '../../reading/unlock/unlock.service';
import { AiContentModerationService } from '../content/ai-content-moderation.service';




const MAX_PDF_PAGES = 200;


const loadPdfJs = new Function(
  'return import("pdfjs-dist/legacy/build/pdf.mjs")',
) as () => Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')>;

@Injectable()
export class NovelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chapterService: ChapterService,
    private readonly cloudinary: CloudinaryService,
    private readonly unlockService: UnlockService,
    private readonly aiContentModerationService: AiContentModerationService,
  ) { }





  // Lưu nội dung chữ của một chapter Novel, gửi văn bản cho AI kiểm duyệt sơ bộ,
  // rồi đưa chapter về trạng thái chờ Admin duyệt.
  async setChapterText(chapterId: string, uploaderId: string, textBody: string) {
    const chapter = await this.prisma.chapter.findUnique({
      where: { id: chapterId },
      include: {
        content: {
          select: { type: true },
        },
      },
    });
    if (!chapter) {
      throw new BadRequestException('Không tìm thấy Chapter');
    }

    await this.chapterService.verifyOwnership(chapter.contentId, uploaderId);
    if (chapter.content.type !== 'Novel') {
      throw new BadRequestException('Chỉ có thể lưu nội dung text cho Novel');
    }



    // Tạo nội dung chapter nếu chưa có, hoặc cập nhật văn bản đã lưu.
    const result = await this.prisma.chapterContent.upsert({
      where: { chapterId },
      update: { textBody },
      create: { chapterId, textBody },
    });

    // Xóa các trang ảnh cũ vì chapter này đang được lưu bằng nội dung chữ.
    await this.prisma.chapterPage.deleteMany({ where: { chapterId } });



    // Gửi số chapter, tiêu đề và văn bản chapter cho dịch vụ AI kiểm duyệt.
    const aiModeration = await this.aiContentModerationService.reviewNovelChapter(
      chapter.number,
      chapter.title,
      textBody,
    );
    // Lưu kết quả AI và yêu cầu Admin kiểm tra lại trước khi xuất bản.
    await this.prisma.chapter.update({
      where: { id: chapterId },
      data: {
        moderationStatus: 'PendingReview',
        publishedAt: null,
        aiModerationStatus: aiModeration.status,
        aiModerationReason: aiModeration.reason,
        aiModeratedAt: aiModeration.checkedAt,
      },
    });

    return result;
  }





  async setChapterFromPdf(chapterId: string, uploaderId: string, pdfBuffer: Buffer) {

    // KIỂM TRA CHAPTER, QUYỀN SỞ HỮU VÀ LOẠI NỘI DUNG
    const chapter = await this.prisma.chapter.findUnique({
      where: { id: chapterId },
      include: {
        content: {
          select: { type: true },
        },
      },
    });

    if (!chapter){
      throw new BadRequestException('Không tìm thấy Chapter');
    }
    await this.chapterService.verifyOwnership(chapter.contentId, uploaderId);
    if (chapter.content.type !== 'Novel') {
      throw new BadRequestException('Chỉ có thể lưu PDF cho Novel');
    }

    // XÁC NHẬN DỮ LIỆU TẢI LÊN LÀ FILE PDF
    if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.toString('ascii', 0, 5) !== '%PDF-') {
      throw new BadRequestException('Tệp tải lên không phải là PDF hợp lệ');
    }

    // KHỞI TẠO PDF.JS VÀ CANVAS ĐỂ ĐỌC VÀ RENDER TỪNG TRANG
    const pdfjs = await loadPdfJs();
    const { createCanvas } = require('@napi-rs/canvas');
    let pdf: Awaited<ReturnType<typeof pdfjs.getDocument>['promise']>;
    try {
      pdf = await pdfjs.getDocument({ data: new Uint8Array(pdfBuffer) }).promise;
      //Chuyển dữ liệu pdf sang dạng byte để pdfjs có thể nhận
      //.promise: đợi quá trình đọc pdf hoàn thất
    } catch {
      throw new BadRequestException('Tệp PDF bị hỏng hoặc không thể đọc');
    }

    // TỪ CHỐI PDF VƯỢT QUÁ GIỚI HẠN SỐ TRANG
    if (pdf.numPages > MAX_PDF_PAGES) {
      await pdf.destroy();

      throw new BadRequestException(`PDF không được vượt quá ${MAX_PDF_PAGES} trang`);
    }
    // LƯU TẠM URL ẢNH TỪNG TRANG VÀ NỘI DUNG TEXT TRÍCH XUẤT
    const uploadedUrls: string[] = [];
    const extractedText: string[] = [];

    try {
      // DUYỆT TỪNG TRANG ĐỂ TRÍCH XUẤT TEXT VÀ TẠO ẢNH
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) { //duyệt hết trang pdf người dùng gửi lên

        const page = await pdf.getPage(pageNumber);
        // LẤY VĂN BẢN TRÊN TRANG VÀ GHÉP THÀNH MỘT CHUỖI
        const textContent = await page.getTextContent();



        extractedText.push( //đẩu toàn bộ itemt vào mảng đã tạo trước
          textContent.items
            .map((item) => { //duyệt từng phần tử
                if ('str' in item) { //nếu có str thì lấy nội dung text
                  return item.str;
                } else {
                  return '';
                }
              })
            .filter(Boolean)
            .join(' '), //ghép tất cả item thành chuỗi duy nhất ngăn cách bằng ' '

        );

        // RENDER TRANG PDF THÀNH ẢNH VÀ TẢI LÊN CLOUDINARY
        const initialViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(2000 / initialViewport.width, 2000 / initialViewport.height);

        const viewport = page.getViewport({ scale });

        const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));

        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        const pageImage = canvas.toBuffer('image/png');
        canvas.width = 0;
        canvas.height = 0;
        uploadedUrls.push( await this.cloudinary.uploadImage(pageImage, `novamanga/novel-chapters/${chapterId}`));
      }
    } finally {
      await pdf.destroy();
    }


    // GHÉP TEXT CỦA TẤT CẢ CÁC TRANG THÀNH NỘI DUNG CHAPTER
    const textBody = extractedText.join('\n').trim();


    // THAY THẾ ẢNH TRANG CŨ, LƯU ẢNH MỚI VÀ LƯU TEXT TRONG CÙNG TRANSACTION
    await this.prisma.$transaction([

      this.prisma.chapterPage.deleteMany({ where: { chapterId } }),

      this.prisma.chapterPage.createMany({
        data: uploadedUrls.map((imageUrl, index) => ({
          chapterId,
          pageNumber: index + 1,
          imageUrl,
        })),
      }),


      this.prisma.chapterContent.upsert({
        where: { chapterId },
        update: { textBody },
        create: { chapterId, textBody },
      }),
    ]);


    // GỬI TEXT ĐÃ TRÍCH XUẤT CHO AI KIỂM DUYỆT NỘI DUNG CHAPTER
    const aiModeration = await this.aiContentModerationService.reviewNovelChapter(
      chapter.number,
      chapter.title,
      textBody,
    );

    // ĐẶT CHAPTER VÀO HÀNG CHỜ DUYỆT VÀ LƯU KẾT QUẢ AI
    await this.prisma.chapter.update({
      where: { id: chapterId },
      data: {
        moderationStatus: 'PendingReview',
        publishedAt: null,
        aiModerationStatus: aiModeration.status,
        aiModerationReason: aiModeration.reason,
        aiModeratedAt: aiModeration.checkedAt,
      },
    });

    // TRẢ SỐ TRANG ĐÃ ĐƯỢC TẠO
    return { pagesCreated: uploadedUrls.length };
  }


  async getChapterPages(chapterId: string, userId?: string) {
    const chapter = await this.prisma.chapter.findUnique({
      where: { id: chapterId },
      select: {
        number: true,
        moderationStatus: true,
        content: {
          select: {
            id: true,
            ownershipTier: true,
            publicationStatus: true,
            publisherHidden: true,
            pricingType: true,
            purchaseMode: true,
            priceCoins: true,
            freeChapters: true,
            parentContent: {
              select: {
                publicationStatus: true,
                pricingType: true,
                pricingChangedAt: true,
              },
            },
          },
        },
      },
    });
    if ( !chapter || chapter.moderationStatus !== 'Published' || !isCommunityTranslationVisible(chapter.content)) {
      throw new NotFoundException('Chapter không tồn tại hoặc chưa được xuất bản');
    }
    await this.unlockService.assertChapterAccess(userId, chapter);
    return this.prisma.chapterPage.findMany({
      where: { chapterId },
      orderBy: { pageNumber: 'asc' },
    });
  }


  async getChapterText(chapterId: string, userId?: string) {


    const chapter = await this.prisma.chapter.findUnique({
      where: { id: chapterId },
      select: {
        number: true,
        moderationStatus: true,
        content: {
          select: {
            id: true,
            ownershipTier: true,
            publicationStatus: true,
            publisherHidden: true,
            pricingType: true,
            purchaseMode: true,
            priceCoins: true,
            freeChapters: true,
            parentContent: {
              select: {
                publicationStatus: true,
                pricingType: true,
                pricingChangedAt: true,
              },
            },
          },
        },
      },
    });
    if ( !chapter || chapter.moderationStatus !== 'Published' || !isCommunityTranslationVisible(chapter.content)) {
      throw new NotFoundException('Chapter không tồn tại hoặc chưa được xuất bản');
    }


    await this.unlockService.assertChapterAccess(userId, chapter);

    const content = await this.prisma.chapterContent.findUnique({ where: { chapterId } });
    if (!content) {
      throw new BadRequestException('Chapter chưa có nội dung text');
    }
    return content;
  }




  async getChapterTextForAuthor(chapterId: string, uploaderId: string) {

    const chapter = await this.prisma.chapter.findUnique({ where: { id: chapterId } });
    if (!chapter) {
      throw new NotFoundException('Không tìm thấy Chapter');
    }
    await this.chapterService.verifyOwnership(chapter.contentId, uploaderId);


    const content = await this.prisma.chapterContent.findUnique({ where: { chapterId } });
    if (content !== null && content !== undefined) {
        return content;
      } else {
        return {
          chapterId: chapterId,
          textBody: '',
        };
      }
  }



  async getChapterPagesForAuthor(chapterId: string, uploaderId: string) {

    const chapter = await this.prisma.chapter.findUnique({ where: { id: chapterId } });
    if (!chapter){
      throw new NotFoundException('Không tìm thấy Chapter');
    }
    await this.chapterService.verifyOwnership(chapter.contentId, uploaderId);

    return this.prisma.chapterPage.findMany({
      where: { chapterId },
      orderBy: { pageNumber: 'asc' },
    });
  }

}

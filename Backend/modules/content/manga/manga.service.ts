import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { ChapterService } from '../chapter/chapter.service';
import { CloudinaryService } from '../../../common/cloudinary/cloudinary.service';
import { isCommunityTranslationVisible } from '../content/content-visibility';
import { UnlockService } from '../../reading/unlock/unlock.service';

export interface UploadedImageFile {
  buffer: Buffer;
}

@Injectable()
export class MangaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chapterService: ChapterService,
    private readonly cloudinary: CloudinaryService,
    private readonly unlockService: UnlockService,
  ) {}




  async uploadChapterPages(chapterId: string, uploaderId: string, files: UploadedImageFile[]) {

    if (!files?.length) {
      throw new BadRequestException('Phải tải lên ít nhất một ảnh cho Chapter');
    }
    const chapter = await this.prisma.chapter.findUnique({where: { id: chapterId }});
    if (!chapter) {
      throw new NotFoundException('Không tìm thấy Chapter');
    }
    await this.chapterService.verifyOwnership(chapter.contentId, uploaderId);
    
    const uploadedUrls = await Promise.all(files.map((file) => this.cloudinary.uploadImage(file.buffer, `novamanga/chapters/${chapterId}`)),);
    
    const lastPage = await this.prisma.chapterPage.findFirst({ where: { chapterId }, orderBy: { pageNumber: 'desc' },
    select: { pageNumber: true }});
    let firstPageNumber = 1;
    if (lastPage !== null) {
      firstPageNumber = lastPage.pageNumber + 1;
    }
    const pages = await this.prisma.$transaction(
      uploadedUrls.map((imageUrl, index) =>
        this.prisma.chapterPage.create({
          data: { chapterId, pageNumber: firstPageNumber + index, imageUrl },
        }),
      ),
      { timeout: 15000 },
    );
    await this.prisma.chapter.update({ where: { id: chapterId }, data: { moderationStatus: 'PendingReview', publishedAt: null },});

    return pages;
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
    if ( !chapter || chapter.moderationStatus !== 'Published' || !isCommunityTranslationVisible(chapter.content))
    {
      throw new NotFoundException('Chapter không tồn tại hoặc chưa được xuất bản');
    }
    await this.unlockService.assertChapterAccess(userId, chapter);

    return this.prisma.chapterPage.findMany({where: { chapterId }, orderBy: { pageNumber: 'asc' },});
  }


  async getChapterPagesForAuthor(chapterId: string, uploaderId: string) {

    const chapter = await this.prisma.chapter.findUnique({ where: { id: chapterId } });
    if (!chapter){
      throw new NotFoundException('Không tìm thấy Chapter');
      }
    await this.chapterService.verifyOwnership(chapter.contentId, uploaderId);
    return this.prisma.chapterPage.findMany({ where: { chapterId }, orderBy: { pageNumber: 'asc' },});
  }


  async deleteChapterPage(chapterId: string, pageId: string, uploaderId: string) {
    const chapter = await this.prisma.chapter.findUnique({ where: { id: chapterId } });
    if (!chapter) throw new NotFoundException('Không tìm thấy Chapter');
    await this.chapterService.verifyOwnership(chapter.contentId, uploaderId);

    const page = await this.prisma.chapterPage.findUnique({
      where: { id: pageId },
    });
    if (!page || page.chapterId !== chapterId) {
      throw new NotFoundException('Không tìm thấy trang ảnh này trong Chapter');
    }


    await this.prisma.chapterPage.delete({
      where: { id: pageId },
    });

    await this.prisma.chapter.update({
      where: { id: chapterId },
      data: { moderationStatus: 'PendingReview', publishedAt: null },
    });

    return { message: 'Đã xóa trang thành công' };
  }





  async reorderChapterPages(chapterId: string, uploaderId: string, pageIds: string[]) {

    const chapter = await this.prisma.chapter.findUnique({ where: { id: chapterId } });
    if (!chapter){
        throw new NotFoundException('Không tìm thấy Chapter');
      }
    await this.chapterService.verifyOwnership(chapter.contentId, uploaderId);

    const existingPages = await this.prisma.chapterPage.findMany({where: { chapterId }, select: { id: true, pageNumber: true },});


    if (!Array.isArray(pageIds) || pageIds.length !== existingPages.length) {
      throw new BadRequestException('Danh sách ID trang không hợp lệ hoặc không đầy đủ');
    }
    const existingPageIds = new Set<string>();

    let highestPageNumber = 0;
    for (const page of existingPages) {
      existingPageIds.add(page.id);
      if (page.pageNumber > highestPageNumber) {
        highestPageNumber = page.pageNumber;
      }

    }
    const requestedPageIds = new Set<string>();

    for (const pageId of pageIds) {

      if (!existingPageIds.has(pageId) || requestedPageIds.has(pageId)) {
        throw new BadRequestException('Danh sách ID trang không hợp lệ hoặc không đầy đủ');
      }

      requestedPageIds.add(pageId);
    }

    const temporaryStart = highestPageNumber + 1;





    await this.prisma.$transaction(async (transaction) => {
      for (let index = 0; index < pageIds.length; index++) {
        await transaction.chapterPage.update({
          where: { id: pageIds[index] },
          data: { pageNumber: temporaryStart + index },
        });
      }

      for (let index = 0; index < pageIds.length; index++) {
        await transaction.chapterPage.update({
          where: { id: pageIds[index] },
          data: { pageNumber: index + 1 },
        });
      }
    }, { timeout: 15000 });


    await this.prisma.chapter.update({ where: { id: chapterId },data: { moderationStatus: 'PendingReview', publishedAt: null },});

    return { message: 'Đã cập nhật thứ tự trang thành công' };
  }


  async replaceChapterPageImage(chapterId: string, pageId: string, userId: string, file: UploadedImageFile) {
    if (!file) throw new BadRequestException('Vui lòng chọn ảnh mới');

    const chapter = await this.prisma.chapter.findUnique({ where: { id: chapterId } });
    if (!chapter) throw new NotFoundException('Chapter không tồn tại');
    await this.chapterService.verifyOwnership(chapter.contentId, userId);

    const existing = await this.prisma.chapterPage.findUnique({ where: { id: pageId } });
    if (!existing || existing.chapterId !== chapterId) {
      throw new NotFoundException('Trang ảnh không tồn tại trong chapter này');
    }

    const newImageUrl = await this.cloudinary.uploadImage(file.buffer, `novamanga/chapters/${chapterId}`);

    await this.prisma.chapterPage.update({
      where: { id: pageId },
      data: { imageUrl: newImageUrl },
    });

    await this.prisma.chapter.update({
      where: { id: chapterId },
      data: { moderationStatus: 'PendingReview', publishedAt: null },
    });

    return { message: 'Đã thay thế ảnh thành công', newImageUrl };
  }
}
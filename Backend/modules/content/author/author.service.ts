import { Injectable, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { ContentService } from '../content/content.service';
import { CreateFanTranslationDto } from './dto/create-fan-translation.dto';
import { OwnershipTier, PublicationStatus } from '../../../common/constants/content.enum';
import { CreateOriginalContentDto } from './dto/create-original-content.dto';
import { UpdateContentDto } from '../content/dto/update-content.dto';

import { CloudinaryService } from '../../../common/cloudinary/cloudinary.service';

@Injectable()
export class AuthorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contentService: ContentService,
    private readonly cloudinary: CloudinaryService,
  ) {}





  async browseLicensedContents(search?: string) {
    return this.prisma.content.findMany({where: { ownershipTier: OwnershipTier.Licensed, publicationStatus: PublicationStatus.Published,
        pricingType: 'free',
        allowCommunityTranslation: true,
        ...(search && { title: { contains: search } }),
      },
      select: {
        id: true,
        title: true,
        type: true,
        coverImageUrl: true,
        synopsis: true,
        pricingType: true,
        priceCoins: true,
        freeChapters: true,
        allowCommunityTranslation: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }


  async createFanTranslation(userId: string, dto: CreateFanTranslationDto) {


    return this.contentService.createContent(
      dto,
      userId,
      OwnershipTier.FanTranslation,
      undefined,
      dto.parentContentId,
    );
  }


  async getMyTranslations(userId: string) {
    return this.prisma.content.findMany({
      where: { uploaderId: userId, ownershipTier: OwnershipTier.FanTranslation },
      include: { parentContent: { select: { id: true, title: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }


  async getMyContents(userId: string) {
    return this.prisma.content.findMany({
      where: { uploaderId: userId },
      include: {
        parentContent: { select: { id: true, title: true } },
        genres: { include: { genre: true } },
        tags: { include: { tag: true } },
        _count: { select: { chapters: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }


  async getAuthorContentDetail(userId: string, contentId: string) {
    const content = await this.prisma.content.findUnique({
      where: { id: contentId },
      include: {
        mangaDetail: true,
        novelDetail: true,
        genres: { include: { genre: true } },
        tags: { include: { tag: true } },
        chapters: { orderBy: { number: 'asc' } },
        uploader: { select: { id: true, username: true } },
        parentContent: { select: { id: true, title: true } },
      },
    });

    if (!content) throw new NotFoundException('Không tìm thấy Content');
    if (content.uploaderId !== userId) {
      throw new ForbiddenException('Không có quyền xem chi tiết truyện này trong khu vực Author');
    }

    return content;
  }


  async updateContent(userId: string, contentId: string, dto: UpdateContentDto) {
    return this.contentService.updateContent(contentId, userId, dto);
  }

  async deleteContent(userId: string, contentId: string) {
    return this.contentService.softDeleteOwnedContent(contentId, userId);
  }


  async resubmitTranslation(userId: string, contentId: string) {
    return this.contentService.resubmit(contentId, userId);
  }

  async getDashboardStats(userId: string) {
    const allContents = await this.prisma.content.findMany({
      where: { uploaderId: userId },
      select: { id: true, title: true, type: true, ownershipTier: true, publicationStatus: true },
    });

    const contentIds = allContents.map((t) => t.id);

    const [bookmarkCount, ratingAgg, commentCount] = await Promise.all([
      this.prisma.bookmark.count({ where: { contentId: { in: contentIds } } }),
      this.prisma.rating.aggregate({
        where: { contentId: { in: contentIds } },
        _avg: { score: true },
        _count: true,
      }),
      this.prisma.comment.count({ where: { contentId: { in: contentIds } } }),
    ]);

    const translations = allContents.filter((c) => c.ownershipTier === OwnershipTier.FanTranslation);
    const originals = allContents.filter((c) => c.ownershipTier === OwnershipTier.Original);

    return {
      totalContents: allContents.length,
      totalTranslations: translations.length,
      totalOriginals: originals.length,
      translations,
      contents: allContents,
      bookmarkCount,
      averageRating: ratingAgg._avg.score ?? 0,
      ratingCount: ratingAgg._count,
      commentCount,
    };
  }

  async createOriginalContent(userId: string, dto: CreateOriginalContentDto) {
    return this.contentService.createContent(
      dto,
      userId,
      OwnershipTier.Original,
    );
  }

  async uploadCoverImage(file: Express.Multer.File) {
    const result = await this.cloudinary.uploadImage(file.buffer, 'covers');
    return { url: result };
  }
}

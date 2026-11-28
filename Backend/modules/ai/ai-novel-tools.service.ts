import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MAX_AI_SEARCH_RESULTS } from './ai.constants';
import { communityTranslationVisibilityWhere } from '../content/content/content-visibility';

type NovelSort = 'rating' | 'newest' | 'chapters';

interface NovelSearchFilters {
  genre?: string;
  tag?: string;
  storyStatus?: 'Ongoing' | 'Completed' | 'Hiatus';
  sortBy?: NovelSort;
}

@Injectable()
export class AiNovelToolsService {
  constructor(private readonly prisma: PrismaService) {}

  async getNovelInfo(novelId: string) {
    const novel = await this.prisma.content.findFirst({
      where: { ...this.publicNovelWhere(), id: novelId },
      select: {
        id: true,
        title: true,
        synopsis: true,
        storyStatus: true,
        pricingType: true,
        purchaseMode: true,
        priceCoins: true,
        freeChapters: true,
        publisher: { select: { organizationName: true } },
        genres: { select: { genre: { select: { name: true } } } },
        tags: { select: { tag: { select: { name: true } } } },
      },
    });

    if (!novel) return { found: false };


    const [chapterCount, rating, views] = await Promise.all([

      this.prisma.chapter.count({
        where: { contentId: novel.id, moderationStatus: 'Published' },
      }),

      this.prisma.rating.aggregate({
        where: { contentId: novel.id },
        _avg: { score: true },
        _count: { score: true },
      }),

      this.prisma.chapterRead.count({
        where: { chapter: { contentId: novel.id, moderationStatus: 'Published' } },
      }),
    ]);

    return {
      found: true,
      title: novel.title,
      synopsis: novel.synopsis,
      storyStatus: novel.storyStatus,
      genres: novel.genres.map(({ genre }) => genre.name),
      tags: novel.tags.map(({ tag }) => tag.name),
      chapterCount,
      freeChapters: novel.freeChapters,
      pricingType: novel.pricingType,
      purchaseMode: novel.purchaseMode,
      purchaseCostCoins: novel.pricingType === 'paid' ? novel.priceCoins : 0,
      ...(novel.publisher?.organizationName
        ? { publisher: novel.publisher.organizationName }
        : {}),
      ratingAverage: rating._avg.score,
      ratingCount: rating._count.score,
      completedChapterReads: views,
    };
  }


  async searchNovels(filters: NovelSearchFilters) {


    const where = {
      ...this.publicNovelWhere(),
      ...(filters.genre
        ? { genres: { some: { genre: { name: { contains: filters.genre } } } } }
        : {}),
      ...(filters.tag
        ? { tags: { some: { tag: { name: { contains: filters.tag } } } } }
        : {}),
      ...(filters.storyStatus ? { storyStatus: filters.storyStatus } : {}),
    };


    const candidates = await this.prisma.content.findMany({
      where,
      select: {
        id: true,
        title: true,
        synopsis: true,
        ownershipTier: true,
        storyStatus: true,
        pricingType: true,
        purchaseMode: true,
        priceCoins: true,
        freeChapters: true,
        createdAt: true,
        genres: { select: { genre: { select: { name: true } } } },
        tags: { select: { tag: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });


    const contentIds = candidates.map(({ id }) => id);
    const [ratings, chapterCounts] = contentIds.length
      ? await Promise.all([
          this.prisma.rating.groupBy({
            by: ['contentId'],
            where: { contentId: { in: contentIds } },
            _avg: { score: true },
            _count: { score: true },
          }),
          this.prisma.chapter.groupBy({
            by: ['contentId'],
            where: {
              contentId: { in: contentIds },
              moderationStatus: 'Published',
            },
            _count: { id: true },
          }),
        ])
      : [[], []];





    const ratingByContentId = new Map(
      ratings.map((rating) => [
        rating.contentId,
        { average: rating._avg.score, count: rating._count.score },
      ]),
    );

    const chaptersByContentId = new Map(
      chapterCounts.map(({ contentId, _count }) => [contentId, _count.id]),
    );




    const items = candidates.map((novel) => ({
      id: novel.id,
      title: novel.title,
      synopsis: novel.synopsis,
      isLicensed: novel.ownershipTier === 'Licensed',
      storyStatus: novel.storyStatus,
      genres: novel.genres.map(({ genre }) => genre.name),
      tags: novel.tags.map(({ tag }) => tag.name),
      chapterCount: chaptersByContentId.get(novel.id) ?? 0,
      freeChapters: novel.freeChapters,
      pricingType: novel.pricingType,
      purchaseMode: novel.purchaseMode,
      purchaseCostCoins: novel.pricingType === 'paid' ? novel.priceCoins : 0,
      ratingAverage: ratingByContentId.get(novel.id)?.average ?? null,
      ratingCount: ratingByContentId.get(novel.id)?.count ?? 0,
      createdAt: novel.createdAt,
    }));


    if (filters.sortBy === 'rating') {
      items.sort(




        (first, second) =>
          (second.ratingAverage ?? 0) - (first.ratingAverage ?? 0) ||
          second.ratingCount - first.ratingCount,
      );
    } else if (filters.sortBy === 'chapters') {
      items.sort((first, second) => second.chapterCount - first.chapterCount);
    } else if (filters.sortBy !== 'newest') {
      items.sort(
        (first, second) =>
          Number(second.isLicensed) - Number(first.isLicensed) ||



          (second.ratingAverage ?? 0) - (first.ratingAverage ?? 0),
      );
    }


    return {
      items: items
        .slice(0, MAX_AI_SEARCH_RESULTS)
        .map(({ title }) => ({ title })),
    };
  }

  async getSimilarNovels(novelId: string) {

    const source = await this.prisma.content.findFirst({
      where: { ...this.publicNovelWhere(), id: novelId },
      select: {
        id: true,
        genres: { select: { genreId: true } },
        tags: { select: { tagId: true } },
      },
    });
    if (!source) return { found: false, items: [] };

    const genreIds = source.genres.map(({ genreId }) => genreId);
    const tagIds = source.tags.map(({ tagId }) => tagId);
    if (!genreIds.length && !tagIds.length) return { found: true, items: [] };

    const where = {
      ...this.publicNovelWhere(),
      id: { not: source.id },
      OR: [
        ...(genreIds.length ? [{ genres: { some: { genreId: { in: genreIds } } } }] : []),
        ...(tagIds.length ? [{ tags: { some: { tagId: { in: tagIds } } } }] : []),
      ],
    };

    const candidates = await this.prisma.content.findMany({
      where,
      select: {
        id: true,
        title: true,
        synopsis: true,
        ownershipTier: true,
        storyStatus: true,
        freeChapters: true,
        pricingType: true,
        purchaseMode: true,
        priceCoins: true,
        genres: { select: { genre: { select: { name: true } } } },
        tags: { select: { tag: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });


    const ratings = candidates.length



      ? await this.prisma.rating.groupBy({
          by: ['contentId'],
          where: { contentId: { in: candidates.map(({ id }) => id) } },
          _avg: { score: true },
          _count: { score: true },
        })
      : [];


    const ratingById = new Map(
      ratings.map((rating) => [
        rating.contentId,
        { average: rating._avg.score, count: rating._count.score },
      ]),
    );



    const items = candidates.map((novel) => ({


        id: novel.id,
        title: novel.title,
        synopsis: novel.synopsis,
        isLicensed: novel.ownershipTier === 'Licensed',
        storyStatus: novel.storyStatus,
        genres: novel.genres.map(({ genre }) => genre.name),
        tags: novel.tags.map(({ tag }) => tag.name),
        freeChapters: novel.freeChapters,
        pricingType: novel.pricingType,
        purchaseMode: novel.purchaseMode,
        purchaseCostCoins: novel.pricingType === 'paid' ? novel.priceCoins : 0,
        ratingAverage: ratingById.get(novel.id)?.average ?? null,
        ratingCount: ratingById.get(novel.id)?.count ?? 0,
      }));
    items.sort(

      (first, second) =>
        Number(second.isLicensed) - Number(first.isLicensed) ||
        (second.ratingAverage ?? 0) - (first.ratingAverage ?? 0) ||
        second.ratingCount - first.ratingCount,
    );

    return {
      found: true,
      items: items
        .slice(0, MAX_AI_SEARCH_RESULTS)
        .map(({ title }) => ({ title })),
    };
  }

  private publicNovelWhere() {
    return {
      type: 'Novel',
      publicationStatus: 'Published',
      AND: [communityTranslationVisibilityWhere()],
    };
  }
}

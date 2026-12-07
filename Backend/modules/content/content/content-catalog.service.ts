import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { QueryContentDto } from './dto/query-content.dto';
import { QueryCatalogSortDto } from './dto/query-catalog-sort.dto';
import { PublicationStatus } from '../../../common/constants/content.enum';
import {
  communityTranslationVisibilityWhere,
  isCommunityTranslationVisible,
} from './content-visibility';
import { ContentDiscoveryService } from './content-discovery.service';

@Injectable()
export class ContentCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contentDiscoveryService: ContentDiscoveryService,
  ) {}




  async findAll(contentQuery: QueryContentDto) {

    // LẤY SỐ TRANG VÀ SỐ CONTENT MỖI TRANG TỪ QUERY
    const pageNumber = contentQuery.page;
    const pageSize = contentQuery.limit;

    // TẠO ĐIỀU KIỆN LỌC CONTENT THEO CÁC THAM SỐ NGƯỜI DÙNG GỬI LÊN
    const contentFilter: Prisma.ContentWhereInput = {};

    // Chỉ hiển thị truyện đang phát hành trong catalog công khai.
    contentFilter.publicationStatus = PublicationStatus.Published

    // ÁP DỤNG QUY TẮC HIỂN THỊ ĐỐI VỚI BẢN DỊCH CỘNG ĐỒNG
    contentFilter.AND = [communityTranslationVisibilityWhere()];

    // BỔ SUNG CÁC ĐIỀU KIỆN LỌC NẾU QUERY CÓ TRUYỀN
    if (contentQuery.type) { contentFilter.type = contentQuery.type;}
    if (contentQuery.ownershipTier) { contentFilter.ownershipTier = contentQuery.ownershipTier; }
    // TÌM TỪ KHÓA TRONG TIÊU ĐỀ CONTENT
    if (contentQuery.search) { contentFilter.title = { contains: contentQuery.search };}
    // CHỈ LẤY CONTENT CÓ GẮN THỂ LOẠI HOẶC TAG ĐƯỢC CHỌN
    if (contentQuery.genreId) { contentFilter.genres = { some: { genreId: contentQuery.genreId } };}
    if (contentQuery.tagId) { contentFilter.tags = { some: { tagId: contentQuery.tagId } };}

    // LẤY DANH SÁCH CONTENT CỦA TRANG HIỆN TẠI VÀ ĐẾM TỔNG KẾT QUẢ CÙNG LÚC
    const [contentItems, totalContentCount] = await Promise.all([
      // LẤY CONTENT THEO ĐIỀU KIỆN LỌC, SẮP XẾP MỚI NHẤT TRƯỚC VÀ PHÂN TRANG
      this.prisma.content.findMany({ where: contentFilter,
        skip: (pageNumber - 1) * pageSize,
        take: pageSize, //quy định số bản ghi tối đa muốn lấy từ database
        orderBy: { createdAt: 'desc' },
        // LẤY KÈM THỂ LOẠI, TAG VÀ THÔNG TIN CƠ BẢN CỦA NGƯỜI ĐĂNG
        include: {
          genres: { include: { genre: true } },
          tags: { include: { tag: true } },
          uploader: { select: { id: true, username: true } },
        },
      }),

      // ĐẾM TỔNG SỐ CONTENT KHỚP ĐIỀU KIỆN ĐỂ TÍNH THÔNG TIN PHÂN TRANG
      this.prisma.content.count({ where: contentFilter }),
    ]);

    // TRẢ DANH SÁCH CONTENT VÀ THÔNG TIN PHÂN TRANG VỀ CHO API
    return {
      items: contentItems,
      meta: {
        page: pageNumber,
        limit: pageSize,
        total: totalContentCount,
        totalPages: Math.ceil(totalContentCount / pageSize),
      },
    };
  }



  async findOne(contentId: string) {
    const content = await this.prisma.content.findUnique({
      where: { id: contentId },
      include: {
        genres: { include: { genre: true } },
        tags: { include: { tag: true } },
        chapters: { orderBy: { number: 'asc' }},
        uploader: { select: { id: true, username: true } },
        publisher: true,
        parentContent: {
          select: {
            id: true,
            title: true,
            publicationStatus: true,
            pricingType: true,
            pricingChangedAt: true,
          },
        },
      },
    });

    if (!content || content.publicationStatus !== PublicationStatus.Published) {
      throw new NotFoundException('Content không tồn tại hoặc không được hiển thị');
    }
    if (!isCommunityTranslationVisible(content)) {
      throw new NotFoundException('Content không tồn tại hoặc không được hiển thị');
    }
    return content;
  }




  async getGenres() {
    return this.prisma.genre.findMany({ orderBy: { name: 'asc' } });
  }



  async getTags(sortOrder: QueryCatalogSortDto['sort'] = 'name') {

    const tags = await this.prisma.tag.findMany({ orderBy: { name: 'asc' } });


    if (sortOrder !== 'popular') return tags;





    const recentContentReadCounts = await this.contentDiscoveryService.getRecentContentReadCounts();


    const contentIds = recentContentReadCounts.map((contentReadCount) => contentReadCount.contentId);


      let contentTagAssociations = [];


      if (contentIds.length > 0) {
          contentTagAssociations = await this.prisma.contentTag.findMany({ where: { contentId: {in: contentIds,},},

            select: { contentId: true, tagId: true,},});
      }







    const activeReadersByContentId = new Map(
      recentContentReadCounts.map((contentReadCount) => [contentReadCount.contentId, contentReadCount.activeReaderCount,]),
    );


    const activeReadsByTagId = new Map<string, number>();

    for (const contentTagAssociation of contentTagAssociations) {

      const activeReaders = activeReadersByContentId.get(contentTagAssociation.contentId) ?? 0;
      const currentActiveReads = activeReadsByTagId.get(contentTagAssociation.tagId) ?? 0;
      activeReadsByTagId.set(contentTagAssociation.tagId, currentActiveReads + activeReaders);


      // Ví dụ: Truyện A có 50 độc giả, Truyện B có 30 độc giả.
      // Cả hai đều gắn Tag Action nên điểm của Action bằng 80.
      // Lần 1: 0 + 50 = 50 (Truyện A)
      // Lần 2: 50 + 30 = 80 (Truyện B)
      // Vòng for chạy theo số lượng phần tử trong contentTagAssociations.
    }



    return tags
      .map((tag) => ({
        id: tag.id,
        name: tag.name,
        activeReads: activeReadsByTagId.get(tag.id) ?? 0,
      }))
      .sort((firstTag, secondTag) => secondTag.activeReads - firstTag.activeReads || firstTag.name.localeCompare(secondTag.name),);
      //.map() — Thêm activeReads vào mỗi Tag.
      //.sort() — Sắp xếp Tag theo độ phổ bi++ến giảm dần.
      //|| firstTag.name.localeCompare(secondTag.name) — Nếu bằng điểm thì sắp xếp theo tên A → Z.
  }



  async getPublishers(sortOrder: QueryCatalogSortDto['sort'] = 'name') {



    const publisherRecords = await this.prisma.publisher.findMany({
      where: { contents: { some: { publicationStatus: PublicationStatus.Published } } },

      select: {
        id: true,
        organizationName: true,
        contents: {
          where: { publicationStatus: PublicationStatus.Published },
          select: { id: true },
        },
      },
      orderBy: { organizationName: 'asc' },
    });



    if (sortOrder !== 'popular') {

      return publisherRecords.map((publisherRecord) => ({
        id: publisherRecord.id,
        organizationName: publisherRecord.organizationName,
        publishedContentCount: publisherRecord.contents.length,
      }));
    }




    const recentContentReadCounts =
      await this.contentDiscoveryService.getRecentContentReadCounts();


    const activeReadersByContentId = new Map( recentContentReadCounts.map((contentReadCount) => [ contentReadCount.contentId, contentReadCount.activeReaderCount,]),);


    return publisherRecords.map((publisherRecord) => {
      let activeReads = 0;

      for (const publishedContent of publisherRecord.contents) {
        activeReads += activeReadersByContentId.get(publishedContent.id) ?? 0;
      }



      return {
        id: publisherRecord.id,
        organizationName: publisherRecord.organizationName,
        activeReads,
        publishedContentCount: publisherRecord.contents.length,
      };
    })

    //sort() duyệt và so sánh từng cặp phần tử để sắp xếp mảng.
      //Quy tắc của sort(): số lớn hơn thì đứng trước
      //- Kết quả âm: firstPublisher đứng trước -> tức là first lớn hơn second .
      //- Kết quả dương: secondPublisher đứng trước -> tức là second lớn hơn first.

      .sort((firstPublisher, secondPublisher) =>
        secondPublisher.activeReads - firstPublisher.activeReads
        || firstPublisher.organizationName.localeCompare(secondPublisher.organizationName),
        //nếu 2 số bằng nhau thì so sánh bằng tên của first và second
        //vd first: abc so sánh với second def , vì abc đứng trước def thì trả về âm, tức là second đứng trước

      );
  }
}

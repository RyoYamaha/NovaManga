import { Injectable, BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { ContentService } from '../content/content.service';
import { RegisterPublisherDto } from './dto/register-publisher.dto';
import { CreatePublisherContentDto } from './dto/create-publisher-content.dto';
import { OwnershipTier, PublicationStatus } from '../../../common/constants/content.enum';
import { NotificationService } from '../../community/notification/notification.service'
import { NotificationType } from '../../../common/constants/notification.enum';
import { CloudinaryService } from '../../../common/cloudinary/cloudinary.service';
import { UpdateContentDto } from '../content/dto/update-content.dto';
import { SetTranslationVisibilityDto } from './dto/set-translation-visibility.dto';

@Injectable()
export class PublisherService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contentService: ContentService,
    private readonly notificationService: NotificationService,
    private readonly cloudinary: CloudinaryService,
  ) { }

  //Đăng ký publisher 

  async register(userId: string, dto: RegisterPublisherDto, file: Express.Multer.File) {
    const existing = await this.prisma.publisher.findUnique({ where: { userId } });
    if (existing && existing.verificationStatus !== 'Rejected') {
      throw new ConflictException('Tài khoản này đã đăng ký Publisher rồi');
    }

    if (!file || !this.isValidVerificationFile(file)) {
      throw new BadRequestException('Vui lòng gửi ảnh JPEG, PNG, WebP hoặc tệp PDF hợp lệ');
    }

    const verificationDocumentUrl = await this.cloudinary.uploadFile(
      file.buffer,
      'publisher-verifications',
      file.mimetype,
    );
    const verificationDocumentPreviewUrls = file.mimetype === 'application/pdf'
      ? await this.cloudinary.uploadPdfPreviewPages(file.buffer, 'publisher-verifications')
      : [verificationDocumentUrl];
    if (existing) {
      return this.prisma.publisher.update({
        where: { userId },
        data: {
          organizationName: dto.organizationName,
          verificationDocumentUrl,
          verificationDocumentPreviewUrls,
          verificationStatus: 'Pending',
        },
      });
    }

    return this.prisma.publisher.create({
      data: {
        userId,
        organizationName: dto.organizationName,
        verificationDocumentUrl,
        verificationDocumentPreviewUrls,
        verificationStatus: 'Pending',
      },
    });
  }

  private isValidVerificationFile(file: Express.Multer.File) {
    const signatures: Record<string, (buffer: Buffer) => boolean> = {
      'image/jpeg': (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
      'image/png': (buffer) => buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
      'image/webp': (buffer) =>
        buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP',
      'application/pdf': (buffer) => buffer.toString('ascii', 0, 5) === '%PDF-',
    };
    const validateSignature = signatures[file.mimetype];
    return Boolean(validateSignature && validateSignature(file.buffer));
  }

  //tìm profile publisher 

  async getMyPublisherProfile(userId: string) {
    const publisher = await this.prisma.publisher.findUnique({ where: { userId } });
    if (!publisher) throw new NotFoundException('Chưa đăng ký Publisher');
    return publisher;
  }

  //tạo content cho publisher 

  async createContent(userId: string, dto: CreatePublisherContentDto) {
    const publisher = await this.getVerifiedPublisher(userId);
    return this.contentService.createContent( // đẩy content của id publisher đó 
      dto,
      userId,
      OwnershipTier.Licensed,
      publisher.id,
    );
  }

  //dựa vào userid của publisher, lấu ra những content tương ứng với publisher đó 
  async getMyContents(userId: string) {
    const publisher = await this.getVerifiedPublisher(userId);
    return this.prisma.content.findMany({ //tìm content với điều kiện gắn với id của publisher và sắp xếp theo thứ tự giảm dần 
      where: { publisherId: publisher.id },
      include: {
        genres: { include: { genre: true } },
        tags: { include: { tag: true } },
        _count: { select: { chapters: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getDashboardStats(userId: string) {
    const publisher = await this.getVerifiedPublisher(userId);
    const contents = await this.prisma.content.findMany({
      where: { publisherId: publisher.id, ownershipTier: OwnershipTier.Licensed },
      select: {
        id: true,
        publicationStatus: true,
        _count: { select: { chapters: true } },
      },
    });
    const contentIds = contents.map((content) => content.id);

    const [
      bookmarkCount,
      ratingAggregate,
      commentCount,
      communityTranslationCount,
      publishedCommunityTranslationCount,
    ] = await Promise.all([
      this.prisma.bookmark.count({ where: { contentId: { in: contentIds } } }),
      this.prisma.rating.aggregate({
        where: { contentId: { in: contentIds } },
        _avg: { score: true },
        _count: true,
      }),
      this.prisma.comment.count({ where: { contentId: { in: contentIds } } }),
      this.prisma.content.count({
        where: {
          parentContentId: { in: contentIds },
          ownershipTier: OwnershipTier.FanTranslation,
        },
      }),
      this.prisma.content.count({
        where: {
          parentContentId: { in: contentIds },
          ownershipTier: OwnershipTier.FanTranslation,
          publicationStatus: PublicationStatus.Published,
        },
      }),
    ]);

    return {
      totalContents: contents.length,
      publishedCount: contents.filter((content) => content.publicationStatus === PublicationStatus.Published).length,
      pendingCount: contents.filter((content) => content.publicationStatus === PublicationStatus.PendingApproval).length,
      rejectedCount: contents.filter((content) => content.publicationStatus === PublicationStatus.Rejected).length,
      totalChapters: contents.reduce((total, content) => total + content._count.chapters, 0),
      bookmarkCount,
      averageRating: ratingAggregate._avg.score,
      ratingCount: ratingAggregate._count,
      commentCount,
      communityTranslationCount,
      publishedCommunityTranslationCount,
    };
  }

  async getMyTranslations(userId: string) {
    const publisher = await this.getVerifiedPublisher(userId);
    const parentContents = await this.prisma.content.findMany({
      where: { publisherId: publisher.id, ownershipTier: OwnershipTier.Licensed },
      select: { id: true },
    });
    const parentContentIds = parentContents.map((content) => content.id);

    return this.prisma.content.findMany({
      where: {
        parentContentId: { in: parentContentIds },
        ownershipTier: OwnershipTier.FanTranslation,
      },
      select: {
        id: true,
        title: true,
        type: true,
        publicationStatus: true,
        publisherHidden: true,
        publisherHiddenReason: true,
        publisherHiddenAt: true,
        uploader: { select: { id: true, username: true } },
        parentContent: { select: { id: true, title: true } },
        _count: { select: { chapters: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // Xem chi tiết truyện của publisher (kèm tất cả các chương kể cả PendingReview)
  async getPublisherContentDetail(userId: string, contentId: string) {
    const publisher = await this.getVerifiedPublisher(userId);
    const content = await this.prisma.content.findUnique({
      where: { id: contentId },
      include: {
        mangaDetail: true,
        novelDetail: true,
        genres: { include: { genre: true } },
        tags: { include: { tag: true } },
        chapters: { orderBy: { number: 'asc' } },
        publisher: true,
      },
    });

    if (!content) throw new NotFoundException('Không tìm thấy Content');
    if (content.publisherId !== publisher.id) {
      throw new ForbiddenException('Không có quyền xem chi tiết truyện này');
    }

    return content;
  }

  async getTranslationsForContent(userId: string, contentId: string) {
    const publisher = await this.getVerifiedPublisher(userId);
    const parentContent = await this.prisma.content.findUnique({
      where: { id: contentId },
      select: { id: true, publisherId: true, ownershipTier: true },
    });

    if (!parentContent) throw new NotFoundException('Không tìm thấy Content');
    if (
      parentContent.publisherId !== publisher.id ||
      parentContent.ownershipTier !== OwnershipTier.Licensed
    ) {
      throw new ForbiddenException('Không có quyền quản lý bản dịch của Content này');
    }

    return this.prisma.content.findMany({
      where: {
        parentContentId: parentContent.id,
        ownershipTier: OwnershipTier.FanTranslation,
      },
      select: {
        id: true,
        title: true,
        type: true,
        publicationStatus: true,
        publisherHidden: true,
        publisherHiddenReason: true,
        publisherHiddenAt: true,
        uploader: { select: { id: true, username: true } },
        _count: { select: { chapters: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async setTranslationVisibility(
    userId: string,
    contentId: string,
    translationId: string,
    dto: SetTranslationVisibilityDto,
  ) {
    const publisher = await this.getVerifiedPublisher(userId);
    const reason = dto.hidden ? dto.reason?.trim() || null : null;

    return this.prisma.$transaction(async (transactionClient) => {
      const parentContent = await transactionClient.content.findUnique({
        where: { id: contentId },
        select: { id: true, publisherId: true, ownershipTier: true },
      });

      if (!parentContent) throw new NotFoundException('Không tìm thấy Content');
      if (
        parentContent.publisherId !== publisher.id ||
        parentContent.ownershipTier !== OwnershipTier.Licensed
      ) {
        throw new ForbiddenException('Không có quyền quản lý bản dịch của Content này');
      }

      const translation = await transactionClient.content.findUnique({
        where: { id: translationId },
        select: {
          id: true,
          title: true,
          uploaderId: true,
          parentContentId: true,
          ownershipTier: true,
          publicationStatus: true,
          publisherHidden: true,
        },
      });

      if (!translation || translation.parentContentId !== parentContent.id ||
          translation.ownershipTier !== OwnershipTier.FanTranslation) {
        throw new NotFoundException('Không tìm thấy bản dịch thuộc bộ truyện này');
      }
      if (translation.publicationStatus !== PublicationStatus.Published) {
        throw new ConflictException('Chỉ có thể ẩn hoặc hiện lại bản dịch đang được xuất bản');
      }
      if (translation.publisherHidden === dto.hidden) {
        return transactionClient.content.findUniqueOrThrow({
          where: { id: translation.id },
          select: {
            id: true,
            title: true,
            publicationStatus: true,
            publisherHidden: true,
            publisherHiddenReason: true,
            publisherHiddenAt: true,
          },
        });
      }

      const updatedTranslation = await transactionClient.content.update({
        where: { id: translation.id },
        data: {
          publisherHidden: dto.hidden,
          publisherHiddenReason: reason,
          publisherHiddenAt: dto.hidden ? new Date() : null,
        },
        select: {
          id: true,
          title: true,
          publicationStatus: true,
          publisherHidden: true,
          publisherHiddenReason: true,
          publisherHiddenAt: true,
        },
      });

      const notificationType = dto.hidden
        ? NotificationType.PublisherTranslationHidden
        : NotificationType.PublisherTranslationRestored;
      const notificationMessage = dto.hidden
        ? `Bản dịch "${translation.title}" đã được Publisher ẩn khỏi độc giả.${reason ? ` Lý do: ${reason}` : ''}`
        : `Bản dịch "${translation.title}" đã được Publisher cho phép hiển thị lại.`;

      await transactionClient.notification.create({
        data: {
          userId: translation.uploaderId,
          type: notificationType,
          message: notificationMessage,
        },
      });

      return updatedTranslation;
    });
  }

  // Chỉnh sửa truyện của Publisher
  async updateContent(userId: string, contentId: string, dto: UpdateContentDto) {
    // Tạm thời xác thực quyền sở hữu
    await this.getPublisherContentDetail(userId, contentId);
    return this.contentService.updateContent(contentId, userId, dto);
  }

  async deleteContent(userId: string, contentId: string) {
    const publisher = await this.getMyPublisherProfile(userId);
    const content = await this.prisma.content.findUnique({ where: { id: contentId } });
    if (!content) throw new NotFoundException('Không tìm thấy Content');
    if (content.publisherId !== publisher.id) {
      throw new ForbiddenException('Không có quyền xóa truyện này');
    }
    return this.contentService.deleteOwnedContent(contentId, userId);
  }

  // Upload ảnh bìa cho truyện
  async uploadCoverImage(file: Express.Multer.File) {
    const result = await this.cloudinary.uploadImage(file.buffer, 'covers');
    return { url: result };
  }

  //gửi lại content cho bên admin khi bị từ chối 

  async resubmitContent(userId: string, contentId: string) {
    return this.contentService.resubmit(contentId, userId);
  }

  //xác nhận publisher có tồn tại không 
  private async getVerifiedPublisher(userId: string) {
    const publisher = await this.prisma.publisher.findUnique({ where: { userId } });
    //tìm publisher xem có không
    if (!publisher) throw new NotFoundException('Chưa đăng ký Publisher');
    if (publisher.verificationStatus !== 'Approved') {
      throw new ForbiddenException('Publisher chưa được Admin xác minh, chưa thể đăng Content');
    }
    return publisher; //trả lại publisher để các function có thể sử dụng 
  }

  //hàm (method) dùng để admin update vertification của publisher 
  async approveVerification(publisherId: string) {
    const publisher = await this.prisma.publisher.update({
      where: { id: publisherId },
      data: { verificationStatus: 'Approved' },
    });
    await this.createNotificationSafely(
      publisher.userId,
      NotificationType.PublisherVerified,
      'Hồ sơ Publisher của bạn đã được xác minh.',
    );
    return publisher;
  }
  // tương tự 
  async rejectVerification(publisherId: string) {
    const publisher = await this.prisma.publisher.update({
      where: { id: publisherId },
      data: { verificationStatus: 'Rejected' },
    });
    await this.createNotificationSafely(
      publisher.userId,
      NotificationType.PublisherRejected,
      'Hồ sơ Publisher của bạn đã bị từ chối.',
    );
    return publisher;
  }
  private async createNotificationSafely(userId: string, type: NotificationType, message: string) {
    try {
      await this.notificationService.create(userId, type, message);
    } catch (error) {
      console.error('Failed to create notification', error);
    }
  }
}
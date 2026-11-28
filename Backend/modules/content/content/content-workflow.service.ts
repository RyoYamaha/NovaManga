import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateContentDto } from './dto/create-content.dto';
import { UpdateContentDto } from './dto/update-content.dto';
import { ContentPricingType, ContentPurchaseMode, OwnershipTier, PublicationStatus } from '../../../common/constants/content.enum';
import { NotificationService } from '../../community/notification/notification.service';
import { NotificationType } from '../../../common/constants/notification.enum';
import { ContentValidationService } from './content-validation.service';
import { AiContentModerationService } from './ai-content-moderation.service';

@Injectable()
export class ContentWorkflowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
    private readonly contentValidationService: ContentValidationService,
    private readonly aiContentModerationService: AiContentModerationService,
  ) {}




  async createContent( contentData: CreateContentDto, uploaderId: string, ownershipTier: OwnershipTier, publisherId?: string, parentContentId?: string) {










    this.contentValidationService.validateCreateContentInput( contentData, ownershipTier, parentContentId);




    const contentSettings = this.contentValidationService.prepareCreateContentSettings( contentData, ownershipTier );





    const genresData = this.buildCreateContentGenreRelations(contentData.genreIds);
    const tagsData = this.buildCreateContentTagRelations(contentData.tagIds);
    const aiModeration = await this.aiContentModerationService.reviewContentMetadata(
      contentData.type,
      contentData.title,
      contentData.synopsis,
    );



    const createdContent = await this.prisma.$transaction( async (transactionClient) => {






        await this.contentValidationService.validateCreateContentTransactionRules( transactionClient, uploaderId, ownershipTier,
          publisherId,parentContentId, contentSettings.pricingType,);


        return transactionClient.content.create({
          data: {
            title: contentData.title,
            synopsis: contentData.synopsis,
            aiModerationStatus: aiModeration.status,
            aiModerationReason: aiModeration.reason,
            aiModeratedAt: aiModeration.checkedAt,
            type: contentData.type,
            ownershipTier,
            publicationStatus: PublicationStatus.PendingApproval,
            coverImageUrl: contentData.coverImageUrl,
            pricingType: contentSettings.pricingType,
            purchaseMode: contentSettings.purchaseMode,
            priceCoins: contentSettings.priceCoins,
            freeChapters: contentSettings.freeChapters,
            allowCommunityTranslation: contentSettings.allowCommunityTranslation,
            uploaderId,
            publisherId,
            parentContentId,
            genres: genresData,
            tags: tagsData,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return this.prisma.content.findUniqueOrThrow({
      where: { id: createdContent.id },
      include: {
        genres: { include: { genre: true } },
        tags: { include: { tag: true } },
      },
    });
  }





  private buildCreateContentGenreRelations(genreIds?: string[]) {



    if (!genreIds) {
      return undefined;
    }




    return { create: genreIds.map((genreName) => ({ genre: { connect: { name: genreName } },})),
    } satisfies Prisma.ContentCreateInput['genres'];
    //create: tạo bản ghi quan hệ Content Genre
    //connect: liên kết bản ghi quan hệ với genre đã tồn tại

    //tóm lại : hãy duyệt từng genrename trong genreid, kết nối nó với genrename thật có sẵn trong database
  }


  private buildCreateContentTagRelations(tagIds?: string[]) {
    if (!tagIds) {
      return undefined;
    }

    return {
      create: tagIds.map((tagName) => ({
        tag: { connect: { name: tagName } },
      })),
    } satisfies Prisma.ContentCreateInput['tags'];
  }



  async updateContent(contentId: string, uploaderId: string, updateData: UpdateContentDto) {





    const content = await this.prisma.content.findUnique({ where: { id: contentId } });
    if (!content) { throw new NotFoundException('Không tìm thấy Content');}





    let nextPricingType = content.pricingType;
    if (content.ownershipTier === OwnershipTier.FanTranslation) {
      nextPricingType = ContentPricingType.Free;

    } else if (updateData.pricingType !== undefined) {
      nextPricingType = updateData.pricingType;
    }


    let nextPriceCoins = content.priceCoins;
    if (content.ownershipTier === OwnershipTier.FanTranslation) {
      nextPriceCoins = 0;
    } else if (nextPricingType === ContentPricingType.Free) {
      nextPriceCoins = 0;
    } else if (updateData.priceCoins !== undefined) {
      nextPriceCoins = updateData.priceCoins;
    }


    let nextFreeChapters = content.freeChapters;
    if (content.ownershipTier === OwnershipTier.FanTranslation) {
      nextFreeChapters = 0;
    } else if (updateData.freeChapters !== undefined) {
      nextFreeChapters = updateData.freeChapters;
    }

    let nextPurchaseMode = content.purchaseMode;
    if (
      content.ownershipTier === OwnershipTier.FanTranslation ||
      nextPricingType === ContentPricingType.Free
    ) {
      nextPurchaseMode = ContentPurchaseMode.Whole;
    } else if (updateData.purchaseMode !== undefined) {
      nextPurchaseMode = updateData.purchaseMode;
    }


    await this.contentValidationService.validateUpdateContent(
      content,
      uploaderId,
      updateData,
      nextPricingType,
      nextPriceCoins,
      nextFreeChapters,
      nextPurchaseMode,
    );
    const metadataChanged = updateData.title !== undefined || updateData.synopsis !== undefined;
    const aiModeration = metadataChanged
      ? await this.aiContentModerationService.reviewContentMetadata(
          content.type,
          updateData.title ?? content.title,
          updateData.synopsis ?? content.synopsis,
        )
      : null;


    await this.prisma.$transaction(async (transactionClient) => {


      if ( content.pricingType !== ContentPricingType.Paid && nextPricingType === ContentPricingType.Paid) {


        await this.contentValidationService.validateContentPayoutProfile(transactionClient, uploaderId);
      }



      if (updateData.genreIds) {

        await transactionClient.contentGenre.deleteMany({ where: { contentId } });
        if (updateData.genreIds.length > 0) {
          const genreRecords = await transactionClient.genre.findMany({
            where: { name: { in: updateData.genreIds } },
            select: { id: true },
          });

          await transactionClient.contentGenre.createMany({
            data: genreRecords.map((genreRecord) => ({ contentId, genreId: genreRecord.id })),
          });
        }
      }


      if (updateData.tagIds) {
        await transactionClient.contentTag.deleteMany({ where: { contentId } });
        if (updateData.tagIds.length > 0) {
          const tagRecords = await transactionClient.tag.findMany({
            where: { name: { in: updateData.tagIds } },
            select: { id: true },
          });
          await transactionClient.contentTag.createMany({
            data: tagRecords.map((tagRecord) => ({ contentId, tagId: tagRecord.id })),
          });
        }
      }


      const contentUpdateData: Prisma.ContentUpdateInput = { publicationStatus: PublicationStatus.PendingApproval,reviewFeedback: null,};
      if (aiModeration) {
        contentUpdateData.aiModerationStatus = aiModeration.status;
        contentUpdateData.aiModerationReason = aiModeration.reason;
        contentUpdateData.aiModeratedAt = aiModeration.checkedAt;
      }

      if (updateData.title !== undefined) {
        contentUpdateData.title = updateData.title;
      }

      if (updateData.synopsis !== undefined) {
        contentUpdateData.synopsis = updateData.synopsis;
      }

      if (updateData.coverImageUrl !== undefined) {
        contentUpdateData.coverImageUrl = updateData.coverImageUrl;
      }

      if (updateData.storyStatus !== undefined) {
        contentUpdateData.storyStatus = updateData.storyStatus;
      }

      contentUpdateData.pricingType = nextPricingType;
      contentUpdateData.purchaseMode = nextPurchaseMode;
      contentUpdateData.priceCoins = nextPriceCoins;
      contentUpdateData.freeChapters = nextFreeChapters;


      if (content.ownershipTier === OwnershipTier.FanTranslation) {
        contentUpdateData.allowCommunityTranslation = false;
      } else if (nextPricingType === ContentPricingType.Paid) {
        contentUpdateData.allowCommunityTranslation = false;
        if (content.pricingType !== ContentPricingType.Paid) {
          contentUpdateData.pricingChangedAt = new Date();
        }
      } else {
        if (content.pricingType === ContentPricingType.Paid) {
          contentUpdateData.pricingChangedAt = null;
        }
        if (updateData.allowCommunityTranslation !== undefined) {
          contentUpdateData.allowCommunityTranslation = updateData.allowCommunityTranslation;
        }
      }

      await transactionClient.content.update({
        where: { id: contentId },
        data: contentUpdateData,
      });
    });

    return this.prisma.content.findUniqueOrThrow({
      where: { id: contentId },
      include: {
        genres: { include: { genre: true } },
        tags: { include: { tag: true } },
        uploader: { select: { id: true, username: true } },
      },
    });
  }

  async deleteOwnedContent(contentId: string, uploaderId: string) {
    return this.prisma.$transaction(async (transactionClient) => {
      const content = await transactionClient.content.findUnique({ where: { id: contentId } });
      if (!content) throw new NotFoundException('Không tìm thấy truyện');
      if (content.uploaderId !== uploaderId) {
        throw new ForbiddenException('Bạn không có quyền xóa truyện này');
      }

      const fanTranslationCount = await transactionClient.content.count({
        where: { parentContentId: contentId },
      });
      const purchaseCount = await transactionClient.contentPurchase.count({
        where: { contentId },
      });
      const chapterPackPurchaseCount =
        await transactionClient.chapterPackPurchase.count({
          where: { contentId },
        });
      const revenueCount = await transactionClient.creatorRevenue.count({
        where: { contentId },
      });
      if (fanTranslationCount > 0) {
        throw new ConflictException('Không thể xóa truyện đang có bản dịch cộng đồng liên kết');
      }
      if (purchaseCount > 0 || chapterPackPurchaseCount > 0 || revenueCount > 0) {
        throw new ConflictException('Không thể xóa truyện đã có giao dịch mua để bảo toàn lịch sử thanh toán');
      }

      const chapters = await transactionClient.chapter.findMany({
        where: { contentId },
        select: { id: true },
      });
      const chapterIds = chapters.map((chapter) => chapter.id);

      await transactionClient.readingProgress.deleteMany({ where: { contentId } });
      if (chapterIds.length > 0) {
        await transactionClient.chapterRead.deleteMany({ where: { chapterId: { in: chapterIds } } });
      }
      await transactionClient.chapterPage.deleteMany({ where: { chapter: { contentId } } });
      await transactionClient.chapterContent.deleteMany({ where: { chapter: { contentId } } });
      await transactionClient.chapter.deleteMany({ where: { contentId } });

      await transactionClient.bookmark.deleteMany({ where: { contentId } });
      await transactionClient.favorite.deleteMany({ where: { contentId } });
      await transactionClient.rating.deleteMany({ where: { contentId } });
      await transactionClient.comment.deleteMany({ where: { contentId } });
      await transactionClient.contentGenre.deleteMany({ where: { contentId } });
      await transactionClient.contentTag.deleteMany({ where: { contentId } });
      await transactionClient.mangaDetail.deleteMany({ where: { contentId } });
      await transactionClient.novelDetail.deleteMany({ where: { contentId } });
      await transactionClient.contentKnowledgeBase.deleteMany({ where: { contentId } });
      await transactionClient.aIConversation.deleteMany({ where: { contentId } });
      await transactionClient.aiChatSession.updateMany({
        where: { novelId: contentId },
        data: { novelId: null },
      });
      await transactionClient.recommendationCache.deleteMany({ where: { contentId } });

      return transactionClient.content.delete({ where: { id: contentId } });
    });
  }



  async approve(contentId: string) {
    const content = await this.updateStatusGuarded( contentId, PublicationStatus.PendingApproval,PublicationStatus.Published,);
    await this.createNotificationSafely( content.uploaderId, NotificationType.ContentApproved,
    `Truyện "${content.title}" đã được duyệt và xuất bản.`,);
    return content;
  }



  async reject(contentId: string, rejectionReason?: string) {

    const normalizedRejectionReason = this.contentValidationService.validateRejectContentReason(rejectionReason);

    const content = await this.updateStatusGuarded( contentId, PublicationStatus.PendingApproval, PublicationStatus.Rejected,
      normalizedRejectionReason,);

    const message = `Truyện "${content.title}" đã bị từ chối. Lý do: ${normalizedRejectionReason}`;
    await this.createNotificationSafely(content.uploaderId, NotificationType.ContentRejected, message);
    return content;
  }


  async hide(contentId: string) {
    const content = await this.updateStatusGuarded( contentId, PublicationStatus.Published, PublicationStatus.Hidden,);
    await this.createNotificationSafely( content.uploaderId, NotificationType.ContentHidden, `Truyện "${content.title}" đã bị ẩn.`,);
    return content;
  }


  async restore(contentId: string) {
    const content = await this.updateStatusGuarded( contentId, PublicationStatus.Hidden, PublicationStatus.Published,);
    await this.createNotificationSafely( content.uploaderId, NotificationType.ContentRestored, `Truyện "${content.title}" đã được khôi phục.`,);
    return content;
  }



  async resubmit(contentId: string, uploaderId: string) {
    const content = await this.prisma.content.findUnique({ where: { id: contentId } });
    if (!content) {
      throw new NotFoundException('Không tìm thấy Content');
    }


    this.contentValidationService.validateResubmitContent(content, uploaderId);

    return this.prisma.content.update({ where: { id: contentId }, data: { publicationStatus: PublicationStatus.PendingApproval, reviewFeedback: null },});
  }


  private async updateStatusGuarded( contentId: string, expectedPublicationStatus: PublicationStatus, nextPublicationStatus: PublicationStatus,
    rejectionReason?: string,) {
    const content = await this.prisma.content.findUnique({ where: { id: contentId } });
    if (!content) {
      throw new NotFoundException('Không tìm thấy Content');
    }


    this.contentValidationService.validateContentStatusTransition(
      content.publicationStatus,
      expectedPublicationStatus,
      nextPublicationStatus,
    );

    const contentStatusUpdateData: {
      publicationStatus: PublicationStatus;
      reviewFeedback?: string;
    } = {
      publicationStatus: nextPublicationStatus,
    };

    if (rejectionReason !== undefined) {
      contentStatusUpdateData.reviewFeedback = rejectionReason;
    }

    return this.prisma.content.update({
      where: { id: contentId },
      data: contentStatusUpdateData,
    });
  }

  private async createNotificationSafely(userId: string,notificationType: NotificationType, message: string,) {
    try {
      await this.notificationService.create(userId, notificationType, message);
    } catch (error) {
      console.error('Failed to create notification', error);
    }
  }
}

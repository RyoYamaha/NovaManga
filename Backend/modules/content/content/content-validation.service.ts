import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { CreateContentDto } from './dto/create-content.dto';
import { UpdateContentDto } from './dto/update-content.dto';
import { ContentPricingType, ContentPurchaseMode, OwnershipTier, PublicationStatus } from '../../../common/constants/content.enum';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class ContentValidationService {

  constructor(private readonly prisma: PrismaService) {}



  validateCreateContentInput(
    contentData: CreateContentDto,
    ownershipTier: OwnershipTier,
    parentContentId?: string,
  ) {



    if (
      ownershipTier === OwnershipTier.FanTranslation &&
      ((contentData.pricingType !== undefined &&
        contentData.pricingType !== ContentPricingType.Free) ||
        (contentData.priceCoins !== undefined && contentData.priceCoins !== 0) ||
        (contentData.purchaseMode !== undefined &&
          contentData.purchaseMode !== ContentPurchaseMode.Whole) ||
        contentData.allowCommunityTranslation === true)
    ) {
      throw new BadRequestException('Fan Translation phải miễn phí và không thể bật dịch cộng đồng');
    }

    if (
      contentData.pricingType === ContentPricingType.Free &&
      contentData.purchaseMode === ContentPurchaseMode.ChapterPack
    ) {
      throw new BadRequestException(
        'Content miễn phí không hỗ trợ mua theo gói chương',
      );
    }




    if (ownershipTier === OwnershipTier.Original && parentContentId) {
      throw new ForbiddenException('Truyện sáng tác gốc không được gắn Content gốc (parentContentId)');
    }

    if (
      contentData.allowCommunityTranslation === true &&
      ownershipTier !== OwnershipTier.Licensed
    ) {
      throw new BadRequestException(
        'Chỉ Licensed Content mới có thể bật dịch cộng đồng',
      );
    }
  }


  prepareCreateContentSettings( contentData: CreateContentDto, ownershipTier: OwnershipTier,) {

    let pricingType = ContentPricingType.Free;
    if (ownershipTier !== OwnershipTier.FanTranslation) {
      if (contentData.pricingType !== undefined) {
        pricingType = contentData.pricingType;
      }
    }

    let priceCoins = 0;
    if ( ownershipTier !== OwnershipTier.FanTranslation && pricingType === ContentPricingType.Paid) {

      if (contentData.priceCoins !== undefined) {
        priceCoins = contentData.priceCoins;
      }
    }

    let purchaseMode = ContentPurchaseMode.Whole;
    if (
      ownershipTier !== OwnershipTier.FanTranslation &&
      pricingType === ContentPricingType.Paid &&
      contentData.purchaseMode !== undefined
    ) {
      purchaseMode = contentData.purchaseMode;
    }

    let freeChapters = 3;

    if (ownershipTier === OwnershipTier.FanTranslation) {
      freeChapters = 0;
    } else {
      if (contentData.freeChapters !== undefined) {
        freeChapters = contentData.freeChapters;
      }
    }

    let allowCommunityTranslation = false;
    if (ownershipTier === OwnershipTier.Licensed) {
      if (contentData.allowCommunityTranslation === true) {
        allowCommunityTranslation = true;
      }
    }

    this.validateCreateContentSettings(
      pricingType,
      priceCoins,
      freeChapters,
      purchaseMode,
      allowCommunityTranslation,
    );

    return {
      pricingType,
      purchaseMode,
      priceCoins,
      freeChapters,
      allowCommunityTranslation,
    };
  }


  private validateCreateContentSettings(
    pricingType: ContentPricingType,
    priceCoins: number,
    freeChapters: number,
    purchaseMode: ContentPurchaseMode,
    allowCommunityTranslation: boolean,
  ) {
    this.validateContentPricing(pricingType, priceCoins, freeChapters, purchaseMode);
    if (
      allowCommunityTranslation &&
      pricingType !== ContentPricingType.Free
    ) {
      throw new BadRequestException(
        'Chỉ có thể bật dịch cộng đồng khi Content đang miễn phí',
      );
    }
  }


  async validateCreateContentTransactionRules( transactionClient: Prisma.TransactionClient, uploaderId: string, ownershipTier: OwnershipTier,
    publisherId?: string, parentContentId?: string, pricingType?: ContentPricingType,
  ) {
    if (ownershipTier === OwnershipTier.FanTranslation) {

      if (!parentContentId) {
        throw new ForbiddenException('Fan Translation phải chọn Content gốc (parentContentId)');
      }




      const currentParent = await transactionClient.content.findUnique({
        where: { id: parentContentId },
        select: {
          ownershipTier: true,
          publicationStatus: true,
          pricingType: true,
          allowCommunityTranslation: true,
        },
      });
      if ( !currentParent || currentParent.ownershipTier !== OwnershipTier.Licensed || currentParent.publicationStatus !== PublicationStatus.Published ||
        currentParent.pricingType !== ContentPricingType.Free || !currentParent.allowCommunityTranslation) {
        throw new ForbiddenException(
          'Content gốc hiện không cho phép tạo Fan Translation',
        );
      }
    }


    if (ownershipTier === OwnershipTier.Licensed) {
      if (!publisherId) {
        throw new ForbiddenException('Licensed Content phải thuộc Publisher đã xác minh');
      }

      const currentPublisher = await transactionClient.publisher.findUnique({
        where: { id: publisherId },
        select: { userId: true, verificationStatus: true },
      });
      if (
        !currentPublisher ||
        currentPublisher.userId !== uploaderId ||
        currentPublisher.verificationStatus !== 'Approved'
      ) {
        throw new ForbiddenException(
          'Chỉ Publisher đã xác minh mới được tạo Licensed Content',
        );
      }
    }

    if (pricingType === ContentPricingType.Paid) {
      await this.validateContentPayoutProfile(transactionClient, uploaderId);
    }
  }


  validateContentPricing(
    pricingType: string,
    priceCoins: number,
    freeChapters: number,
    purchaseMode: string = ContentPurchaseMode.Whole,
  ) {
    if (
      pricingType !== ContentPricingType.Free &&
      pricingType !== ContentPricingType.Paid
    ) {
      throw new BadRequestException('pricingType không hợp lệ');
    }

    if (
      purchaseMode !== ContentPurchaseMode.Whole &&
      purchaseMode !== ContentPurchaseMode.ChapterPack
    ) {
      throw new BadRequestException('purchaseMode không hợp lệ');
    }

    if (
      pricingType === ContentPricingType.Free &&
      purchaseMode !== ContentPurchaseMode.Whole
    ) {
      throw new BadRequestException('Content miễn phí không hỗ trợ mua theo gói chương');
    }

    if (
      !Number.isSafeInteger(freeChapters) ||
      freeChapters < 0 ||
      freeChapters > 2_147_483_647
    ) {
      throw new BadRequestException('freeChapters phải là số nguyên không âm');
    }

    if (pricingType === ContentPricingType.Free && priceCoins !== 0) {
      throw new BadRequestException('Content miễn phí phải có giá bằng 0 coin');
    }

    if (
      pricingType === ContentPricingType.Paid &&
      (!Number.isSafeInteger(priceCoins) ||
        priceCoins <= 0 ||
        priceCoins > 2_147_483_647)
    ) {
      throw new BadRequestException(
        'Content trả phí phải có giá từ 1 coin trở lên',
      );
    }
  }


  async validateContentPayoutProfile(
    transactionClient: Prisma.TransactionClient,
    userId: string,
  ) {
    const payoutProfile = await transactionClient.payoutProfile.findUnique({
      where: { userId },
      select: {
        bankName: true,
        bankBin: true,
        bankAccountNumber: true,
        bankAccountName: true,
      },
    });

    if (!payoutProfile || !payoutProfile.bankName.trim() || !payoutProfile.bankBin.trim() || !payoutProfile.bankAccountNumber.trim() ||
      !payoutProfile.bankAccountName.trim()) {

      throw new BadRequestException('Vui lòng hoàn tất thông tin tài khoản nhận tiền trong mục Doanh thu và rút coin trước khi đăng truyện trả phí',);
    }
  }


  async validateUpdateContent( content: {
      uploaderId: string;
      ownershipTier: string;
    },     uploaderId: string, updateData: UpdateContentDto, nextPricingType: string, nextPriceCoins: number, nextFreeChapters: number, nextPurchaseMode: string,) {

    if (content.uploaderId !== uploaderId) {
      throw new ForbiddenException('Không có quyền chỉnh sửa Content này');
    }
    if ( updateData.allowCommunityTranslation !== undefined && typeof updateData.allowCommunityTranslation !== 'boolean'
    ) {
      throw new BadRequestException('allowCommunityTranslation phải là boolean');
    }

    if (content.ownershipTier === OwnershipTier.FanTranslation) {

      if ((updateData.pricingType !== undefined && updateData.pricingType !== ContentPricingType.Free) ||
        (updateData.priceCoins !== undefined && updateData.priceCoins !== 0) ||
        (updateData.purchaseMode !== undefined &&
          updateData.purchaseMode !== ContentPurchaseMode.Whole) ||
        updateData.allowCommunityTranslation === true) {

        throw new BadRequestException(
          'Fan Translation phải miễn phí và không thể bật dịch cộng đồng',
        );
      }
    }

    if (
      nextPricingType === ContentPricingType.Free &&
      updateData.purchaseMode === ContentPurchaseMode.ChapterPack
    ) {
      throw new BadRequestException(
        'Content miễn phí không hỗ trợ mua theo gói chương',
      );
    }

    this.validateContentPricing(nextPricingType, nextPriceCoins, nextFreeChapters, nextPurchaseMode);

    if ( updateData.priceCoins !== undefined && nextPricingType === ContentPricingType.Free &&updateData.priceCoins !== 0) {

      throw new BadRequestException('Content miễn phí phải có giá bằng 0 coin');
    }

    if ( updateData.allowCommunityTranslation === true && (content.ownershipTier !== OwnershipTier.Licensed || nextPricingType !== ContentPricingType.Free)) {
      throw new BadRequestException(
        'Chỉ Publisher mới được bật dịch cộng đồng và chỉ khi Content miễn phí',
      );
    }
    if (updateData.allowCommunityTranslation === true) {
      const publisher = await this.prisma.publisher.findUnique({
        where: { userId: uploaderId },
        select: { verificationStatus: true },
      });
      if (!publisher || publisher.verificationStatus !== 'Approved') {
        throw new ForbiddenException(
          'Chỉ Publisher đã xác minh mới được bật dịch cộng đồng',
        );
      }
    }
  }


  validateRejectContentReason(rejectionReason?: string) {
    const normalizedRejectionReason = rejectionReason?.trim();
    if (!normalizedRejectionReason) {
      throw new BadRequestException('Vui lòng nhập lý do từ chối Content');
    }
    return normalizedRejectionReason;
  }


  validateResubmitContent(
    content: {
      uploaderId: string;
      publicationStatus: string;
    },
    uploaderId: string,
  ) {
    if (content.uploaderId !== uploaderId) {
      throw new ForbiddenException('Không có quyền resubmit Content này');
    }
    if (content.publicationStatus !== PublicationStatus.Rejected) {
      throw new ForbiddenException('Chỉ resubmit được Content đang ở trạng thái Rejected');
    }
  }


  validateContentStatusTransition(
    currentPublicationStatus: string,
    expectedPublicationStatus: PublicationStatus,
    nextPublicationStatus: PublicationStatus,
  ) {
    if (currentPublicationStatus !== expectedPublicationStatus) {
      throw new ForbiddenException(
        `Content phải ở trạng thái ${expectedPublicationStatus} mới chuyển sang ${nextPublicationStatus} được (hiện tại: ${currentPublicationStatus})`,
      );
    }
  }
}

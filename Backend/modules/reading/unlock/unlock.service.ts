import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { ContentPricingType, ContentPurchaseMode, OwnershipTier, PublicationStatus } from '../../../common/constants/content.enum';
import { PrismaService } from '../../../prisma/prisma.service';

const CHAPTERS_PER_PACK = 10;

type ReadableChapter = {
  number: number;
  content: {
    id: string;
    ownershipTier: string;
    publicationStatus: string;
    pricingType: string;
    purchaseMode: string;
    priceCoins: number;
    freeChapters: number;
  };
};

function isUniqueConstraintError(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return false;
  }

  if (error.code !== 'P2002') {
    return false;
  }

  return true;
}

@Injectable()
export class UnlockService {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveRevenueShare(
    tx: Prisma.TransactionClient,
    content: { ownershipTier: string; uploaderId: string; publisherId: string | null },
  ) {
    // Xác định tài khoản nhận doanh thu và tỷ lệ chia dựa trên quyền sở hữu nội dung.
    if (content.ownershipTier === OwnershipTier.Licensed) {
      // Nội dung Licensed phải được liên kết với một Publisher.
      if (!content.publisherId) {
        throw new BadRequestException(
          'Licensed Content chưa được liên kết với Publisher',
        );
      }

      // Chỉ Publisher đã được Admin xác minh mới được nhận doanh thu từ nội dung Licensed.
      const publisher = await tx.publisher.findUnique({
        where: { id: content.publisherId },
        select: { userId: true, verificationStatus: true },
      });

      if (!publisher || publisher.verificationStatus !== 'Approved') {
        throw new BadRequestException(
          'Publisher của Content chưa được xác minh',
        );
      }

      // Doanh thu của nội dung Licensed được ghi cho tài khoản Publisher với tỷ lệ 80%.
      return { creatorId: publisher.userId, sharePercent: 80 };
    }

    // Doanh thu nội dung Original được ghi cho người dùng đã đăng truyện với tỷ lệ 60%.
    if (content.ownershipTier === OwnershipTier.Original) {
      return { creatorId: content.uploaderId, sharePercent: 60 };
    }

    // Các loại sở hữu khác không hỗ trợ bán bằng coin.
    throw new BadRequestException('Loại Content này không được bán bằng coin');
  }


  async purchaseContent(userId: string, contentId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        //KIỂM TRA TRUYỆN TỒN TẠI HAY CHƯA 
        const content = await tx.content.findUnique({ where: { id: contentId },
          select: {
            id: true,
            uploaderId: true,
            publisherId: true,
            ownershipTier: true,
            publicationStatus: true,
            pricingType: true,
            purchaseMode: true,
            priceCoins: true,
          },
        });
        //KIỂM TRA TRUYỆN ĐÃ ĐƯỢC XUẤT BẢN 
        if (!content) {
          throw new NotFoundException('Không tìm thấy truyện đang được phát hành');
        }

        if (content.publicationStatus !== PublicationStatus.Published) {
          throw new NotFoundException('Không tìm thấy truyện đang được phát hành');
        }

        //KIỂM TRA TRUYỆN ĐÃ MUA HAY CHƯA 
        const existingPurchase = await tx.contentPurchase.findUnique({
          where: { userId_contentId: { userId, contentId }, },
        });
        if (existingPurchase) {
          const wallet = await tx.wallet.findUnique({ where: { userId },select: { balance: true },});

          let balance = 0;
          if (wallet) {
            balance = wallet.balance;
          }
          return { purchase: existingPurchase, alreadyOwned: true, balance };
        }

        //KIỂM TRA XEM TRUYỆN CÓ PHẢI TRẢ PHÍ HAY KHÔNG
        if (content.ownershipTier === OwnershipTier.FanTranslation) {
          throw new BadRequestException('Fan Translation được đọc miễn phí, không cần mua');
        }

        if (content.pricingType !== ContentPricingType.Paid) {
          throw new BadRequestException('Truyện này không bán bằng coin');
        }

        if (content.purchaseMode !== ContentPurchaseMode.Whole) {
          throw new BadRequestException(
            'Truyện này bán theo gói chương, hãy mua gói chứa chương cần đọc',
          );
        }

        //KIỂM TRA GIÁ TRUYỆN CÓ HỢP LỆ HAY KHÔNG
        if (
          !Number.isSafeInteger(content.priceCoins) ||
          content.priceCoins <= 0
        ) {
          throw new BadRequestException('Giá truyện không hợp lệ');
        }

        const { creatorId, sharePercent } = await this.resolveRevenueShare(
          tx,
          content,
        );

        //KHI NGƯỜI DÙNG MUA TRUYỆN , BẮT ĐẦU TRỪ COIN
        const debit = await tx.wallet.updateMany({ where: {
            userId,
            balance: { gte: content.priceCoins },
          },
          data: {
            balance: { decrement: content.priceCoins },
          },
        });

        //XỬ LÝ NẾU KHÔNG TRỪ TIỀN THÀNH CÔNG 
        if (debit.count !== 1) {

          const concurrentPurchase = await tx.contentPurchase.findUnique({
            where: {
              userId_contentId: { userId, contentId },
            },
          });
          if (concurrentPurchase) {
            const wallet = await tx.wallet.findUnique({ where: { userId },select: { balance: true },});

            let balance = 0;
            if (wallet) {
              balance = wallet.balance;
            }


            return {
              purchase: concurrentPurchase,
              alreadyOwned: true,
              balance,
            };
          }
          throw new BadRequestException('Số dư coin không đủ để mua truyện');
        }


        //TẠO QUYỀN MUA 
        const wallet = await tx.wallet.findUniqueOrThrow({
          where: { userId },
          select: { id: true, balance: true },
        });
        const purchase = await tx.contentPurchase.create({
          data: {
            userId,
            contentId,
            priceCoins: content.priceCoins,
          },
        });


        //GHI LẠI DOANH THU 
        const creatorCoins = Math.floor( (content.priceCoins * sharePercent) / 100,);
        const platformCoins = content.priceCoins - creatorCoins;
        await tx.creatorRevenue.create({
          data: {
            creatorId,
            purchaseId: purchase.id,
            contentId: content.id,
            grossCoins: content.priceCoins,
            sharePercent,
            creatorCoins,
            platformCoins,
          },
        });


        //GHI VÀO SỔ VÍ 
        await tx.walletLedger.create({
          data: {
            walletId: wallet.id,
            userId,
            amountCoins: -content.priceCoins,
            balanceAfter: wallet.balance,
            transactionType: 'Purchase',
            sourceType: 'ContentPurchase',
            sourceReference: purchase.id,
            description: `Purchased content ${content.id}`,
          },
        });


        return { purchase, alreadyOwned: false, balance: wallet.balance };
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {

        const purchase = await this.prisma.contentPurchase.findUnique({
          where: { userId_contentId: { userId, contentId } },
        });
        if (!purchase) {
          throw error;
        }

        const wallet = await this.prisma.wallet.findUnique({
          where: { userId },
          select: { balance: true },
        });

        let balance = 0;
        if (wallet) {
          balance = wallet.balance;
        }


        return { purchase, alreadyOwned: true, balance };
      }

      throw error;
    }
  }


  async purchaseChapterPack(
    userId: string,
    contentId: string,
    chapterNumber: number,
  ) {
    //
    if (!Number.isSafeInteger(chapterNumber) || chapterNumber < 1) {
      throw new BadRequestException('Số chương không hợp lệ');
    }
    //TÍNH GÓI CHƯƠNG
    const packNumber = Math.floor((chapterNumber - 1) / CHAPTERS_PER_PACK) + 1;
    const firstChapterNumber = (packNumber - 1) * CHAPTERS_PER_PACK + 1;
    const lastChapterNumber = packNumber * CHAPTERS_PER_PACK;
    const purchaseWhere = {
      userId_contentId_packNumber: { userId, contentId, packNumber },
    };

      //TÌM XEM TRUYỆN CÓ TỒN TẠI HAY KHÔNG
    try {
      return await this.prisma.$transaction(async (tx) => {
        const content = await tx.content.findUnique({
          where: { id: contentId },
          select: {
            id: true,
            uploaderId: true,
            publisherId: true,
            ownershipTier: true,
            publicationStatus: true,
            pricingType: true,
            purchaseMode: true,
            priceCoins: true,
            freeChapters: true,
          },
        });
        //KIỂM TRA TRUYỆN ĐÃ XUẤT BẢN HAY CHƯA 
        if (
          !content ||
          content.publicationStatus !== PublicationStatus.Published
        ) {
          throw new NotFoundException('Không tìm thấy truyện đang được phát hành');
        }
        
        //KIỂM TRA XEM TRUYỆN CÓ CHAPTER KHÔNG
        const chapter = await tx.chapter.findUnique({
          where: { contentId_number: { contentId, number: chapterNumber } },
          select: { moderationStatus: true },
        });
        if (!chapter || chapter.moderationStatus !== 'Published') {
          throw new NotFoundException('Không tìm thấy chương đang được phát hành');
        }
        if (chapterNumber <= content.freeChapters) {
          throw new BadRequestException('Chương này được đọc miễn phí');
        }
        //KIỂM TRA XEM TRUYỆN ĐÃ MUA HAY CHƯA 
        const wholePurchase = await tx.contentPurchase.findUnique({
          where: { userId_contentId: { userId, contentId } },
        });
        //KIỂM TRA XEM TRUYỆN ĐÃ MUA CÓ PHẢI MUA THEO GÓI HAY KHÔNG
        const existingPurchase = await tx.chapterPackPurchase.findUnique({
          where: purchaseWhere,
        });
        //XỬ LÝ SỞ HỮU 
        if (wholePurchase || existingPurchase) {
          const wallet = await tx.wallet.findUnique({
            where: { userId },
            select: { balance: true },
          });
          return {
            purchase: wholePurchase ?? existingPurchase,
            alreadyOwned: true,
            balance: wallet?.balance ?? 0,
            packNumber,
            firstChapterNumber,
            lastChapterNumber,
          };
        }

        //KIỂM TRA XEM TRUYỆN CHẢ PHÍ HAY KHÔNG 
        if (content.ownershipTier === OwnershipTier.FanTranslation) {
          throw new BadRequestException('Fan Translation được đọc miễn phí');
        }
        if (content.pricingType !== ContentPricingType.Paid) {
          throw new BadRequestException('Truyện này miễn phí');
        }
        if (content.purchaseMode !== ContentPurchaseMode.ChapterPack) {
          throw new BadRequestException('Truyện này không bán theo gói chương');
        }
        if (
          !Number.isSafeInteger(content.priceCoins) ||
          content.priceCoins <= 0
        ) {
          throw new BadRequestException('Giá gói chương không hợp lệ');
        }

        
        const { creatorId, sharePercent } = await this.resolveRevenueShare(
          tx,
          content,
        );
        
        //BẮT ĐẦU TRỪ COIN 
        const debit = await tx.wallet.updateMany({
          where: { userId, balance: { gte: content.priceCoins } },
          data: { balance: { decrement: content.priceCoins } },
        });
        if (debit.count !== 1) {
          const concurrentPurchase = await tx.chapterPackPurchase.findUnique({
            where: purchaseWhere,
          });
          if (concurrentPurchase) {
            const wallet = await tx.wallet.findUnique({
              where: { userId },
              select: { balance: true },
            });
            return {
              purchase: concurrentPurchase,
              alreadyOwned: true,
              balance: wallet?.balance ?? 0,
              packNumber,
              firstChapterNumber,
              lastChapterNumber,
            };
          }
          throw new BadRequestException('Số dư coin không đủ để mua gói chương');
        }
        
        const wallet = await tx.wallet.findUniqueOrThrow({
          where: { userId },
          select: { id: true, balance: true },
        });
        //GHI NHẬN GÓI ĐÃ MUA 
        const purchase = await tx.chapterPackPurchase.create({
          data: {
            userId,
            contentId,
            packNumber,
            priceCoins: content.priceCoins,
          },
        });
        const creatorCoins = Math.floor(
          (content.priceCoins * sharePercent) / 100,
        );
        //GHI NHẬN DOANH THU
        await tx.creatorRevenue.create({
          data: {
            creatorId,
            chapterPackPurchaseId: purchase.id,
            contentId,
            grossCoins: content.priceCoins,
            sharePercent,
            creatorCoins,
            platformCoins: content.priceCoins - creatorCoins,
          },
        });
        //GHI VÀO SỔ Í 
        await tx.walletLedger.create({
          data: {
            walletId: wallet.id,
            userId,
            amountCoins: -content.priceCoins,
            balanceAfter: wallet.balance,
            transactionType: 'Purchase',
            sourceType: 'ChapterPackPurchase',
            sourceReference: purchase.id,
            description: `Purchased chapters ${firstChapterNumber}-${lastChapterNumber} of content ${contentId}`,
          },
        });

        return {
          purchase,
          alreadyOwned: false,
          balance: wallet.balance,
          packNumber,
          firstChapterNumber,
          lastChapterNumber,
        };
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }

      const purchase = await this.prisma.chapterPackPurchase.findUnique({
        where: purchaseWhere,
      });
      if (!purchase) {
        throw error;
      }

      const wallet = await this.prisma.wallet.findUnique({
        where: { userId },
        select: { balance: true },
      });
      return {
        purchase,
        alreadyOwned: true,
        balance: wallet?.balance ?? 0,
        packNumber,
        firstChapterNumber,
        lastChapterNumber,
      };
    }
  }



  async getContentAccess(userId: string, contentId: string) {


    const content = await this.prisma.content.findUnique({
      where: { id: contentId },
      select: {
        id: true,
        ownershipTier: true,
        publicationStatus: true,
        pricingType: true,
        purchaseMode: true,
        priceCoins: true,
        freeChapters: true,
      },
    });


    if (!content || content.publicationStatus !== PublicationStatus.Published) {
      throw new NotFoundException('Không tìm thấy truyện đang được phát hành');
    }


    let purchase = null;
    let purchasedPackNumbers: number[] = [];
    if (
      content.ownershipTier !== OwnershipTier.FanTranslation &&
      content.pricingType === ContentPricingType.Paid
    ) {
      purchase = await this.prisma.contentPurchase.findUnique({
      where: { userId_contentId: { userId, contentId } },
      select: { purchasedAt: true, priceCoins: true },
      });
      if (content.purchaseMode === ContentPurchaseMode.ChapterPack) {
      const packPurchases = await this.prisma.chapterPackPurchase.findMany({
        where: { userId, contentId },
        select: { packNumber: true },
        orderBy: { packNumber: 'asc' },
      });
      purchasedPackNumbers = packPurchases.map(({ packNumber }) => packNumber);
      }
    }

    let isFree = false;
    if (content.ownershipTier === OwnershipTier.FanTranslation) {
      isFree = true;
    } else if (content.pricingType !== ContentPricingType.Paid) {
      isFree = true;
    }

    return {
      contentId: content.id,
      isFree,
      priceCoins: content.priceCoins,
      purchaseMode: content.purchaseMode,
      freeChapters: content.freeChapters,
      isOwned: purchase !== null,
      purchase,
      purchasedPackNumbers,
    };
  }






 // TẠO QUYỀN CHO NGƯỜI ĐỌC 
  async assertChapterAccess(userId: string | undefined, chapter: ReadableChapter) {
    if (chapter.content.publicationStatus !== PublicationStatus.Published) {
      throw new NotFoundException('Không tìm thấy truyện đang được phát hành');
    }
    if (chapter.content.ownershipTier === OwnershipTier.FanTranslation) {
      return;
    }
    if (chapter.content.pricingType !== ContentPricingType.Paid) {
      return;
    }
    if (chapter.number <= chapter.content.freeChapters) {
      return;
    }
    if (!userId) {
      throw new UnauthorizedException('Đăng nhập và mua truyện để đọc chapter này');
    }
    const purchase = await this.prisma.contentPurchase.findUnique({
      where: { userId_contentId: { userId, contentId: chapter.content.id } },
      select: { id: true },
    });
    if (purchase) {
      return;
    }
    const packNumber =
      Math.floor((chapter.number - 1) / CHAPTERS_PER_PACK) + 1;
    const packPurchase = await this.prisma.chapterPackPurchase.findUnique({
      where: {
        userId_contentId_packNumber: {
          userId,
          contentId: chapter.content.id,
          packNumber,
        },
      },
      select: { id: true },
    });
    if (packPurchase) {
      return;
    }

    if (chapter.content.purchaseMode === ContentPurchaseMode.ChapterPack) {
      const firstChapterNumber = (packNumber - 1) * CHAPTERS_PER_PACK + 1;
      const lastChapterNumber = packNumber * CHAPTERS_PER_PACK;
      throw new ForbiddenException(
        `Bạn cần mua gói chương ${firstChapterNumber}-${lastChapterNumber} để đọc chương này`,
      );
    }

    throw new ForbiddenException('Bạn cần mua toàn bộ truyện để đọc chapter này');
  }
}

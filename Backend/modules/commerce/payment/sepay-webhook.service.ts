import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { PaymentReconciliationService } from './payment-reconciliation.service';
import { isUniqueConstraintError } from './payment-errors';

interface SepayEvent {
  externalId: string;
  transferType: string;
  transferAmount: number;
  description: string;
  rawPayload: string;
  transferCode: string | null;
  accountNumber: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object') {
    return false;
  }

  if (value === null) {
    return false;
  }

  if (Array.isArray(value)) {
    return false;
  }

  return true;
}

function asText(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmedValue = value.trim();

  if (!trimmedValue) {
    return null;
  }

  return trimmedValue;
}

function parseSepayEvent(payload: unknown): SepayEvent | null {
  if (!isRecord(payload)) {
    return null;
  }




    const rawId = payload.id;
    let externalId: string | null = null;


    if (typeof rawId === 'string') {
      const trimmedId = rawId.trim();

      if (trimmedId !== '') {
        externalId = trimmedId;
      }
      // và kiểm tra số nguyên an toàn và không âm
    } else if (typeof rawId === 'number') {
      if (Number.isSafeInteger(rawId) && rawId >= 0) {
        externalId = String(rawId);
      }
    }

  const amount = payload.transferAmount;
  const transferType = asText(payload.transferType)?.toLowerCase();



  if (
    !externalId ||
    externalId.length > 100 ||
    typeof amount !== 'number' ||
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    amount > 2_147_483_647 ||
    !transferType
  ) {
    return null;
  }


  const textFields = [payload.code, payload.content, payload.description].map(asText)
  //map lại các trường nội dung thành mảng text

  .filter((value): value is string => value !== null);



  const description = textFields.join(' | ');



  const transferCode = description.match(/(?:^|[^A-Z0-9])(NM[A-F0-9]{8})(?:$|[^A-Z0-9])/i,)?.[1]?.toUpperCase();
  const accountNumber = asText(payload.accountNumber);

  return {
    externalId,
    transferType,
    transferAmount: amount,
    description,
    rawPayload: JSON.stringify(payload),
    transferCode: transferCode ?? null,
    accountNumber,
  };
}

@Injectable()
export class SepayWebhookService {
  private readonly logger = new Logger(SepayWebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentReconciliationService: PaymentReconciliationService,
  ) {}














  async handleSepayWebhook(payload: unknown) {






    const event = parseSepayEvent(payload);



    if (!event) {
      this.logger.warn('Ignored malformed SePay webhook payload');
      return { success: true, ignored: true };
    }




    const existing = await this.prisma.bankTransaction.findUnique({where: { externalId: event.externalId },
      select: { processingStatus: true },
    });


    if (existing) {
      return {
        success: true,
        duplicate: true,
        processingStatus: existing.processingStatus,
      };
    }



    try {
      return await this.prisma.$transaction(async (tx) => {


        const duplicate = await tx.bankTransaction.findUnique({
          where: { externalId: event.externalId },
          select: { processingStatus: true },
        });

        if (duplicate) {
          return {
            success: true,
            duplicate: true,
            processingStatus: duplicate.processingStatus,
          };
        }



        const order = event.transferType === 'in' && event.transferCode





             ? await tx.paymentOrder.findUnique({where: { transferCode: event.transferCode }})


            : null;






        let processingStatus = 'Ignored';
        if (event.transferType === 'in') {
          processingStatus = 'Unmatched';
        }




        if (order && event.accountNumber === null) {
          processingStatus = 'NeedsReview';
        } else if (
          order &&
          event.accountNumber !== order.bankAccountNumber
        ) {
          processingStatus = 'WrongAccount';
        } else if (
          order &&
          (event.transferAmount <= 0 ||
            event.transferAmount % 1_000 !== 0)
        ) {
          processingStatus = 'NeedsReview';
        } else if (order && order.status !== 'Pending') {
          processingStatus = 'OrderAlreadyPaid';
        } else if (order && event.transferAmount !== order.expectedAmount) {
          processingStatus = 'NeedsReview';
        } else if (order && order.expiresAt <= new Date()) {
          processingStatus = 'NeedsReview';
        } else if (order) {
          processingStatus = 'Received';
        }



        const bankTransaction = await tx.bankTransaction.create({
          data: {
            externalId: event.externalId, //id của giao dịch
            paymentOrderId: order?.id, //liên kết với đơn nạp tiền nếu tìm thấy đơn
            transferType: event.transferType,
            transferAmount: event.transferAmount, //số tiền chuyển khoản
            destinationAccountNumber: event.accountNumber,
            description: event.description,
            rawPayload: event.rawPayload, //lưu dữ liệu webhook gốc (để kiểm tra lỗi)
            processingStatus, //trạng thái vừa xác định ở bước 4
          },
        });







        if (!order || processingStatus !== 'Received') {
          return {
            success: true,
            ignored: processingStatus !== 'Received',
            processingStatus,
          };
        }


        return this.paymentReconciliationService.applyConfirmedDeposit(
          tx,
          order,
          bankTransaction.id,
          event.externalId,
          event.transferAmount,
          `SePay deposit for order ${order.id}`,
        );
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const duplicate = await this.prisma.bankTransaction.findUnique({
          where: { externalId: event.externalId },
          select: { processingStatus: true },
        });
        if (duplicate) {
          return {
            success: true,
            duplicate: true,
            processingStatus: duplicate.processingStatus,
          };
        }
      }
      throw error;

    }
  }
}

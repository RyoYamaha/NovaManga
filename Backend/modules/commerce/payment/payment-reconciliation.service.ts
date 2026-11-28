import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { AssignBankTransactionDto } from './dto/assign-bank-transaction.dto';
import { ConfirmPaymentOrderDto } from './dto/confirm-payment-order.dto';
import { isUniqueConstraintError } from './payment-errors';

@Injectable()
export class PaymentReconciliationService {
  constructor(private readonly prisma: PrismaService) {}





  async assignBankTransaction( adminId: string, bankTransactionId: string, dto: AssignBankTransactionDto) {







    const reason = dto.reason.trim();
    if (reason.length < 3) {
      throw new BadRequestException('Vui lòng nhập lý do đối soát hợp lệ');
    }



    try {
      return await this.prisma.$transaction(
        async (tx) => {

          const bankTransaction = await tx.bankTransaction.findUnique({ where: { id: bankTransactionId }});

          if (!bankTransaction) {
            throw new NotFoundException('Không tìm thấy giao dịch ngân hàng');
          }

          if ( bankTransaction.transferType !== 'in' || bankTransaction.processingStatus !== 'Unmatched' || bankTransaction.paymentOrderId !== null) {
            throw new ConflictException(
              'Chỉ giao dịch tiền vào chưa khớp mới được gán vào đơn nạp',
            );
          }




          const paymentOrder = await tx.paymentOrder.findUnique({  where: { id: dto.paymentOrderId }});

          if (!paymentOrder) {
            throw new NotFoundException('Không tìm thấy đơn nạp tiền');
          }


          if ( bankTransaction.destinationAccountNumber !== null && bankTransaction.destinationAccountNumber !== paymentOrder.bankAccountNumber) {



            throw new BadRequestException( 'Giao dịch được chuyển vào tài khoản ngân hàng khác với đơn nạp');
          }



          if ( bankTransaction.transferAmount <= 0 || bankTransaction.transferAmount % 1_000 !== 0) {

            throw new BadRequestException(
              'Số tiền giao dịch chưa thể quy đổi chính xác thành coin',
            );
          }


          if (paymentOrder.status !== 'Pending') {
            await tx.bankTransaction.update({ where: { id: bankTransaction.id },
              data: {
                paymentOrderId: paymentOrder.id,
                processingStatus: 'OrderAlreadyPaid',
                processedById: adminId,
                adminNote: reason,
              },
            });

            return {
              success: true,
              creditedCoins: 0,
              processingStatus: 'OrderAlreadyPaid',
            };
          }


          await tx.bankTransaction.update({
            where: { id: bankTransaction.id },
            data: {
              paymentOrderId: paymentOrder.id,
              processingStatus: 'Received',
              processedById: adminId,
              adminNote: reason,
            },
          });

          return this.applyConfirmedDeposit(
            tx,
            paymentOrder,
            bankTransaction.id,
            bankTransaction.externalId,
            bankTransaction.transferAmount,
            `Admin matched bank transaction ${bankTransaction.externalId} to order ${paymentOrder.id}`,
            true,
          );
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Mã giao dịch ngân hàng đã được sử dụng',
        );
      }

      throw error;
    }
  }



  async confirmPaymentOrderManually( adminId: string, paymentOrderId: string, dto: ConfirmPaymentOrderDto) {







    const externalId = dto.externalId.trim();
    const reason = dto.reason.trim();



    if (!externalId || externalId.length > 100) {
      throw new BadRequestException('Mã giao dịch ngân hàng không hợp lệ');
    }

    if (reason.length < 3) {
      throw new BadRequestException('Vui lòng nhập lý do xác nhận hợp lệ');
    }

    if (!Number.isSafeInteger(dto.paidAmount) || dto.paidAmount <= 0 || dto.paidAmount % 1_000 !== 0) {
      throw new BadRequestException(
        'Số tiền xác nhận phải là số nguyên dương chia hết cho 1.000 đồng',
      );
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {


          const paymentOrder = await tx.paymentOrder.findUnique({ where: { id: paymentOrderId }});


          if (!paymentOrder) {
            throw new NotFoundException('Không tìm thấy đơn nạp tiền');
          }

          if (paymentOrder.status !== 'Pending') {
            throw new ConflictException(
              'Đơn nạp tiền không còn ở trạng thái chờ thanh toán',
            );
          }


          const existingTransaction = await tx.bankTransaction.findUnique({
            where: { externalId },
            select: { id: true, processingStatus: true },
          });

          if (existingTransaction) {
            throw new ConflictException(
              `Giao dịch ngân hàng đã tồn tại với trạng thái ${existingTransaction.processingStatus}`,
            );
          }

          const bankTransaction = await tx.bankTransaction.create({
            data: {
              externalId,
              paymentOrderId: paymentOrder.id,
              transferType: 'in',
              transferAmount: dto.paidAmount,
              destinationAccountNumber: paymentOrder.bankAccountNumber,
              description: `Manual payment confirmation for order ${paymentOrder.id}`,
              rawPayload: JSON.stringify({
                source: 'admin_manual_confirmation',
                adminId,
                reason,
              }),
              processingStatus: 'Received',
              processedById: adminId,
              adminNote: reason,
            },
          });

          return this.applyConfirmedDeposit(
            tx,
            paymentOrder,
            bankTransaction.id,
            externalId,
            dto.paidAmount,
            `Admin manually confirmed bank transaction ${externalId} for order ${paymentOrder.id}`,
            true,
          );
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Mã giao dịch ngân hàng đã được sử dụng',
        );
      }

      throw error;
    }
  }




  async applyConfirmedDeposit(
    tx: Prisma.TransactionClient,
    paymentOrder: {
      id: string;
      userId: string;
      expectedAmount: number;
      expiresAt: Date;
    },
    bankTransactionId: string,
    externalId: string,
    paidAmount: number,
    description: string,
    allowExpiredOrder = false,
  ) {
    if ( !Number.isSafeInteger(paidAmount) || paidAmount <= 0 || paidAmount % 1_000 !== 0
    ) {
      throw new BadRequestException(
        'Số tiền xác nhận phải là số nguyên dương chia hết cho 1.000 đồng',
      );
    }

    if (paidAmount !== paymentOrder.expectedAmount) {
      throw new BadRequestException(
        'Số tiền giao dịch không khớp với số tiền đơn nạp',
      );
    }

    const now = new Date();
    const paymentOrderWhere: Prisma.PaymentOrderWhereInput = {
      id: paymentOrder.id,
      status: 'Pending',
    };
    if (!allowExpiredOrder) {
      paymentOrderWhere.expiresAt = { gt: now };
    }

    const paidCoins = paidAmount / 1_000;
    const paymentClaim = await tx.paymentOrder.updateMany({
      where: paymentOrderWhere,
      data: {
        status: 'Paid',
        paidAmount,
        paidCoins,
        paidAt: now,
      },
    });

    if (paymentClaim.count !== 1) {
      const currentOrder = await tx.paymentOrder.findUnique({
        where: { id: paymentOrder.id },
        select: { status: true, expiresAt: true },
      });
      const processingStatus =
        !allowExpiredOrder &&
        currentOrder?.status === 'Pending' &&
        currentOrder.expiresAt <= now
          ? 'NeedsReview'
          : 'OrderAlreadyPaid';

      await tx.bankTransaction.update({
        where: { id: bankTransactionId },
        data: { processingStatus },
      });

      return {
        success: true,
        ignored: true,
        processingStatus,
      };
    }


    const wallet = await tx.wallet.upsert({
      where: { userId: paymentOrder.userId },
      create: {

        userId: paymentOrder.userId,
        balance: paidCoins,
      },

      update: {
        balance: { increment: paidCoins },
      },
    });


    await tx.walletLedger.create({
      data: {
        walletId: wallet.id,
        userId: paymentOrder.userId,
        amountCoins: paidCoins,
        balanceAfter: wallet.balance,
        transactionType: 'Deposit',
        sourceType: 'Payment',
        sourceReference: externalId,
        description,
      },
    });





    await tx.bankTransaction.update({
      where: { id: bankTransactionId },
      data: { processingStatus: 'Applied' },
    });

    return {
      success: true,
      creditedCoins: paidCoins,
      paidAmount,
      processingStatus: 'Applied',
    };
  }
}

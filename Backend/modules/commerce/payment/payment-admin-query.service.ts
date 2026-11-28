import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { QueryAdminBankTransactionsDto } from './dto/query-admin-bank-transactions.dto';

@Injectable()
export class PaymentAdminQueryService {
  constructor(private readonly prisma: PrismaService) {}





  async getAdminPaymentOrders(page: number, limit: number) {



    const [items, total] = await Promise.all([
      this.prisma.paymentOrder.findMany({
        where: { status: 'Pending' },
        select: {
          id: true,
          userId: true,
          expectedAmount: true,
          transferCode: true,
          bankName: true,
          bankAccountNumber: true,
          expiresAt: true,
          createdAt: true,
          user: {
            select: { username: true, email: true },
          },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.paymentOrder.count({ where: { status: 'Pending' } }),
    ]);

    return {
      items,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }



async getAdminBankTransactions(query: QueryAdminBankTransactionsDto) {




    const page = query.page;

    const limit = query.limit;



    let statuses = ['Unmatched', 'NeedsReview', 'WrongAccount', 'OrderAlreadyPaid'];


    if (query.status) {

      statuses = [query.status];
    }



    const [items, total] = await Promise.all([
      this.prisma.bankTransaction.findMany({
        where: { processingStatus: { in: statuses }, transferType: 'in', },

        select: {
          id: true,
          externalId: true,
          paymentOrderId: true,
          transferAmount: true,
          destinationAccountNumber: true,
          description: true,
          processingStatus: true,
          adminNote: true,
          receivedAt: true,
          paymentOrder: {
            select: {
              id: true,
              status: true,
              expectedAmount: true,
              user: {
                select: { id: true, username: true, email: true },
              },
            },
          },
        },
        orderBy: [{ receivedAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.bankTransaction.count({ where: {processingStatus: { in: statuses }, transferType: 'in',} }),
    ]);

    return {
      items,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }
}

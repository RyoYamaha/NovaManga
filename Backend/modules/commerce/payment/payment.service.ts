import { ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateDepositDto } from './dto/create-deposit.dto';
import { UpdateBankSettingsDto } from './dto/update-bank-settings.dto';
import { isUniqueConstraintError } from './payment-errors';
import { PaymentAdminQueryService } from './payment-admin-query.service';
import { PaymentReconciliationService } from './payment-reconciliation.service';
import { SepayWebhookService } from './sepay-webhook.service';

const BANK_SETTING_KEYS = {
  bankName: 'payment.bankName',
  bankBin: 'payment.bankBin',
  bankAccountNumber: 'payment.bankAccountNumber',
  bankAccountName: 'payment.bankAccountName',
} as const;

@Injectable()
export class PaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentAdminQueryService: PaymentAdminQueryService,
    private readonly paymentReconciliationService: PaymentReconciliationService,
    private readonly sepayWebhookService: SepayWebhookService,
  ) {}





  async createDeposit(userId: string, dto: CreateDepositDto) {



    const settings = await this.readBankSettings();



    if (!settings) {
      throw new ServiceUnavailableException(
        'Thông tin tài khoản nhận tiền chưa được cấu hình',
      );
    }



    for (let attempt = 0; attempt < 3; attempt += 1) {




      const transferCode = `NM${randomBytes(4).toString('hex').toUpperCase()}`;



      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);





      try {
        const order = await this.prisma.paymentOrder.create({
          data: {
            userId,
            expectedAmount: dto.amountVnd,
            transferCode,
            bankBin: settings.bankBin,
            bankName: settings.bankName,
            bankAccountNumber: settings.bankAccountNumber,
            bankAccountName: settings.bankAccountName,
            expiresAt,
          },
        });



        return {
          id: order.id,
          expectedAmount: order.expectedAmount,
          expectedCoins: order.expectedAmount / 1000,
          status: order.status,
          transferCode: order.transferCode,
          bankName: order.bankName,
          bankAccountNumber: order.bankAccountNumber,
          bankAccountName: order.bankAccountName,
          qrUrl: this.createQrUrl(order),
          expiresAt: order.expiresAt,
        };
      } catch (error) {


        if (!isUniqueConstraintError(error) || attempt === 2) {
          throw error;
        }
      }
    }

    throw new ConflictException('Không thể tạo mã chuyển khoản duy nhất');
  }





  async getPaymentOrder(userId: string, paymentOrderId: string) {
    const order = await this.prisma.paymentOrder.findFirst({
      where: { id: paymentOrderId, userId },
      select: {
        id: true,
        expectedAmount: true,
        paidAmount: true,
        paidCoins: true,
        status: true,
        transferCode: true,
        bankBin: true,
        bankName: true,
        bankAccountNumber: true,
        bankAccountName: true,
        expiresAt: true,
        paidAt: true,
        createdAt: true,
      },
    });

    if (!order) {
      throw new NotFoundException('Không tìm thấy yêu cầu nạp tiền');
    }

    return {
      ...order,
      qrUrl: this.createQrUrl(order),
      isExpired:
        order.status === 'Pending' && order.expiresAt.getTime() < Date.now(),
    };
  }



  async getBankSettings() {
    const settings = await this.readBankSettings();
    return {
      configured: settings !== null,
      bankName: settings?.bankName ?? null,
      bankBin: settings?.bankBin ?? null,
      bankAccountNumber: settings?.bankAccountNumber ?? null,
      bankAccountName: settings?.bankAccountName ?? null,
    };
  }




  async updateBankSettings(dto: UpdateBankSettingsDto) {






    const entries = [
      [BANK_SETTING_KEYS.bankName, dto.bankName],
      [BANK_SETTING_KEYS.bankBin, dto.bankBin],
      [BANK_SETTING_KEYS.bankAccountNumber, dto.bankAccountNumber],
      [BANK_SETTING_KEYS.bankAccountName, dto.bankAccountName],
    ] as const;



    await this.prisma.$transaction(
      entries.map(([key, value]) =>



        this.prisma.systemSetting.upsert({
          where: { key },
          create: { key, value },
          update: { value },
        }),
      ),
    );

    return this.getBankSettings();
  }




    private async readBankSettings(): Promise<UpdateBankSettingsDto | null> {


      const rows = await this.prisma.systemSetting.findMany({
        where: { key: { in: Object.values(BANK_SETTING_KEYS) } },
      });


      const values = new Map(rows.map(({ key, value }) => [key, value]));


      const bankName = values.get(BANK_SETTING_KEYS.bankName);
      const bankBin = values.get(BANK_SETTING_KEYS.bankBin);
      const bankAccountNumber = values.get(BANK_SETTING_KEYS.bankAccountNumber,);
      const bankAccountName = values.get(BANK_SETTING_KEYS.bankAccountName);


      if (!bankName || !bankBin || !bankAccountNumber || !bankAccountName) {
        return null;
      }

      return { bankName, bankBin, bankAccountNumber, bankAccountName };
    }


  private createQrUrl(order: {
    bankBin: string;
    bankAccountNumber: string;
    bankAccountName: string;
    expectedAmount: number;
    transferCode: string;
  }) {
    const query = new URLSearchParams({
      amount: String(order.expectedAmount),
      addInfo: order.transferCode,
      accountName: order.bankAccountName,
    });
    return `https://img.vietqr.io/image/${encodeURIComponent(order.bankBin)}-${encodeURIComponent(order.bankAccountNumber)}-compact2.png?${query.toString()}`;
  }
  getAdminPaymentOrders(...args: Parameters<PaymentAdminQueryService['getAdminPaymentOrders']>) {
    return this.paymentAdminQueryService.getAdminPaymentOrders(...args);
  }

  getAdminBankTransactions(...args: Parameters<PaymentAdminQueryService['getAdminBankTransactions']>) {
    return this.paymentAdminQueryService.getAdminBankTransactions(...args);
  }

  assignBankTransaction(...args: Parameters<PaymentReconciliationService['assignBankTransaction']>) {
    return this.paymentReconciliationService.assignBankTransaction(...args);
  }

  confirmPaymentOrderManually(...args: Parameters<PaymentReconciliationService['confirmPaymentOrderManually']>) {
    return this.paymentReconciliationService.confirmPaymentOrderManually(...args);
  }

  handleSepayWebhook(...args: Parameters<SepayWebhookService['handleSepayWebhook']>) {
    return this.sepayWebhookService.handleSepayWebhook(...args);
  }
}

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { DEFAULT_AI_DAILY_LIMIT, DEFAULT_AI_SYSTEM_PROMPT, AI_SETTING_KEYS } from './ai.constants';
import { UpdateAiSettingsDto } from './dto/update-ai-settings.dto';

export interface AiSettings {
  enabled: boolean;
  dailyLimit: number;
  systemPrompt: string;
}

@Injectable()
export class AiSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSettings(): Promise<AiSettings> {

    const settings = await this.prisma.systemSetting.findMany({
      where: { key: { in: Object.values(AI_SETTING_KEYS) } },
      select: { key: true, value: true },
    });


    const values = new Map(settings.map(({ key, value }) => [key, value]));


    const parsedLimit = Number(values.get(AI_SETTING_KEYS.dailyLimit));


    return {
      enabled: values.has(AI_SETTING_KEYS.enabled)
        ? values.get(AI_SETTING_KEYS.enabled) === 'true'
        : true,
      dailyLimit: Number.isInteger(parsedLimit) && parsedLimit > 0
        ? parsedLimit
        : DEFAULT_AI_DAILY_LIMIT,
      systemPrompt: values.get(AI_SETTING_KEYS.systemPrompt) || DEFAULT_AI_SYSTEM_PROMPT,
    };
  }

  async updateSettings(dto: UpdateAiSettingsDto, actorId: string) {

    const current = await this.getSettings();


    const updated: AiSettings = {


      enabled: dto.enabled ?? current.enabled,
      dailyLimit: dto.dailyLimit ?? current.dailyLimit,
      systemPrompt: dto.systemPrompt?.trim() ?? current.systemPrompt,
    };


    if (!updated.systemPrompt) {
      throw new BadRequestException('Chỉ dẫn hệ thống không được để trống');
    }


    const changes: Array<{ key: string; value: string }> = [];
    if (dto.enabled !== undefined) {
      changes.push({ key: AI_SETTING_KEYS.enabled, value: String(updated.enabled) });
    }
    if (dto.dailyLimit !== undefined) {
      changes.push({ key: AI_SETTING_KEYS.dailyLimit, value: String(updated.dailyLimit) });
    }
    if (dto.systemPrompt !== undefined) {
      changes.push({ key: AI_SETTING_KEYS.systemPrompt, value: updated.systemPrompt });
    }


    await this.prisma.$transaction(async (transaction) => {

      for (const setting of changes) {
        await transaction.systemSetting.upsert({
          where: { key: setting.key },
          update: { value: setting.value },
          create: setting,
        });
      }


      await transaction.aiAdminAuditLog.create({
        data: {
          actorId,
          action: 'UpdateAiSettings',
          details: JSON.stringify({
            changedKeys: changes.map(({ key }) => key),
            before: current,
            after: updated,
          }),
        },
      });
    });


    return {
      enabled: updated.enabled,
      dailyLimit: updated.dailyLimit,
      systemPrompt: updated.systemPrompt,
    };
  }

  async getUsageStats() {

    const [total, errors, tokens, cost] = await Promise.all([
      this.prisma.aiUsageEvent.count(),
      this.prisma.aiUsageEvent.count({ where: { status: 'Error' } }),
      this.prisma.aiUsageEvent.aggregate({
        _sum: { promptTokens: true, completionTokens: true },
      }),
      this.prisma.aiUsageEvent.aggregate({ _sum: { estimatedCostUsd: true } }),
    ]);


    return {
      totalRequests: total,
      failedRequests: errors,
      promptTokens: tokens._sum.promptTokens ?? 0,
      completionTokens: tokens._sum.completionTokens ?? 0,
      estimatedCostUsd: cost._sum.estimatedCostUsd,
    };
  }

  async listAiUsers(search?: string) {


    return this.prisma.user.findMany({
      where: {
        role: 'Reader',
        ...(search
          ? {
              OR: [
                { username: { contains: search } },
                { email: { contains: search } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        aiBlocked: true,
      },
      orderBy: { username: 'asc' },
      take: 100,
    });
  }

  async setUserAiBlocked(userId: string, blocked: boolean, actorId: string) {

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    });
    if (!user || user.role !== 'Reader') {
      throw new NotFoundException('Chỉ tài khoản Reader mới có thể quản lý quyền AI');
    }


    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { aiBlocked: blocked },
      }),
      this.prisma.aiAdminAuditLog.create({
        data: {
          actorId,
          action: blocked ? 'BlockUserAi' : 'UnblockUserAi',
          details: JSON.stringify({ userId }),
        },
      }),
    ]);


    return { userId, aiBlocked: blocked };
  }
}

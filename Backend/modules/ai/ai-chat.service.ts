import {BadRequestException,ForbiddenException,HttpException,HttpStatus,Injectable,NotFoundException,} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AiProviderService } from './ai-provider.service';
import { AiSettingsService } from './ai-settings.service';
import {
  MAX_AI_CHAPTER_SUMMARY_CHARS,
  MAX_AI_MESSAGE_LENGTH,
} from './ai.constants';
import { SendAiMessageDto } from './dto/send-ai-message.dto';
import { communityTranslationVisibilityWhere } from '../content/content/content-visibility';
import { NovelService } from '../content/novel/novel.service';

@Injectable()
export class AiChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly provider: AiProviderService,
    private readonly settingsService: AiSettingsService,
    private readonly novelService: NovelService,
  ) {}





  async getStatus(userId: string) {

    const [user, settings, usage] = await Promise.all([

      this.prisma.user.findUnique({ where: { id: userId }, select: { isLocked: true, aiBlocked: true },}),



      this.settingsService.getSettings(),


      this.getDailyUsage(userId),
    ]);

    return {

      enabled: settings.enabled,

      available: settings.enabled && !!user && !user.isLocked && !user.aiBlocked,



      blocked: user?.aiBlocked ?? false,

      limitReached: usage >= settings.dailyLimit,
    };
  }

  async listSessions(userId: string) {
    return this.prisma.aiChatSession.findMany({
      where: { userId },
      select: {
        id: true,
        novelId: true,
        createdAt: true,
        updatedAt: true,
        novel: { select: { title: true } },
        messages: {
          select: { content: true, role: true, createdAt: true },

          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });
  }



  async getSession(userId: string, sessionId: string) {
    const session = await this.prisma.aiChatSession.findFirst({
      where: { id: sessionId, userId },
      select: {
        id: true,
        novelId: true,
        createdAt: true,
        updatedAt: true,
        novel: { select: { title: true } },
        messages: {
          select: { id: true, role: true, content: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!session) throw new NotFoundException('Không tìm thấy phiên trò chuyện');
    return session;
  }

  async deleteSession(userId: string, sessionId: string) {
    const session = await this.prisma.aiChatSession.findFirst({ where: { id: sessionId, userId }, select: { id: true },});
    if (!session) throw new NotFoundException('Không tìm thấy phiên trò chuyện');

    await this.prisma.$transaction([
      this.prisma.aiChatMessage.deleteMany({ where: { sessionId } }),
      this.prisma.aiChatSession.delete({ where: { id: sessionId } }),
    ]);
    return { deleted: true };
  }








  async sendMessage(userId: string, dto: SendAiMessageDto) {



    const message = dto.message.trim();
    if (!message || message.length > MAX_AI_MESSAGE_LENGTH) {
      throw new BadRequestException('Câu hỏi không hợp lệ hoặc vượt quá giới hạn độ dài');
    }



    const [settings, user] = await Promise.all([
      this.settingsService.getSettings(),
      this.prisma.user.findUnique({ where: { id: userId },select: { isLocked: true, aiBlocked: true },}),
    ]);
    if (!settings.enabled) throw new ForbiddenException('Trợ lý AI hiện đang tắt');
    if (!user || user.isLocked || user.aiBlocked) {
      throw new ForbiddenException('Tài khoản hiện không được phép sử dụng AI');
    }


    const session = dto.sessionId
      ? await this.prisma.aiChatSession.findFirst({ where: { id: dto.sessionId, userId },
        select: { id: true, novelId: true },})
      : null;

    if (dto.sessionId && !session) {
      throw new NotFoundException('Không tìm thấy phiên trò chuyện');
    }
    if (session && dto.novelId && session.novelId !== dto.novelId) {
      throw new ForbiddenException('Không thể đổi Novel trong phiên trò chuyện hiện tại');
    }



    let novelId = null;

      if (session && session.novelId !== null && session.novelId !== undefined) {novelId = session.novelId;}

      else if (dto.novelId !== null && dto.novelId !== undefined) { novelId = dto.novelId;}

      else {novelId = null;}

    if (novelId) {
      const novel = await this.prisma.content.findFirst({
        where: {
          id: novelId,
          type: 'Novel',
          publicationStatus: 'Published',
          AND: [communityTranslationVisibilityWhere()],
        },
        select: { id: true },
      });
      if (!novel) throw new NotFoundException('Không tìm thấy Novel khả dụng');
    }




    const usageEventId = await this.reserveDailyUsage(userId, settings.dailyLimit);







    let activeSession: { id: string; novelId: string | null } | null = null;

    try {

        if (session) {
          activeSession = session;

        } else {
          activeSession = await this.prisma.aiChatSession.create({ data: { userId: userId, novelId: novelId,},
            select: { id: true, novelId: true,},
          });
        }


      await this.prisma.aiChatMessage.create({ data: { sessionId: activeSession.id, role: 'user', content: message },});





      const historyRows = await this.prisma.aiChatMessage.findMany({
        where: { sessionId: activeSession.id },
        select: { role: true, content: true },
        orderBy: { createdAt: 'desc' },
        take: 11,
      });


      const history = historyRows.reverse().slice(0, -1).map((row) => ({
        role: row.role === 'assistant' ? 'assistant' as const : 'user' as const,
        content: row.content,
      }));


      const chapterSummaryRequest = this.getChapterSummaryRequest(message);
      const generated = chapterSummaryRequest
        ? await this.generateChapterSummaryResponse(
            userId,
            activeSession.novelId,
            chapterSummaryRequest.chapterNumber,
          )
        : await this.provider.generateAnswer(
            message,
            history,
            settings,
            activeSession.novelId,
          );


      const answer = await this.prisma.aiChatMessage.create({
        data: {
          sessionId: activeSession.id,
          role: 'assistant',
          content: generated.answer,
        },
        select: { id: true, role: true, content: true, createdAt: true },
      });



      await this.prisma.$transaction([

        this.prisma.aiChatSession.update({
          where: { id: activeSession.id },
          data: { updatedAt: new Date() },
        }),

        this.prisma.aiUsageEvent.update({
          where: { id: usageEventId },
          data: {
            sessionId: activeSession.id,
            status: 'Success',
            promptTokens: generated.promptTokens,
            completionTokens: generated.completionTokens,
          },
        }),
      ]);

      return {
        sessionId: activeSession.id,
        answer,
      };

    } catch (error) {
      if (!session && activeSession) {
        await this.prisma.$transaction([
          this.prisma.aiChatMessage.deleteMany({
            where: { sessionId: activeSession.id },
          }),
          this.prisma.aiChatSession.delete({ where: { id: activeSession.id } }),
        ]);
      }
      await this.prisma.aiUsageEvent.update({
        where: { id: usageEventId },
        data: {
          sessionId: activeSession?.id,
          status: 'Error',
          errorCode: error instanceof Error ? error.name : 'UnknownError',
        },
      });
      throw error;
    }
  }

  async summarizeChapter(userId: string, chapterId: string) {
    const [settings, user, chapter] = await Promise.all([
      this.settingsService.getSettings(),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { isLocked: true, aiBlocked: true },
      }),
      this.prisma.chapter.findUnique({
        where: { id: chapterId },
        select: {
          id: true,
          number: true,
          title: true,
          content: {
            select: { type: true, title: true, publicationStatus: true },
          },
        },
      }),
    ]);

    if (!settings.enabled) throw new ForbiddenException('Trợ lý AI hiện đang tắt');
    if (!user || user.isLocked || user.aiBlocked) {
      throw new ForbiddenException('Tài khoản hiện không được phép sử dụng AI');
    }
    if (
      !chapter ||
      chapter.content.type !== 'Novel' ||
      chapter.content.publicationStatus !== 'Published'
    ) {
      throw new NotFoundException('Không tìm thấy chapter Novel khả dụng');
    }

    const chapterContent = await this.novelService.getChapterText(chapterId, userId);
    const text = chapterContent.textBody.trim();
    if (!text) throw new BadRequestException('Chapter chưa có nội dung để tóm tắt');
    if (text.length > MAX_AI_CHAPTER_SUMMARY_CHARS) {
      throw new BadRequestException(
        'Chapter quá dài để tóm tắt trong một yêu cầu. Vui lòng liên hệ quản trị viên.',
      );
    }

    const usageEventId = await this.reserveDailyUsage(userId, settings.dailyLimit);
    try {
      const generated = await this.provider.summarizeChapter({
        novelTitle: chapter.content.title,
        chapterNumber: chapter.number,
        chapterTitle: chapter.title,
        chapterText: text,
      });

      await this.prisma.aiUsageEvent.update({
        where: { id: usageEventId },
        data: {
          status: 'Success',
          promptTokens: generated.promptTokens,
          completionTokens: generated.completionTokens,
        },
      });

      return {
        chapterId: chapter.id,
        novelTitle: chapter.content.title,
        chapterNumber: chapter.number,
        chapterTitle: chapter.title,
        summary: generated.answer,
      };
    } catch (error) {
      await this.prisma.aiUsageEvent.update({
        where: { id: usageEventId },
        data: {
          status: 'Error',
          errorCode: error instanceof Error ? error.name : 'UnknownError',
        },
      });
      throw error;
    }
  }

  private async generateChapterSummaryResponse(
    userId: string,
    novelId: string | null,
    chapterNumber: number | null,
  ) {
    if (!novelId) {
      return {
        answer: 'Hãy mở Trợ lý AI từ trang của một Novel trước khi yêu cầu tóm tắt chapter.',
        promptTokens: null,
        completionTokens: null,
      };
    }

    if (chapterNumber === null) {
      return {
        answer: 'Bạn muốn tóm tắt chapter số mấy? Hãy nhập số chapter, ví dụ: “Tóm tắt chapter 1”.',
        promptTokens: null,
        completionTokens: null,
      };
    }

    const chapter = await this.prisma.chapter.findFirst({
      where: {
        contentId: novelId,
        number: chapterNumber,
        moderationStatus: 'Published',
      },
      select: {
        id: true,
        number: true,
        title: true,
        content: { select: { title: true } },
      },
    });

    if (!chapter) {
      return {
        answer: `Không tìm thấy chapter ${chapterNumber} đã xuất bản trong Novel hiện tại.`,
        promptTokens: null,
        completionTokens: null,
      };
    }

    const chapterContent = await this.novelService.getChapterText(chapter.id, userId);
    const text = chapterContent.textBody.trim();
    if (!text) throw new BadRequestException('Chapter chưa có nội dung để tóm tắt');
    if (text.length > MAX_AI_CHAPTER_SUMMARY_CHARS) {
      throw new BadRequestException(
        'Chapter quá dài để tóm tắt trong một yêu cầu. Vui lòng liên hệ quản trị viên.',
      );
    }

    return this.provider.summarizeChapter({
      novelTitle: chapter.content.title,
      chapterNumber: chapter.number,
      chapterTitle: chapter.title,
      chapterText: text,
    });
  }


  private async getDailyUsage(userId: string): Promise<number> {


    const usage = await this.prisma.aiUsageDaily.findUnique({
      where: { userId_date: { userId, date: this.getUtcDate() } },
      select: { count: true },
    });
    return usage?.count ?? 0;
  }

  private getChapterSummaryRequest(
    message: string,
  ): { chapterNumber: number | null } | null {
    const asksForSummary =
      /(tóm\s*tắt|tom\s*tat|tóm\s*lược|tom\s*luoc|nội\s*dung|noi\s*dung|summari[sz]|summary)/i.test(
        message,
      );
    if (!asksForSummary || !/(?:chương|chapter)\b/i.test(message)) return null;

    const chapterNumberMatch = /(?:chương|chapter)\s*(?:số\s*)?(\d+)/i.exec(message);
    const chapterNumber = chapterNumberMatch
      ? Number(chapterNumberMatch[1])
      : null;
    return {
      chapterNumber:
        chapterNumber !== null && Number.isSafeInteger(chapterNumber) && chapterNumber > 0
          ? chapterNumber
          : null,
    };
  }





  private async reserveDailyUsage(userId: string, limit: number): Promise<string> {



    const date = this.getUtcDate();



    await this.prisma.aiUsageDaily.upsert({
      where: { userId_date: { userId, date } },
      update: {},
      create: { userId, date, count: 0 },
    });


    const usage = await this.getDailyUsage(userId);
    if (usage >= limit) {
      throw new HttpException(
        'Bạn đã sử dụng hết lượt hỏi AI trong ngày',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }


    const [, event] = await this.prisma.$transaction([
      this.prisma.aiUsageDaily.update({
        where: { userId_date: { userId, date } },
        data: { count: { increment: 1 } },
      }),

      this.prisma.aiUsageEvent.create({
        data: { userId, status: 'Processing' },
        select: { id: true },
      }),
    ]);
    return event.id;
  }

  private getUtcDate(): Date {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }

}

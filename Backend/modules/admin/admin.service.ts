

import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ContentService } from '../content/content/content.service';
import { ChapterService } from '../content/chapter/chapter.service';
import { PublisherService } from '../content/publisher/publisher.service';
import { UpdateAdminUserDto } from './dto/update-admin-user.dto';
import { ReportStatus, ReportTargetType } from '../../common/constants/report.enum';

@Injectable()
export class AdminService{
    constructor (
        private readonly prisma: PrismaService,
        private readonly contentService: ContentService,
        private readonly chapterService: ChapterService,
        private readonly publisherService: PublisherService,
    ){}
    async getPublisherDocument(publisherId: string) {
        const publisher = await this.prisma.publisher.findUnique({
            where: { id: publisherId },
            select: {
                verificationDocumentUrl: true,
                verificationDocumentPreviewUrls: true,
            },
        });
        if (!publisher?.verificationDocumentUrl) {
            throw new NotFoundException('Publisher chưa nộp tài liệu xác minh');
        }
        const url = publisher.verificationDocumentUrl;
        return {
            url,
            previewUrls: publisher.verificationDocumentPreviewUrls,
            type: /\.pdf(?:$|[?#])/i.test(url)
                ? 'application/pdf'
                : 'image',
        };
    }
    ApproveContent(id: string){
        return this.contentService.approve(id);
    }
    RejectContent(id: string, reason?: string){
        return this.contentService.reject(id, reason);
    }
    HideContent(id: string){
        return this.contentService.hide(id);
    }
    RestoreContent(id: string) {
        return this.contentService.restore(id);
    }
    ApproveChapter(id: string) {
        return this.chapterService.approvePendingChapter(id);
    }
    GetChapterDetail(id: string) {
        return this.chapterService.findForAdmin(id);
    }
    getPendingChapters() {
        return this.prisma.chapter.findMany({
            where: {
                moderationStatus: 'PendingReview',
                content: { is: { publicationStatus: 'Published' } },
            },
            select: {
                id: true,
                contentId: true,
                number: true,
                title: true,
                content: {
                    select: {
                        id: true,
                        title: true,
                        type: true,
                        uploader: { select: { username: true } },
                    },
                },
            },
            orderBy: [{ content: { createdAt: 'desc' } }, { number: 'asc' }],
        });
    }
    RejectChapter(id: string) {
        return this.chapterService.rejectPendingChapter(id);
    }
    AprroveVerification(id: string){
        return this.publisherService.approveVerification(id);
    }
    RejectVerification(id: string){
        return this.publisherService.rejectVerification(id);
    }


    async getAllUsers() {
        return this.prisma.user.findMany({
            select: {
                id: true,
                username: true,
                email: true,
                role: true,
                bio: true,
                isLocked: true,
                createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
        });
    }

    async getAllComments() {
        const comments = await this.prisma.comment.findMany({
            where: { moderationStatus: 'Published' },
            select: {
                id: true,
                body: true,
                parentCommentId: true,
                createdAt: true,
                user: { select: { id: true, username: true } },
                content: { select: { id: true, title: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        const pendingReports = await this.prisma.report.findMany({
            where: {
                targetType: ReportTargetType.Comment,
                status: ReportStatus.Pending,
                targetId: { in: comments.map((comment) => comment.id) },
            },
            select: { targetId: true },
        });
        const pendingReportCounts = new Map<string, number>();
        for (const report of pendingReports) {
            pendingReportCounts.set(
                report.targetId,
                (pendingReportCounts.get(report.targetId) ?? 0) + 1,
            );
        }

        return comments.map((comment) => ({
            ...comment,
            pendingReportCount: pendingReportCounts.get(comment.id) ?? 0,
        }));
    }

    async hideComment(commentId: string) {
        const comment = await this.prisma.comment.findUnique({
            where: { id: commentId },
            select: { id: true },
        });
        if (!comment) {
            throw new NotFoundException('Không tìm thấy bình luận');
        }

        await this.prisma.comment.update({
            where: { id: commentId },
            data: { moderationStatus: 'Hidden' },
        });
        return { hidden: true };
    }

    async updateUser(userId: string, dto: UpdateAdminUserDto) {
        const existingUser = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!existingUser) {
            throw new NotFoundException('Không tìm thấy người dùng');
        }
        if (existingUser.role === 'Admin') {
            throw new ForbiddenException('Không thể chỉnh sửa tài khoản Admin tại đây');
        }

        if (dto.username || dto.email) {
            const conflictingUser = await this.prisma.user.findFirst({
                where: {
                    id: { not: userId },
                    OR: [
                        ...(dto.username ? [{ username: dto.username }] : []),
                        ...(dto.email ? [{ email: dto.email }] : []),
                    ],
                },
                select: { id: true },
            });
            if (conflictingUser) {
                throw new ConflictException('Tên đăng nhập hoặc email đã được sử dụng');
            }
        }

        return this.prisma.user.update({
            where: { id: userId },
            data: {
                username: dto.username,
                email: dto.email,
                role: dto.role,
                bio: dto.bio,
            },
            select: {
                id: true,
                username: true,
                email: true,
                role: true,
                bio: true,
                isLocked: true,
                createdAt: true,
            },
        });
    }

    async LockUser(userId: string, adminId: string){
        if (userId === adminId) {
            throw new ForbiddenException('Không thể khóa tài khoản Admin đang đăng nhập');
        }
        const user = await this.prisma.user.findUnique({where: {id: userId}});
        if (!user){
            throw new NotFoundException('Không tìm thấy người dùng');
        }
        if (user.role === 'Admin') {
            throw new ForbiddenException('Không thể khóa tài khoản Admin tại đây');
        }

        await this.prisma.$transaction([
            this.prisma.user.update({ where: { id: userId },data: { isLocked: true },}),

            this.prisma.refreshToken.updateMany({ where: { userId, isRevoked: false }, data: { isRevoked: true }, }),
        ]);

        return {locked: true};
    }
    async UnlockUser(userId: string){
        const user = await this.prisma.user.findUnique({where: {id: userId}});
        if ( !user){
            throw new NotFoundException('can not find the person you looking for');
        }
        await this.prisma.user.update({where: { id: userId }, data: { isLocked: false },});
        return { locked: false };
    }


    async getReviewQueue(){
        const [pendingContent, pendingPublisher] = await Promise.all([

            this.prisma.content.findMany({ where: {publicationStatus: 'PendingApproval'}, include: {uploader: {select: { id: true, username: true}}},orderBy: {createdAt: 'asc'},}),

            this.prisma.publisher.findMany({
                where: {verificationStatus: 'Pending'},
                include:{user:{select: {id: true, username: true, email: true}}},
            }),
        ]);
        return {pendingContent, pendingPublisher}
    }

    async getAllContents() {
        return this.prisma.content.findMany({
            include: {
                uploader: { select: { id: true, username: true } },
                publisher: true,
            },
            orderBy: { createdAt: 'desc' }
        });
    }

    async getContentDetail(contentId: string) {
        const content = await this.prisma.content.findUnique({
            where: { id: contentId },
            include: {
                genres: { include: { genre: true } },
                tags: { include: { tag: true } },
                chapters: { orderBy: { number: 'asc' } },
                uploader: { select: { id: true, username: true } },
                publisher: true,
                parentContent: { select: { id: true, title: true } },
            },
        });
        if (!content) throw new NotFoundException('Không tìm thấy Content');
        return content;
    }
}
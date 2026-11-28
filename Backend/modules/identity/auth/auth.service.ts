import { Injectable, BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterPublisherExternalDto } from './dto/register-publisher-external.dto';
import { CloudinaryService } from '../../../common/cloudinary/cloudinary.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findFirst({ where: { OR: [{ username: dto.username },
       { email: dto.email }] },});
    if (existing) {
      throw new ConflictException('Username or email has already existed');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.user.create({
      data: {
        username: dto.username,
        email: dto.email,
        passwordHash,
        role: dto.role || 'Reader', // lấy role từ DTO hoặc mặc định là Reader
      },
    });

    return this.issueTokens(user.id, user.role, user.username);
  }


  async registerPublisherExternal( dto: RegisterPublisherExternalDto, file: { buffer: Buffer; mimetype: string },
  ) {
    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ username: dto.username }, { email: dto.email }] },
    });
    if (existing) {
      throw new ConflictException('Username or email has already existed');
    }

    const verificationDocumentUrl = await this.cloudinary.uploadFile( file.buffer, 'publisher-verifications', file.mimetype,);
    const verificationDocumentPreviewUrls = file.mimetype === 'application/pdf'
      ? await this.cloudinary.uploadPdfPreviewPages(file.buffer, 'publisher-verifications')
      : [verificationDocumentUrl];


    const passwordHash = await bcrypt.hash(dto.password, 10);


    const user = await this.prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          username: dto.username,
          email: dto.email,
          passwordHash,
          role: 'Publisher', // Ép cứng role là Publisher
        },
      });

      await tx.publisher.create({
        data: {
          userId: newUser.id,
          organizationName: dto.organizationName,
          verificationDocumentUrl,
          verificationDocumentPreviewUrls,
          verificationStatus: 'Pending',
        },
      });

      return newUser;
    });


    return this.issueTokens(user.id, user.role, user.username);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findFirst({where: { OR: [{ username: dto.usernameOrEmail }, { email: dto.usernameOrEmail }],},});

    if (!user){
      throw new UnauthorizedException('wrong email or password');
    }
    if (user.isLocked) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_LOCKED',
        message: 'Tài khoản của bạn đã bị khóa bởi quản trị viên.',
      });
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);

    if (!passwordValid) throw new UnauthorizedException('wrong password');

    return this.issueTokens(user.id, user.role, user.username);
  }


  async refresh(refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const stored = await tx.refreshToken.findUnique({
        where: { tokenHash },
      });

      if (!stored || stored.isRevoked || stored.expiresAt <= now) {
        throw new UnauthorizedException('Refresh token is expired');
      }

      const user = await tx.user.findUnique({ where: { id: stored.userId } });
      if (!user || user.isLocked) {
        throw new UnauthorizedException('this account is not valid');
      }

      const claimedToken = await tx.refreshToken.updateMany({
        where: {
          tokenHash,
          isRevoked: false,
          expiresAt: { gt: now },
        },
        data: { isRevoked: true },
      });
      if (claimedToken.count !== 1) {
        throw new UnauthorizedException('Refresh token is expired');
      }

      const tokens = this.createTokenPair(user.id, user.role, user.username);
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: tokens.tokenHash,
          expiresAt: tokens.expiresAt,
        },
      });

      return {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      };
    });
  }

  async logout(refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash },
      data: { isRevoked: true },
    });
    return { message: 'log out successfully' };
  }
  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        isLocked: true,
        onboardingCompletedAt: true,
      },
    });
    if (!user) throw new UnauthorizedException('User not found');
    return user;
  }


  async saveGenrePreferences(userId: string, genreIds: string[]) {

    const uniqueGenreIds = [...new Set(genreIds)];



    if ( uniqueGenreIds.length !== genreIds.length || (uniqueGenreIds.length > 0 && uniqueGenreIds.length < 3) || uniqueGenreIds.length > 5
    ) {
      throw new BadRequestException('Chọn từ 3 đến 5 thể loại hoặc bỏ qua onboarding');
    }



    const availableGenres = await this.prisma.genre.count({ where: { id: { in: uniqueGenreIds } }, });
    if (availableGenres !== uniqueGenreIds.length) {
      throw new BadRequestException('Một hoặc nhiều thể loại không tồn tại');
    }


    await this.prisma.$transaction(async (tx) => {
      await tx.userGenrePreference.deleteMany({ where: { userId } });
      if (uniqueGenreIds.length > 0) {
        await tx.userGenrePreference.createMany({ data: uniqueGenreIds.map((genreId) => ({ userId, genreId })),});
        //chuyển mỗi uniquegenreid thành 1 object gồm userId và genreId để lưu vào userGenrePreference
        //uniqueGenreIds chỉ cung cấp genreId; userId đã có sẵn từ tham số của hàm
      }

      await tx.user.update({
        where: { id: userId },
        data: { onboardingCompletedAt: new Date() },
      });
    });

    return this.getGenrePreferences(userId);
  }

  async getGenrePreferences(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        onboardingCompletedAt: true,
        genrePreferences: { include: { genre: true }, orderBy: { genre: { name: 'asc' } } },
      },
    });
    if (!user) throw new UnauthorizedException('User not found');
    return {
      onboardingCompletedAt: user.onboardingCompletedAt,
      genres: user.genrePreferences.map(({ genre }) => genre),
      //Lấy danh sách thể loại mà người dùng yêu thích từ user.genrePreferences, rồi tạo một mảng mới chỉ chứa thông tin của từng genre.
      //map() duyệt từng phần tử trong genrePreferences.
      //({ genre }) lấy riêng thuộc tính genre từ phần tử đó.
      //=> genre trả về chính đối tượng genre vừa lấy.
    };
  }

  private async issueTokens(userId: string, role: string, username?: string) {
    const tokens = this.createTokenPair(userId, role, username);
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: tokens.tokenHash,
        expiresAt: tokens.expiresAt,
      },
    });

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  }

  private createTokenPair(userId: string, role: string, username?: string) {
    const payload = { sub: userId, role, ...(username ? { username } : {}) };

    const accessToken = this.jwtService.sign(payload, {
      secret: process.env.JWT_ACCESS_SECRET,
      expiresIn: (process.env.JWT_ACCESS_EXPIRES ?? '15m') as unknown as JwtSignOptions['expiresIn'],
    });

    const refreshToken = crypto.randomBytes(64).toString('hex');

    const tokenHash = this.hashToken(refreshToken);


    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    return { accessToken, refreshToken, tokenHash, expiresAt };
  }

  private hashToken(token: string): string {

    return crypto.createHash('sha256').update(token).digest('hex');
  }
}
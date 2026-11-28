import { IsString, IsUUID } from 'class-validator';
import { CreateContentDto } from '../../content/dto/create-content.dto';

export class CreateFanTranslationDto extends CreateContentDto {
  @IsString()
  @IsUUID()
  parentContentId: string;
}
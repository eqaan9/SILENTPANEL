import { IsString, IsNotEmpty } from 'class-validator';

export class SavePlayitDto {
  @IsString()
  @IsNotEmpty()
  secretKey!: string;
}
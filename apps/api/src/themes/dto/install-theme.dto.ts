import { IsString, IsNotEmpty } from 'class-validator';

export class InstallThemeDto {
  @IsString()
  @IsNotEmpty()
  themeId!: string;
}
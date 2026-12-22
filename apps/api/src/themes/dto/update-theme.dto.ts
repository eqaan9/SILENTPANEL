import { IsOptional, IsString, IsNotEmpty } from 'class-validator';

export class UpdateThemeDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  themeId?: string;

  @IsOptional()
  @IsString()
  customCss?: string;

  @IsOptional()
  settings?: any;
}
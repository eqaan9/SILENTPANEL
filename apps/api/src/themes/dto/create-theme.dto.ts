import { IsString, IsOptional, IsBoolean, IsObject, IsNotEmpty } from 'class-validator';

export class CreateThemeDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  slug!: string;

  @IsOptional()
  @IsString()
  author?: string;

  @IsString()
  @IsNotEmpty()
  version!: string;

  @IsOptional()
  @IsObject()
  manifest?: Record<string, any>;

  @IsOptional()
  @IsString()
  previewUrl?: string;

  @IsOptional()
  @IsBoolean()
  featured?: boolean;
}

export class AdminUpdateThemeDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  author?: string;

  @IsOptional()
  @IsString()
  version?: string;

  @IsOptional()
  @IsObject()
  manifest?: Record<string, any>;

  @IsOptional()
  @IsString()
  previewUrl?: string;

  @IsOptional()
  @IsBoolean()
  featured?: boolean;
}
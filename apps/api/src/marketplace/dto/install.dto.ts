import { IsString, IsOptional, IsIn, IsNotEmpty } from 'class-validator';

export class InstallMarketplaceDto {
  @IsString()
  @IsNotEmpty()
  @IsIn(['modrinth', 'curseforge'])
  provider!: string;

  @IsString()
  @IsNotEmpty()
  projectId!: string;

  @IsOptional()
  @IsString()
  versionId?: string;

  @IsIn(['plugin', 'mod', 'modpack'])
  type!: 'plugin' | 'mod' | 'modpack';

  @IsOptional()
  @IsString()
  gameVersion?: string;

  @IsOptional()
  @IsString()
  loader?: string;
}
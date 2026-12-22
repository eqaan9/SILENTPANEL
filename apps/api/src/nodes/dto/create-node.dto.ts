import { IsString, IsOptional, IsIP } from 'class-validator';

export class CreateNodeDto {
  @IsString()
  name!: string;

  @IsString()
  publicAddress!: string;

  @IsOptional()
  @IsString()
  location?: string;
}

export class UpdateNodeDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  maintenance?: boolean;

  @IsOptional()
  @IsString()
  publicAddress?: string;

  @IsOptional()
  @IsString()
  privateAddress?: string;

  @IsOptional()
  @IsString()
  agentVersion?: string;
}
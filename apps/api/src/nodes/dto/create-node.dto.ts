import { IsString, IsOptional, IsIP, IsNumber, IsIn } from 'class-validator';

export class CreateNodeDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @IsIn(['outbound', 'direct'])
  connectionMode?: string;

  @IsOptional()
  @IsString()
  publicAddress?: string;

  @IsOptional()
  @IsString()
  hostname?: string;

  @IsOptional()
  @IsString()
  privateAddress?: string;

  @IsOptional()
  @IsNumber()
  cpuCores?: number;

  @IsOptional()
  @IsNumber()
  memoryMb?: number;

  @IsOptional()
  @IsNumber()
  diskMb?: number;

  @IsOptional()
  @IsString()
  diskType?: string;

  @IsOptional()
  @IsString()
  sftpAddress?: string;

  @IsOptional()
  @IsNumber()
  sftpPort?: number;

  @IsOptional()
  @IsNumber()
  servicePort?: number;
}

export class UpdateNodeDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @IsIn(['outbound', 'direct'])
  connectionMode?: string;

  @IsOptional()
  @IsString()
  publicAddress?: string;

  @IsOptional()
  @IsString()
  hostname?: string;

  @IsOptional()
  @IsString()
  privateAddress?: string;

  @IsOptional()
  @IsString()
  agentVersion?: string;

  @IsOptional()
  @IsNumber()
  cpuCores?: number;

  @IsOptional()
  @IsNumber()
  memoryMb?: number;

  @IsOptional()
  @IsNumber()
  diskMb?: number;

  @IsOptional()
  maintenance?: boolean;
}
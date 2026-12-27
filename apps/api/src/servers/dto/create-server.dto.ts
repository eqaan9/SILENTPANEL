import { IsString, IsInt, IsNumber, Min, Max, IsOptional, IsObject, IsIn } from 'class-validator';

export class CreateServerDto {
  @IsString()
  name!: string;

  @IsString()
  nodeId!: string;

  @IsString()
  software!: string;

  @IsString()
  version!: string;

  @IsString()
  @IsIn(['8', '11', '17', '21', '25'])
  javaVersion!: string;

  @IsInt()
  @Min(128)
  memoryMb!: number;

  @IsNumber()
  @Min(0.1)
  cpuLimit!: number;

  @IsInt()
  @Min(128)
  diskMb!: number;

  @IsOptional()
  @IsString()
  ownerId?: string;

  @IsOptional()
  @IsString()
  allocationId?: string;

  @IsOptional()
  @IsString()
  startupCmd?: string;
}

export class UpdateServerSettingsDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  software?: string;

  @IsOptional()
  @IsString()
  version?: string;

  @IsOptional()
  @IsString()
  iconUrl?: string;

  @IsOptional()
  @IsString()
  coverUrl?: string | null;

  @IsOptional()
  @IsString()
  joinAddress?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(128)
  memoryMb?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.1)
  cpuLimit?: number;

  @IsOptional()
  @IsInt()
  @Min(128)
  diskMb?: number;

  @IsOptional()
  @IsString()
  startupCmd?: string;

  @IsOptional()
  @IsString()
  javaFlags?: string;

  @IsOptional()
  autoRestart?: boolean;

  @IsOptional()
  @IsObject()
  properties?: Record<string, any>;
}

export class ServerCommandDto {
  @IsString()
  command!: string;
}

export class ServerPlayersActionDto {
  @IsString()
  action!: 'kick' | 'op' | 'deop' | 'ban' | 'unban' | 'pardon' | 'whitelist' | 'whitelist_add' | 'whitelist_remove' | 'say';

  @IsOptional()
  @IsString()
  player?: string;
}

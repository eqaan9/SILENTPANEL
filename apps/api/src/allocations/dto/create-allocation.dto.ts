import { IsString, IsInt, Min, Max, IsOptional } from 'class-validator';

export class CreateAllocationDto {
  @IsString()
  nodeId!: string;

  @IsString()
  ip!: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  port!: number;

  @IsOptional()
  @IsString()
  alias?: string | null;
}

export class CreateAllocationRangeDto {
  @IsString()
  nodeId!: string;

  @IsString()
  ip!: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  startPort!: number;

  @IsInt()
  @Min(1)
  @Max(65535)
  endPort!: number;

  @IsOptional()
  @IsString()
  alias?: string | null;
}

export class AssignAllocationDto {
  @IsString()
  serverId!: string;
}
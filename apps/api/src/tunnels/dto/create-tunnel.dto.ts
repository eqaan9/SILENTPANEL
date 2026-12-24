import { IsString, IsInt, IsOptional, IsIn, Min, Max, IsNotEmpty, IsBoolean } from 'class-validator';

export class CreateTunnelDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  localPort!: number;

  @IsOptional()
  @IsString()
  protocol?: string;

  @IsOptional()
  @IsString()
  edition?: string;

  // The public endpoint is typed in by the user after creating the tunnel
  // in the Playit dashboard. Validation runs in the service so ownership
  // errors still return 403/404 before field errors.
  @IsOptional()
  @IsString()
  hostname?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  port?: number;
}

export class CheckTunnelDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  localPort?: number;

  @IsOptional()
  @IsString()
  protocol?: string;

  @IsOptional()
  @IsString()
  edition?: string;

  @IsOptional()
  @IsString()
  hostname?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  port?: number;
}

export class UpdateConnectionMethodDto {
  @IsString()
  @IsIn(['direct', 'playit'])
  connectionMethod!: 'direct' | 'playit';
}

export class InstallPlayitAgentDto {
  @IsString()
  @IsNotEmpty()
  secretKey!: string;
}

export class ConfirmDto {
  @IsOptional()
  @IsBoolean()
  confirm?: boolean;
}

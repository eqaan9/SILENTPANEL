import { IsString, IsInt, IsOptional, IsIn, Min, Max, IsNotEmpty } from 'class-validator';

export class CreateTunnelDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  localPort!: number;

  @IsOptional()
  @IsIn(['tcp', 'udp', 'both'])
  protocol?: 'tcp' | 'udp' | 'both';
}
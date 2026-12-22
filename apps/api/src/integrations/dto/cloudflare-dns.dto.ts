import { IsString, IsInt, IsOptional, IsBoolean, Min, IsNotEmpty } from 'class-validator';

export class CloudflareDnsDto {
  @IsString()
  @IsNotEmpty()
  type!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  content!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  ttl?: number;

  @IsOptional()
  @IsBoolean()
  proxied?: boolean;
}
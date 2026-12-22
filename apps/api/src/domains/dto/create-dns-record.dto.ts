import { IsString, IsInt, IsOptional, Min, IsNotEmpty } from 'class-validator';

export class CreateDnsRecordDto {
  @IsString()
  @IsNotEmpty()
  type!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  value!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  ttl?: number;
}
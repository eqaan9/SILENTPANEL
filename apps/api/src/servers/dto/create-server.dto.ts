import { IsString, IsInt, IsNumber, Min } from 'class-validator';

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
}
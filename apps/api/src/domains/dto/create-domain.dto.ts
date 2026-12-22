import { IsString, IsOptional, IsIn, IsNotEmpty } from 'class-validator';

export class CreateDomainDto {
  @IsString()
  @IsNotEmpty()
  hostname!: string;

  @IsOptional()
  @IsIn(['panel', 'game', 'node'])
  type?: 'panel' | 'game' | 'node';
}
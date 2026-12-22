import { IsOptional, IsIn } from 'class-validator';

export class UpdateDomainDto {
  @IsOptional()
  @IsIn(['panel', 'game', 'node'])
  type?: 'panel' | 'game' | 'node';
}
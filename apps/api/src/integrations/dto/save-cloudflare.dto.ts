import { IsString, IsNotEmpty } from 'class-validator';

export class SaveCloudflareDto {
  @IsString()
  @IsNotEmpty()
  apiToken!: string;
}
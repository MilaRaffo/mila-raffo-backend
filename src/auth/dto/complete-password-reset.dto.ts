import { IsString, MaxLength, MinLength } from 'class-validator';

export class CompletePasswordResetDto {
  @IsString() token: string;
  @IsString() @MinLength(8) @MaxLength(50) newPassword: string;
}

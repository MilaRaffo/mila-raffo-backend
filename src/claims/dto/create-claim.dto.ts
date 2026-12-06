import { IsEmail, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateClaimDto {
  @IsString() @MinLength(2) @MaxLength(150) fullName: string;
  @IsString() @MinLength(5) @MaxLength(30) documentNumber: string;
  @IsEmail() email: string;
  @IsString() @MinLength(6) @MaxLength(30) phone: string;
  @IsString() @MinLength(5) @MaxLength(250) address: string;
  @IsOptional() @IsString() @MaxLength(50) orderNumber?: string;
  @IsEnum(['reclamo', 'queja']) claimType: 'reclamo' | 'queja';
  @IsString() @MinLength(10) @MaxLength(5000) detail: string;
  @IsString() @MinLength(5) @MaxLength(5000) request: string;
}

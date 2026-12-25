import { IsEmail } from 'class-validator';
import { NormalizeEmail } from '../../common/decorators/normalize-email.decorator';

export class RequestPasswordResetDto {
  @NormalizeEmail()
  @IsEmail()
  email: string;
}

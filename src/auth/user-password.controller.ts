import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type UUID } from 'crypto';
import { GetUser } from '../common/decorators/get-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { LoggerService } from '../common/services/logger.service';
import { RoleName } from '../roles/entities/role.entity';
import { User } from '../users/entities/user.entity';
import { SetUserPasswordDto } from './dto/set-user-password.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { PasswordResetService } from './password-reset.service';

// Vive en auth, no en users: AuthModule ya importa UsersModule.
@ApiTags('users')
@ApiBearerAuth()
@Controller('users/:id')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.SUPERADMIN)
export class UserPasswordController {
  constructor(
    private readonly passwords: PasswordResetService,
    private readonly logger: LoggerService,
  ) {}

  @Patch('password')
  @ApiOperation({ summary: 'Set a new password for a user (Superadmin only)' })
  @ApiResponse({ status: 200, description: 'Password updated' })
  @ApiResponse({ status: 400, description: 'Invalid password or own account' })
  @ApiResponse({ status: 404, description: 'User not found' })
  async setPassword(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: SetUserPasswordDto,
    @GetUser() actor: User,
  ) {
    // La contraseña propia se cambia con el correo o indicando la actual; aquí no se pide.
    if (id.toLowerCase() === actor.id) {
      throw new BadRequestException(
        'You cannot set your own password here. Use the reset email instead',
      );
    }
    const result = await this.passwords.setPassword(id, dto.newPassword);
    this.logger.security('User Password Set By Superadmin', {
      userId: actor.id,
      resource: 'user',
      resourceId: id,
    });
    return result;
  }

  @Post('password-reset-email')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Email a user a link to set their password (Superadmin only)',
  })
  @ApiResponse({ status: 202, description: 'Email queued' })
  @ApiResponse({ status: 400, description: 'User account is inactive' })
  @ApiResponse({ status: 404, description: 'User not found' })
  async sendResetEmail(
    @Param('id', ParseUUIDPipe) id: UUID,
    @GetUser() actor: User,
  ) {
    const result = await this.passwords.sendSetPasswordEmail(id);
    this.logger.security('Password Email Sent By Superadmin', {
      userId: actor.id,
      resource: 'user',
      resourceId: id,
    });
    return result;
  }
}

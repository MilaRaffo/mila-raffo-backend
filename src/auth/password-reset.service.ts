import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'crypto';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from '../users/entities/user.entity';
import { MailQueueService } from '../mail/mail-queue.service';
import { PasswordReset } from './entities/password-reset.entity';

@Injectable()
export class PasswordResetService {
  constructor(
    @InjectRepository(PasswordReset) private readonly resets: Repository<PasswordReset>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly mail: MailQueueService,
  ) {}

  async request(email: string) {
    const user = await this.users.findOne({ where: { email: email.trim().toLowerCase() } });
    if (!user || !user.isActive) return { message: 'If the account exists, an email will be sent' };

    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const siteUrl = process.env.SITE_URL || 'http://localhost:3001';
    await this.resets.manager.transaction(async (manager) => {
      const reset = await manager.getRepository(PasswordReset).save({
        userId: user.id, tokenHash,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      });
      await this.mail.enqueue(
        `password-reset:${reset.id}`, user.email, 'Restablece tu contraseña de Mila Raffo',
        `Hola ${user.name}, abre este enlace para establecer una nueva contraseña (válido por 30 minutos): ${siteUrl}/restablecer-contrasena?token=${token}\nSi no lo solicitaste, ignora este correo.`,
        manager,
      );
    });
    return { message: 'If the account exists, an email will be sent' };
  }

  async complete(token: string, newPassword: string) {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await this.resets.manager.transaction(async (manager) => {
      const reset = await manager.getRepository(PasswordReset).createQueryBuilder('reset')
        .setLock('pessimistic_write')
        .where('reset.token_hash = :tokenHash', { tokenHash })
        .getOne();
      if (!reset || reset.usedAt || reset.expiresAt <= new Date()) {
        throw new BadRequestException('Reset link is invalid or expired');
      }
      const password = await bcrypt.hash(newPassword, 10);
      await manager.getRepository(User).createQueryBuilder().update()
        .set({ password, tokenVersion: () => 'token_version + 1' })
        .where('id = :id', { id: reset.userId }).execute();
      reset.usedAt = new Date();
      await manager.getRepository(PasswordReset).save(reset);
      await manager.getRepository(PasswordReset).createQueryBuilder().update()
        .set({ usedAt: new Date() })
        .where('user_id = :userId AND used_at IS NULL', { userId: reset.userId })
        .execute();
    });
    return { message: 'Password updated' };
  }
}

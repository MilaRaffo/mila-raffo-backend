import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes, type UUID } from 'crypto';
import { EntityManager, IsNull, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from '../users/entities/user.entity';
import { type EmailBlock, type EmailContent, siteUrl } from '../mail/email-content';
import { MailQueueService } from '../mail/mail-queue.service';
import { PasswordReset } from './entities/password-reset.entity';

type LinkRecipient = Pick<User, 'id' | 'name' | 'email'>;

const linkBlocks = (label: string, url: string, expiry: EmailBlock, ignore: string): EmailBlock[] => [
  { type: 'button', label, url },
  expiry,
  { type: 'divider' },
  { type: 'note', text: '¿El botón no funciona? Copia este enlace en tu navegador:', link: { label: url, url } },
  { type: 'note', text: ignore },
];

@Injectable()
export class PasswordResetService {
  constructor(
    @InjectRepository(PasswordReset) private readonly resets: Repository<PasswordReset>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly mail: MailQueueService,
  ) {}

  async request(email: string) {
    const user = await this.users.findOne({ where: { email } });
    if (!user || !user.isActive) return { message: 'If the account exists, an email will be sent' };

    await this.sendLink(user, 30 * 60 * 1000, 'Restablece tu contraseña de MilaRaffo', (link) => ({
      title: 'Restablece tu contraseña',
      preview: 'El enlace vale por 30 minutos.',
      blocks: [
        { type: 'text', text: `Hola, ${user.name}. Recibimos una solicitud para cambiar la contraseña de tu cuenta.` },
        ...linkBlocks('Cambiar contraseña', link, { type: 'note', text: 'El enlace vale por 30 minutos.' },
          'Si no lo solicitaste, ignora este correo: tu contraseña no cambiará.'),
      ],
    }));
    return { message: 'If the account exists, an email will be sent' };
  }

  /** Enlace enviado por un superadministrador; dura más porque el usuario no lo está esperando. */
  async sendSetPasswordEmail(userId: UUID) {
    const user = await this.findUser(userId);
    if (!user.isActive) throw new BadRequestException('User account is inactive');

    await this.sendLink(user, 24 * 60 * 60 * 1000, 'Establece tu contraseña de MilaRaffo', (link) => ({
      title: 'Establece tu contraseña',
      preview: 'El enlace vale por 24 horas.',
      blocks: [
        { type: 'text', text: `Hola, ${user.name}. Te enviamos este enlace para que establezcas la contraseña de tu cuenta.` },
        ...linkBlocks('Establecer contraseña', link, { type: 'note', text: 'El enlace vale por 24 horas.' },
          'Si no lo esperabas, ignora este correo: tu contraseña actual no cambiará.'),
      ],
    }), true);
    return { message: 'Password email queued' };
  }

  /** Aviso de cuenta nueva, dentro de la transacción que crea al usuario. */
  async sendWelcomeEmail(user: LinkRecipient, manager: EntityManager) {
    await this.sendLink(user, 24 * 60 * 60 * 1000, 'Tu cuenta de MilaRaffo está lista', (link) => ({
      title: `${user.name}, tu cuenta está lista`,
      preview: 'Establece tu contraseña para entrar.',
      photo: true,
      blocks: [
        { type: 'text', text: 'Creamos una cuenta para ti en MilaRaffo. Solo falta que establezcas tu contraseña.' },
        ...linkBlocks('Establecer contraseña', link, {
          type: 'note', text: 'El enlace vale por 24 horas. Si vence,',
          link: { label: 'pide otro aquí', url: `${siteUrl()}/recuperar-contrasena` },
        }, 'Si no esperabas este correo, puedes ignorarlo.'),
      ],
    }), false, manager);
  }

  /** Fija la contraseña, cierra las sesiones del usuario y anula sus enlaces pendientes. */
  async setPassword(userId: UUID, newPassword: string) {
    await this.findUser(userId);
    const password = await bcrypt.hash(newPassword, 10);
    await this.resets.manager.transaction(async (manager) => {
      await this.lockUser(manager, userId);
      await this.voidPending(manager, userId);
      await manager.getRepository(User).update(
        { id: userId }, { password, tokenVersion: () => 'token_version + 1' },
      );
    });
    return { message: 'Password updated' };
  }

  /** Todo cambio de contraseña o enlace bloquea primero al usuario: evita interbloqueos y enlaces sin anular. */
  private async lockUser(manager: EntityManager, id: UUID) {
    await manager.getRepository(User).findOne({
      where: { id }, select: { id: true }, loadEagerRelations: false,
      lock: { mode: 'pessimistic_write' },
    });
  }

  private async voidPending(manager: EntityManager, userId: string) {
    await manager.getRepository(PasswordReset).update(
      { userId, usedAt: IsNull() }, { usedAt: new Date() },
    );
  }

  private async findUser(id: UUID) {
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new NotFoundException(`User with ID ${id} not found`);
    return user;
  }

  private async sendLink(user: LinkRecipient, ttlMs: number, subject: string, content: (link: string) => EmailContent, replacePending = false, current?: EntityManager) {
    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const save = async (manager: EntityManager) => {
      await this.lockUser(manager, user.id);
      // No en request(): es público y cualquiera podría anular enlaces ajenos.
      if (replacePending) await this.voidPending(manager, user.id);
      const reset = await manager.getRepository(PasswordReset).save({
        userId: user.id, tokenHash,
        expiresAt: new Date(Date.now() + ttlMs),
      });
      await this.mail.enqueue(
        `password-reset:${reset.id}`, user.email, subject,
        content(`${siteUrl()}/restablecer-contrasena?token=${token}`),
        manager,
      );
    };
    await (current ? save(current) : this.resets.manager.transaction(save));
  }

  async complete(token: string, newPassword: string) {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await this.resets.manager.transaction(async (manager) => {
      const owner = await manager.getRepository(PasswordReset).findOne({ where: { tokenHash } });
      if (owner) await this.lockUser(manager, owner.userId as UUID);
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

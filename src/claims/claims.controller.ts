import { Body, Controller, Post, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { MailQueueService } from '../mail/mail-queue.service';
import { Claim } from './entities/claim.entity';
import { CreateClaimDto } from './dto/create-claim.dto';

@Controller('claims')
export class ClaimsController {
  constructor(
    @InjectRepository(Claim) private readonly claims: Repository<Claim>,
    private readonly mail: MailQueueService,
  ) {}

  @Post()
  @UseGuards(ThrottlerGuard)
  async create(@Body() claim: CreateClaimDto) {
    const inbox = process.env.CLAIMS_EMAIL;
    if (!inbox) throw new ServiceUnavailableException('Claims inbox is not configured');

    const number = `REC-${randomUUID().slice(0, 12).toUpperCase()}`;
    const text = [
      `Hoja de reclamación ${number}`,
      `Tipo: ${claim.claimType}`,
      `Nombre: ${claim.fullName}`,
      `Documento: ${claim.documentNumber}`,
      `Correo: ${claim.email}`,
      `Teléfono: ${claim.phone}`,
      `Dirección: ${claim.address}`,
      `Pedido: ${claim.orderNumber || 'No indicado'}`,
      `Detalle: ${claim.detail}`,
      `Solicitud: ${claim.request}`,
    ].join('\n');
    await this.claims.manager.transaction(async (manager) => {
      await manager.getRepository(Claim).save(manager.getRepository(Claim).create({ ...claim, number }));
      await this.mail.enqueue(`claim:${number}:business`, inbox, `Libro de reclamaciones ${number}`, text, manager);
      await this.mail.enqueue(`claim:${number}:customer`, claim.email, `Copia de tu reclamación ${number}`, text, manager);
    });
    return { number };
  }
}

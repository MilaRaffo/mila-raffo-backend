import { Body, Controller, Post, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { contactNote, type EmailBlock } from '../mail/email-content';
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
    const claimType = claim.claimType === 'queja' ? 'Queja' : 'Reclamo';
    const details: EmailBlock = { type: 'fields', fields: [
      { label: 'Tipo', value: claimType },
      { label: 'Nombre', value: claim.fullName },
      { label: 'Documento', value: claim.documentNumber },
      { label: 'Correo', value: claim.email },
      { label: 'Teléfono', value: claim.phone },
      { label: 'Dirección', value: claim.address },
      { label: 'Pedido', value: claim.orderNumber || 'No indicado' },
      { label: 'Detalle', value: claim.detail },
      { label: 'Solicitud', value: claim.request },
    ] };
    await this.claims.manager.transaction(async (manager) => {
      await manager.getRepository(Claim).save(manager.getRepository(Claim).create({ ...claim, number }));
      await this.mail.enqueue(`claim:${number}:business`, inbox, `Libro de reclamaciones ${number}`, {
        title: `Reclamación ${number}`, preview: `${claimType} de ${claim.fullName}`, blocks: [details],
      }, manager);
      await this.mail.enqueue(`claim:${number}:customer`, claim.email, `Copia de tu reclamación ${number}`, {
        title: 'Recibimos tu reclamación', preview: `Número ${number}`, blocks: [
          { type: 'text', text: 'Esta es la copia de lo que registraste. Guarda el número para cualquier consulta.' },
          { type: 'highlight', label: 'Número de reclamación', value: number },
          { type: 'divider' },
          details,
          contactNote('¿Necesitas agregar algo? Escríbenos a'),
        ],
      }, manager);
    });
    return { number };
  }
}

import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';

@Entity('claims')
export class Claim extends BaseEntity {
  @Column({ type: 'varchar', length: 80, unique: true }) number: string;
  @Column({ type: 'varchar', length: 150 }) fullName: string;
  @Column({ type: 'varchar', length: 30 }) documentNumber: string;
  @Column({ type: 'varchar', length: 255 }) email: string;
  @Column({ type: 'varchar', length: 30 }) phone: string;
  @Column({ type: 'varchar', length: 250 }) address: string;
  @Column({ type: 'varchar', length: 50, nullable: true }) orderNumber?: string;
  @Column({ type: 'varchar', length: 20 }) claimType: string;
  @Column({ type: 'text' }) detail: string;
  @Column({ type: 'text' }) request: string;
}

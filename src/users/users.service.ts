import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { PaginationDto } from '../common/dto/pagination.dto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { randomBytes, type UUID } from 'crypto';
import { RoleName } from '../roles/entities/role.entity';
import { UserListItemDto } from './dto/user-list-item.dto';
import { UserDetailDto } from './dto/user-detail.dto';
import { PasswordReset } from '../auth/entities/password-reset.entity';
import { PasswordResetService } from '../auth/password-reset.service';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly passwordResets: PasswordResetService,
  ) {}

  /** Alta hecha por un superadministrador: el usuario y su correo se guardan juntos o no se guardan. */
  async createAndNotify(createUserDto: CreateUserDto): Promise<UserDetailDto> {
    return this.usersRepository.manager.transaction(async (manager) => {
      const user = await this.create(
        createUserDto,
        manager.getRepository(User),
      );
      await this.passwordResets.sendWelcomeEmail(user, manager);
      return user;
    });
  }

  async create(
    createUserDto: CreateUserDto,
    repository = this.usersRepository,
  ): Promise<UserDetailDto> {
    const existingUser = await repository.findOne({
      where: { email: createUserDto.email },
    });

    if (existingUser) {
      throw new ConflictException('Email already exists');
    }

    // Sin contraseña nadie puede entrar hasta que el usuario abra su enlace.
    const hashedPassword = await bcrypt.hash(
      createUserDto.password ?? randomBytes(32).toString('hex'),
      10,
    );

    const user = repository.create({
      ...createUserDto,
      password: hashedPassword,
    });

    const savedUser = await repository.save(user);

    const createdUser = await this.findOneEntity(savedUser.id, repository);

    if (!createdUser) {
      throw new BadRequestException('User created but could not be loaded');
    }

    return UserDetailDto.fromEntity(createdUser);
  }

  async findAll(
    paginationDto: PaginationDto,
  ): Promise<PaginatedResult<UserListItemDto>> {
    const { limit = 10, offset = 0 } = paginationDto;

    const [users, total] = await this.usersRepository.findAndCount({
      take: limit,
      skip: offset,
      order: { createdAt: 'DESC' },
    });

    return {
      data: users.map((user) => UserListItemDto.fromEntity(user)),
      pagination: {
        total,
        limit,
        offset,
      },
    };
  }

  async findOne(id: UUID): Promise<UserDetailDto> {
    const user = await this.findOneEntity(id);
    return UserDetailDto.fromEntity(user);
  }

  async getUserById(id: UUID): Promise<User> {
    const user = await this.usersRepository.findOne({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    return user;
  }

  private async findOneEntity(
    id: UUID,
    repository = this.usersRepository,
  ): Promise<User> {
    const user = await repository.findOne({
      where: { id },
      relations: ['addresses'],
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .leftJoinAndSelect('user.role', 'role')
      .where('user.email = :email', { email })
      .getOne();
  }

  async getProfile(id: UUID): Promise<User> {
    const user = await this.usersRepository.findOne({
      where: { id },
      relations: ['addresses'],
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    return user;
  }

  async updateProfile(
    id: UUID,
    updateProfileDto: UpdateProfileDto,
  ): Promise<UserDetailDto> {
    const user = await this.getUserById(id);

    if (updateProfileDto.email && updateProfileDto.email !== user.email) {
      const existingUser = await this.usersRepository.findOne({
        where: { email: updateProfileDto.email },
      });

      if (existingUser && existingUser.id !== id) {
        throw new ConflictException('Email already exists');
      }
    }

    await this.saveChanges(user, updateProfileDto);

    const updatedUser = await this.findOneEntity(id);
    return UserDetailDto.fromEntity(updatedUser);
  }

  async update(
    id: UUID,
    updateUserDto: UpdateUserDto,
    currentUserRole?: RoleName,
  ): Promise<UserDetailDto> {
    const user = await this.findOneEntity(id);

    if (currentUserRole === RoleName.ADMIN) {
      if (
        user.role.name === RoleName.ADMIN ||
        user.role.name === RoleName.SUPERADMIN
      ) {
        throw new ForbiddenException(
          'Admins cannot modify other admins or superadmins',
        );
      }

      if (updateUserDto.roleId) {
        throw new ForbiddenException('Admins cannot change user roles');
      }
    }

    if (updateUserDto.email && updateUserDto.email !== user.email) {
      const existingUser = await this.usersRepository.findOne({
        where: { email: updateUserDto.email },
      });

      if (existingUser) {
        throw new ConflictException('Email already exists');
      }
    }

    await this.saveChanges(user, updateUserDto);
    const updatedUser = await this.findOneEntity(id);
    return UserDetailDto.fromEntity(updatedUser);
  }

  /**
   * Escribe solo los campos recibidos: guardar la entidad entera podría restaurar un
   * tokenVersion antiguo y reabrir sesiones cerradas.
   */
  private async saveChanges(
    user: User,
    dto: UpdateUserDto | UpdateProfileDto,
  ): Promise<void> {
    const changes = Object.fromEntries(
      Object.entries(dto).filter(([, value]) => value !== undefined),
    );
    if (Object.keys(changes).length === 0) return;

    await this.usersRepository.manager.transaction(async (manager) => {
      await manager.getRepository(User).update({ id: user.id }, changes);
      // Los enlaces ya enviados al correo anterior no deben dar acceso a la cuenta.
      if (dto.email && dto.email !== user.email) {
        await manager
          .getRepository(PasswordReset)
          .update(
            { userId: user.id, usedAt: IsNull() },
            { usedAt: new Date() },
          );
      }
    });
  }

  async updatePassword(id: UUID, newPassword: string): Promise<void> {
    const user = await this.findOneEntity(id);
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    await this.usersRepository.save(user);
  }

  async changePassword(
    id: UUID,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.id = :id', { id })
      .getOne();

    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    const isPasswordValid = await this.validatePassword(
      currentPassword,
      user.password,
    );

    if (!isPasswordValid) {
      throw new ForbiddenException('Current password is incorrect');
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    await this.usersRepository.save(user);
  }

  async remove(id: UUID, currentUserRole?: RoleName): Promise<void> {
    const user = await this.findOneEntity(id);

    if (currentUserRole === RoleName.ADMIN) {
      if (
        user.role.name === RoleName.ADMIN ||
        user.role.name === RoleName.SUPERADMIN
      ) {
        throw new ForbiddenException(
          'Admins cannot delete other admins or superadmins',
        );
      }
    }

    await this.usersRepository.softRemove(user);
  }

  async validatePassword(
    plainPassword: string,
    hashedPassword: string,
  ): Promise<boolean> {
    return bcrypt.compare(plainPassword, hashedPassword);
  }
}

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataScope, Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../auth/auth.types';
import { CreateUserDto, ListUsersQueryDto, UpdateUserDto } from './users.dto';

export interface SafeUserResponse {
  id: string;
  email: string;
  nama: string;
  role: Role;
  scopeId: string | null;
  scope: {
    id: string;
    kode: string;
    nama: string;
    dataScope: DataScope;
  } | null;
  wilayahId: string | null;
  cabangId: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  wilayah: { id: string; nama: string } | null;
  cabang: { id: string; nama: string; wilayahId: string | null } | null;
}

const USER_SELECT = {
  id: true,
  email: true,
  nama: true,
  role: true,
  scopeId: true,
  scope: {
    select: {
      id: true,
      kode: true,
      nama: true,
      dataScope: true,
    },
  },
  wilayahId: true,
  cabangId: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  wilayah: { select: { id: true, nama: true } },
  cabang: { select: { id: true, nama: true, wilayahId: true } },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  private mapScopeToRole(scopeKode: string, dataScope: DataScope): Role {
    if (scopeKode === 'SUPER_ADMIN') return Role.SUPER_ADMIN;
    if (scopeKode === 'ADMIN_WILAYAH') return Role.ADMIN_WILAYAH;
    if (scopeKode === 'ADMIN_CABANG') return Role.ADMIN_CABANG;
    if (scopeKode === 'PETUGAS_ABSENSI') return Role.PETUGAS_ABSENSI;
    // Untuk custom scope, jangan pernah memberi role SUPER_ADMIN agar tidak mem-bypass matriks izin
    if (dataScope === DataScope.WILAYAH) return Role.ADMIN_WILAYAH;
    return Role.PETUGAS_ABSENSI;
  }

  private async resolveScopeAndAssignment(
    actor: AuthUser,
    scopeIdInput: string | null | undefined,
    roleInput: Role | undefined,
    wilayahIdInput: string | null | undefined,
    cabangIdInput: string | null | undefined,
  ): Promise<{
    scopeId: string;
    role: Role;
    wilayahId: string | null;
    cabangId: string | null;
  }> {
    let scope = scopeIdInput
      ? await this.prisma.accessScope.findUnique({
          where: { id: scopeIdInput },
          select: { id: true, kode: true, dataScope: true },
        })
      : null;

    if (!scope && roleInput) {
      scope = await this.prisma.accessScope.findUnique({
        where: { kode: roleInput },
        select: { id: true, kode: true, dataScope: true },
      });
    }

    if (!scope) {
      throw new BadRequestException('Scope hak akses wajib dipilih dan valid.');
    }

    if (actor.dataScope !== DataScope.ALL && actor.role !== Role.SUPER_ADMIN) {
      if (scope.dataScope !== DataScope.CABANG) {
        throw new ForbiddenException(
          'Anda hanya dapat mengelola user dengan scope tingkat cabang.',
        );
      }
      if (!actor.wilayahId && actor.dataScope === DataScope.WILAYAH) {
        throw new ForbiddenException('Akun Anda belum memiliki wilayah.');
      }
    }

    const mappedRole = this.mapScopeToRole(scope.kode, scope.dataScope);

    if (scope.dataScope === DataScope.ALL) {
      return {
        scopeId: scope.id,
        role: mappedRole,
        wilayahId: null,
        cabangId: null,
      };
    }

    if (scope.dataScope === DataScope.WILAYAH) {
      const wilayahId = wilayahIdInput?.trim() || null;
      if (!wilayahId) {
        throw new BadRequestException(
          'Scope tingkat Wilayah wajib dihubungkan ke sebuah Wilayah.',
        );
      }
      const wilayah = await this.prisma.wilayahRef.findUnique({
        where: { id: wilayahId },
        select: { id: true },
      });
      if (!wilayah) {
        throw new BadRequestException('Wilayah yang dipilih tidak ditemukan.');
      }
      return {
        scopeId: scope.id,
        role: mappedRole,
        wilayahId: wilayah.id,
        cabangId: null,
      };
    }

    // Scope tingkat CABANG wajib memilih Cabang (dan konsisten dengan Wilayah)
    const cabangId = cabangIdInput?.trim() || null;
    if (!cabangId) {
      throw new BadRequestException(
        'Scope tingkat Cabang wajib memilih Wilayah dan Cabang.',
      );
    }

    const cabang = await this.prisma.cabangRef.findUnique({
      where: { id: cabangId },
      select: { id: true, wilayahId: true },
    });
    if (!cabang) {
      throw new BadRequestException('Cabang yang dipilih tidak ditemukan.');
    }

    const requestedWilayahId = wilayahIdInput?.trim() || null;
    if (
      requestedWilayahId &&
      cabang.wilayahId &&
      requestedWilayahId !== cabang.wilayahId
    ) {
      throw new BadRequestException(
        'Cabang yang dipilih tidak termasuk dalam Wilayah tersebut.',
      );
    }

    const resolvedWilayahId = cabang.wilayahId ?? requestedWilayahId;
    if (
      actor.dataScope === DataScope.WILAYAH &&
      resolvedWilayahId !== actor.wilayahId
    ) {
      throw new ForbiddenException(
        'Anda hanya dapat menugaskan user pada cabang di wilayah Anda.',
      );
    }
    if (
      actor.dataScope === DataScope.CABANG &&
      cabang.id !== actor.cabangId
    ) {
      throw new ForbiddenException(
        'Anda hanya dapat menugaskan user pada cabang Anda sendiri.',
      );
    }

    return {
      scopeId: scope.id,
      role: mappedRole,
      wilayahId: resolvedWilayahId,
      cabangId: cabang.id,
    };
  }

  async findAll(
    actor: AuthUser,
    query: ListUsersQueryDto,
  ): Promise<SafeUserResponse[]> {
    const where: Prisma.UserWhereInput = {};

    if (actor.dataScope === DataScope.WILAYAH) {
      if (!actor.wilayahId) {
        throw new ForbiddenException('Akun Anda belum memiliki wilayah.');
      }
      where.wilayahId = actor.wilayahId;
      where.scope = { dataScope: DataScope.CABANG };
    } else if (actor.dataScope === DataScope.CABANG) {
      if (!actor.cabangId) {
        throw new ForbiddenException('Akun Anda belum memiliki cabang.');
      }
      where.cabangId = actor.cabangId;
      where.scope = { dataScope: DataScope.CABANG };
    } else if (query.wilayahId) {
      where.wilayahId = query.wilayahId;
    }

    if (query.scopeId) {
      where.scopeId = query.scopeId;
    }

    if (query.role) {
      where.role = query.role;
    }

    if (query.cabangId) {
      where.cabangId = query.cabangId;
    }

    if (query.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { nama: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ];
    }

    return this.prisma.user.findMany({
      where,
      select: USER_SELECT,
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async create(
    actor: AuthUser,
    dto: CreateUserDto,
  ): Promise<SafeUserResponse> {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('Email sudah terdaftar.');
    }

    const { scopeId, role, wilayahId, cabangId } =
      await this.resolveScopeAndAssignment(
        actor,
        dto.scopeId,
        dto.role,
        dto.wilayahId,
        dto.cabangId,
      );

    const passwordHash = await bcrypt.hash(dto.password, 12);

    return this.prisma.user.create({
      data: {
        email,
        passwordHash,
        nama: dto.nama.trim(),
        role,
        scopeId,
        wilayahId,
        cabangId,
        isActive: dto.isActive ?? true,
      },
      select: USER_SELECT,
    });
  }

  async update(
    actor: AuthUser,
    id: string,
    dto: UpdateUserDto,
  ): Promise<SafeUserResponse> {
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        role: true,
        scopeId: true,
        wilayahId: true,
        cabangId: true,
        scope: { select: { dataScope: true } },
      },
    });

    if (!target) {
      throw new NotFoundException('User tidak ditemukan.');
    }

    if (actor.dataScope === DataScope.WILAYAH) {
      if (
        target.wilayahId !== actor.wilayahId ||
        target.scope?.dataScope !== DataScope.CABANG
      ) {
        throw new ForbiddenException(
          'Anda tidak memiliki akses untuk mengubah user ini.',
        );
      }
    } else if (actor.dataScope === DataScope.CABANG) {
      if (
        target.cabangId !== actor.cabangId ||
        target.scope?.dataScope !== DataScope.CABANG
      ) {
        throw new ForbiddenException(
          'Anda tidak memiliki akses untuk mengubah user ini.',
        );
      }
    }

    const nextScopeIdInput =
      dto.scopeId !== undefined ? dto.scopeId : target.scopeId;
    const nextRoleInput = dto.role ?? target.role;
    const nextWilayahInput =
      dto.wilayahId !== undefined ? dto.wilayahId : target.wilayahId;
    const nextCabangInput =
      dto.cabangId !== undefined ? dto.cabangId : target.cabangId;

    const { scopeId, role, wilayahId, cabangId } =
      await this.resolveScopeAndAssignment(
        actor,
        nextScopeIdInput,
        nextRoleInput,
        nextWilayahInput,
        nextCabangInput,
      );

    const updateData: Prisma.UserUpdateInput = {
      role,
      scope: { connect: { id: scopeId } },
      wilayah: wilayahId
        ? { connect: { id: wilayahId } }
        : { disconnect: true },
      cabang: cabangId ? { connect: { id: cabangId } } : { disconnect: true },
    };

    if (dto.nama !== undefined) {
      updateData.nama = dto.nama.trim();
    }

    if (dto.email !== undefined) {
      const normalizedEmail = dto.email.trim().toLowerCase();
      if (normalizedEmail !== target.email) {
        const dup = await this.prisma.user.findUnique({
          where: { email: normalizedEmail },
          select: { id: true },
        });
        if (dup) {
          throw new ConflictException('Email sudah digunakan user lain.');
        }
        updateData.email = normalizedEmail;
      }
    }

    if (dto.password) {
      updateData.passwordHash = await bcrypt.hash(dto.password, 12);
    }

    if (dto.isActive !== undefined) {
      if (id === actor.id && !dto.isActive) {
        throw new BadRequestException(
          'Anda tidak dapat menonaktifkan akun sendiri.',
        );
      }
      updateData.isActive = dto.isActive;
    }

    return this.prisma.user.update({
      where: { id },
      data: updateData,
      select: USER_SELECT,
    });
  }

  async remove(actor: AuthUser, id: string): Promise<{ message: string }> {
    if (actor.id === id) {
      throw new BadRequestException('Anda tidak dapat menghapus akun sendiri.');
    }

    const target = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        wilayahId: true,
        cabangId: true,
        scope: { select: { dataScope: true } },
      },
    });
    if (!target) {
      throw new NotFoundException('User tidak ditemukan.');
    }

    if (actor.dataScope === DataScope.WILAYAH) {
      if (
        target.wilayahId !== actor.wilayahId ||
        target.scope?.dataScope !== DataScope.CABANG
      ) {
        throw new ForbiddenException(
          'Anda tidak memiliki akses untuk menghapus user ini.',
        );
      }
    } else if (actor.dataScope === DataScope.CABANG) {
      if (
        target.cabangId !== actor.cabangId ||
        target.scope?.dataScope !== DataScope.CABANG
      ) {
        throw new ForbiddenException(
          'Anda tidak memiliki akses untuk menghapus user ini.',
        );
      }
    }

    await this.prisma.user.delete({ where: { id } });
    return { message: 'User berhasil dihapus.' };
  }
}

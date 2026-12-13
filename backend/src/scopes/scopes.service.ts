import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppModuleKey, DataScope, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../auth/auth.types';
import { SsoScopeResolver } from '../auth/sso-scope.resolver';
import {
  CreateScopeDto,
  ScopePermissionItemDto,
  UpdateScopeDto,
} from './scopes.dto';

const MODULE_ORDER: AppModuleKey[] = [
  AppModuleKey.DASHBOARD,
  AppModuleKey.WILAYAH_CABANG,
  AppModuleKey.ANGGOTA,
  AppModuleKey.KEGIATAN,
  AppModuleKey.ABSENSI,
  AppModuleKey.LAPORAN,
  AppModuleKey.USERS,
];

@Injectable()
export class ScopesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeResolver: SsoScopeResolver,
  ) {}

  private normalizePermissions(
    input?: ScopePermissionItemDto[],
  ): ScopePermissionItemDto[] {
    const byMod = new Map((input ?? []).map((p) => [p.module, p]));
    return MODULE_ORDER.map((mod) => {
      const found = byMod.get(mod);
      if (!found) {
        return {
          module: mod,
          canView: false,
          canCreate: false,
          canUpdate: false,
          canDelete: false,
        };
      }
      // Jika ada izin create/update/delete, otomatis canView = true agar konsisten
      const canView =
        found.canView || found.canCreate || found.canUpdate || found.canDelete;
      return {
        module: mod,
        canView,
        canCreate: found.canCreate,
        canUpdate: found.canUpdate,
        canDelete: found.canDelete,
      };
    });
  }

  private sortScopePermissions<
    T extends { permissions: Array<{ module: AppModuleKey }> },
  >(scope: T): T {
    const orderMap = new Map(MODULE_ORDER.map((m, idx) => [m, idx]));
    return {
      ...scope,
      permissions: [...scope.permissions].sort(
        (a, b) => (orderMap.get(a.module) ?? 99) - (orderMap.get(b.module) ?? 99),
      ),
    };
  }

  async findAll(actor: AuthUser) {
    const scopes = await this.prisma.accessScope.findMany({
      where:
        actor.dataScope === DataScope.ALL || actor.role === Role.SUPER_ADMIN
          ? undefined
          : { dataScope: DataScope.CABANG },
      include: {
        permissions: true,
        _count: { select: { users: true } },
      },
      orderBy: [{ isSystem: 'desc' }, { createdAt: 'asc' }],
    });

    return scopes.map((s) => this.sortScopePermissions(s));
  }

  async create(actor: AuthUser, dto: CreateScopeDto) {
    if (actor.dataScope !== DataScope.ALL && actor.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Hanya scope tingkat pusat (ALL) yang dapat membuat scope baru.',
      );
    }

    const kode = dto.kode.trim().toUpperCase();
    const existing = await this.prisma.accessScope.findUnique({
      where: { kode },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(`Kode scope "${kode}" sudah digunakan.`);
    }

    const normalized = this.normalizePermissions(dto.permissions);

    const created = await this.prisma.accessScope.create({
      data: {
        kode,
        nama: dto.nama.trim(),
        deskripsi: dto.deskripsi?.trim() || null,
        dataScope: dto.dataScope,
        isSystem: false,
        permissions: {
          create: normalized.map((p) => ({
            module: p.module,
            canView: p.canView,
            canCreate: p.canCreate,
            canUpdate: p.canUpdate,
            canDelete: p.canDelete,
          })),
        },
      },
      include: {
        permissions: true,
        _count: { select: { users: true } },
      },
    });

    this.scopeResolver.invalidate();
    return this.sortScopePermissions(created);
  }

  async update(actor: AuthUser, id: string, dto: UpdateScopeDto) {
    if (actor.dataScope !== DataScope.ALL && actor.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Hanya scope tingkat pusat (ALL) yang dapat mengubah scope.',
      );
    }

    const existing = await this.prisma.accessScope.findUnique({
      where: { id },
      include: { permissions: true },
    });
    if (!existing) {
      throw new NotFoundException('Scope tidak ditemukan.');
    }

    if (
      existing.isSystem &&
      dto.dataScope &&
      dto.dataScope !== existing.dataScope
    ) {
      throw new BadRequestException(
        'Tingkat cakupan data pada scope sistem bawaan tidak dapat diubah.',
      );
    }

    if (existing.kode === 'SUPER_ADMIN' && dto.permissions) {
      const usersPerm = dto.permissions.find(
        (p) => p.module === AppModuleKey.USERS,
      );
      if (
        usersPerm &&
        (!usersPerm.canView || !usersPerm.canUpdate || !usersPerm.canCreate)
      ) {
        throw new BadRequestException(
          'Izin manajemen user pada scope SUPER_ADMIN tidak boleh dinonaktifkan.',
        );
      }
    }

    const normalizedPermissions = dto.permissions
      ? this.normalizePermissions(dto.permissions)
      : null;

    await this.prisma.$transaction(async (tx) => {
      await tx.accessScope.update({
        where: { id },
        data: {
          ...(dto.nama !== undefined ? { nama: dto.nama.trim() } : {}),
          ...(dto.deskripsi !== undefined
            ? { deskripsi: dto.deskripsi?.trim() || null }
            : {}),
          ...(dto.dataScope !== undefined ? { dataScope: dto.dataScope } : {}),
        },
      });

      if (normalizedPermissions) {
        for (const perm of normalizedPermissions) {
          await tx.scopePermission.upsert({
            where: {
              scopeId_module: {
                scopeId: id,
                module: perm.module,
              },
            },
            create: {
              scopeId: id,
              module: perm.module,
              canView: perm.canView,
              canCreate: perm.canCreate,
              canUpdate: perm.canUpdate,
              canDelete: perm.canDelete,
            },
            update: {
              canView: perm.canView,
              canCreate: perm.canCreate,
              canUpdate: perm.canUpdate,
              canDelete: perm.canDelete,
            },
          });
        }
      }
    });

    this.scopeResolver.invalidate();

    const updated = await this.prisma.accessScope.findUniqueOrThrow({
      where: { id },
      include: {
        permissions: true,
        _count: { select: { users: true } },
      },
    });

    return this.sortScopePermissions(updated);
  }

  async remove(actor: AuthUser, id: string): Promise<{ message: string }> {
    if (actor.dataScope !== DataScope.ALL && actor.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Hanya scope tingkat pusat (ALL) yang dapat menghapus scope.',
      );
    }

    const existing = await this.prisma.accessScope.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });
    if (!existing) {
      throw new NotFoundException('Scope tidak ditemukan.');
    }
    if (existing.isSystem) {
      throw new BadRequestException(
        'Scope sistem bawaan tidak dapat dihapus.',
      );
    }
    if (existing._count.users > 0) {
      throw new BadRequestException(
        `Scope "${existing.nama}" masih digunakan oleh ${existing._count.users} user. Pindahkan user terlebih dahulu.`,
      );
    }

    await this.prisma.accessScope.delete({ where: { id } });
    this.scopeResolver.invalidate();
    return { message: 'Scope berhasil dihapus.' };
  }
}

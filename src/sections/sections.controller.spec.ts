import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SectionsController } from './sections.controller';
import { SectionsService } from './sections.service';

const id = '00000000-0000-4000-8000-000000000000';

describe('Sections access', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [SectionsController],
      providers: [
        {
          provide: SectionsService,
          useValue: new Proxy(
            {},
            {
              get: (_target, name) =>
                name === 'then' ? undefined : () => ({ ok: true }),
            },
          ),
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const req = context.switchToHttp().getRequest<{
            headers: Record<string, string | undefined>;
            user?: unknown;
          }>();
          const role = req.headers['x-test-role'];
          if (!role) throw new UnauthorizedException();
          req.user = { role: { name: role } };
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });
  afterAll(() => app.close());

  const send = (method: string, path: string, role?: string) => {
    const agent = request(app.getHttpServer());
    const call = agent[method as 'get'](`/sections${path}`);
    return role ? call.set('x-test-role', role) : call;
  };

  it.each([
    ['post', ''],
    ['put', `/${id}`],
    ['delete', `/${id}`],
    ['post', '/reorder'],
    ['post', `/${id}/items`],
    ['put', `/items/${id}`],
    ['delete', `/items/${id}`],
    ['post', '/items/reorder'],
  ])('only lets admins %s %s', async (method, path) => {
    expect((await send(method, path)).status).toBe(401);
    expect((await send(method, path, 'client')).status).toBe(403);
    expect((await send(method, path, 'admin')).status).toBeLessThan(300);
    expect((await send(method, path, 'superadmin')).status).toBeLessThan(300);
  });

  it.each(['', '/active', '/slug/inicio', `/${id}`, `/${id}/items`])(
    'keeps reading public: %s',
    async (path) => {
      expect((await send('get', path)).status).toBe(200);
    },
  );
});

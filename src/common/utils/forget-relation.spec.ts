import { CategoriesService } from '../../categories/categories.service';
import { ImagesService } from '../../images/images.service';
import { UsersService } from '../../users/users.service';
import { VariantsService } from '../../variants/variants.service';

// A loaded relation wins over its foreign key when TypeORM saves, so each
// service must drop it when the foreign key changes.
type Service = {
  update(id: string, dto: object): Promise<unknown>;
};

const cases = [
  {
    Service: CategoriesService,
    repo: 'categoriesRepository',
    key: 'parentId',
    relation: 'parent',
  },
  {
    Service: ImagesService,
    repo: 'imagesRepository',
    key: 'variantId',
    relation: 'variant',
  },
  {
    Service: VariantsService,
    repo: 'variantsRepository',
    key: 'colorId',
    relation: 'color',
  },
  {
    Service: UsersService,
    repo: 'usersRepository',
    key: 'roleId',
    relation: 'role',
  },
];

describe.each(cases)(
  '$Service.name.update',
  ({ Service, repo, key, relation }) => {
    const setup = () => {
      const entity: Record<string, unknown> = {
        id: 'id',
        [key]: 'old',
        [relation]: { id: 'old' },
      };
      const saved: Record<string, unknown>[] = [];
      const service = Object.assign(Object.create(Service.prototype), {
        [repo]: {
          findOne: () => Promise.resolve(entity),
          save: (value: Record<string, unknown>) => {
            saved.push({ ...value });
            // The refreshed entity comes back with its relation loaded.
            entity[relation] = { id: entity[key] };
            return Promise.resolve(value);
          },
        },
        colorsService: { findOne: () => Promise.resolve({}) },
      }) as Service;
      return { service, saved };
    };

    it('saves the new foreign key without the stale relation', async () => {
      const { service, saved } = setup();
      await service.update('id', { [key]: 'new' });
      expect(saved[0][key]).toBe('new');
      expect(saved[0][relation]).toBeUndefined();
    });

    it('keeps the relation when the foreign key is not sent', async () => {
      const { service, saved } = setup();
      await service.update('id', {});
      expect(saved[0][key]).toBe('old');
      expect(saved[0][relation]).toEqual({ id: 'old' });
    });
  },
);

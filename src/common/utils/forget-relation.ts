/**
 * TypeORM saves a loaded relation over its foreign key column: after changing
 * `parentId`, a previously loaded `parent` silently restores the old value.
 * Call this before saving an entity whose foreign key was just changed.
 */
export function forgetRelation<T extends object>(
  entity: T,
  relation: keyof T,
): void {
  (entity as Partial<T>)[relation] = undefined;
}

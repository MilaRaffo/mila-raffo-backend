import { Transform } from 'class-transformer';

/** Account emails are stored and looked up trimmed and in lowercase. */
export const NormalizeEmail = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );

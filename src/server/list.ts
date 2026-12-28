import "server-only";

/** Query values for list pages. Repeated parameters are ignored after the first. */
export type Search = Record<string, string | undefined>;

export const PAGE_SIZE = 25;

export function readPage(params: Search, total: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1));
  return { page, pages, skip: (page - 1) * size, take: size };
}

export const contains = (value: string) => ({ contains: value, mode: "insensitive" as const });

/** The value when it is one of the allowed keys, otherwise undefined. */
export function oneOf<T extends string>(value: string | undefined, labels: Record<T, unknown>): T | undefined {
  return value !== undefined && Object.hasOwn(labels, value) ? (value as T) : undefined;
}

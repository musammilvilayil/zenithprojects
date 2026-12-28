/** Stands in for Next's request: a cookie jar and headers the tests can set. */
export const jar = new Map<string, string>();
export const requestHeaders = new Map<string, string>();
/** Work handed to `after()`. Await `settle()` to run it. */
export const later: (() => unknown)[] = [];

export async function settle(): Promise<void> {
  while (later.length) await later.shift()!();
}

export function useSession(cookies: Map<string, string>): void {
  jar.clear();
  for (const [key, value] of cookies) jar.set(key, value);
}

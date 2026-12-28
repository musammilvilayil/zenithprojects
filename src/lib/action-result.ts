export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; error: string; fields?: Record<string, string> };

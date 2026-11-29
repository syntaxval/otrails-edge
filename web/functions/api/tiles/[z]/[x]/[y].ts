import { getAuthenticatedUser, type PagesContext } from "../../../../_lib/auth";

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) {
    return new Response("D1 database not configured", { status: 503 });
  }

  const user = await getAuthenticatedUser(db, context.request);
  if (!user) {
    return new Response("Unauthorized", {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const z = Number(context.params.z);
  const x = Number(context.params.x);
  const rawY = String(context.params.y ?? "").replace(/\.pbf$/i, "");
  const y = Number(rawY);

  if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y)) {
    return new Response("Invalid tile coordinates", { status: 400 });
  }

  const row = await db
    .prepare(
      "SELECT data FROM tiles WHERE user_id = ? AND z = ? AND x = ? AND y = ?"
    )
    .bind(user.id, z, x, y)
    .first<{ data: ArrayBuffer | number[] }>();

  if (!row?.data) {
    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "private, max-age=300" },
    });
  }

  const bytes =
    row.data instanceof ArrayBuffer
      ? new Uint8Array(row.data)
      : new Uint8Array(row.data);

  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": "application/x-protobuf",
      "Cache-Control": "private, max-age=3600",
    },
  });
}

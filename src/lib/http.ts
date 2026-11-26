export const privateHeaders = { "Cache-Control": "no-store" };

export function privateJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: privateHeaders });
}

export function sameOrigin(request: Request) {
  return request.headers.get("origin") === (process.env.APP_ORIGIN ?? "http://localhost:3000");
}

// Same-origin proxy for team logos so the share image canvas can draw them
// (the CFBD logo CDN doesn't send CORS headers).

const ALLOWED_HOSTS = new Set(["cdn.collegefootballdata.com", "a.espncdn.com"]);

export async function GET(request) {
  const { searchParams } = new URL(request.url);

  let target;
  try {
    target = new URL(searchParams.get("url"));
  } catch {
    return new Response("Invalid url", { status: 400 });
  }

  if (target.protocol !== "https:" || !ALLOWED_HOSTS.has(target.hostname)) {
    return new Response("Host not allowed", { status: 400 });
  }

  const upstream = await fetch(target, { next: { revalidate: 86400 } });
  const contentType = upstream.headers.get("content-type") || "";
  if (!upstream.ok || !contentType.startsWith("image/")) {
    return new Response("Logo not found", { status: 404 });
  }

  return new Response(upstream.body, {
    headers: {
      "content-type": contentType,
      "cache-control": "public, max-age=86400, s-maxage=604800",
    },
  });
}

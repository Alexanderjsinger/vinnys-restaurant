import { DEMO_STAGING_HOST } from "./demo-events";
import { applySecurityHeaders } from "./security-headers";

const pages = new Map([
  ["/", "home"],
  ["/menu", "menu"],
  ["/about", "about"],
  ["/gallery", "gallery"],
  ["/contact", "contact"],
]);

type Assets = { fetch(request: Request): Promise<Response> };

export async function serveStagingDesign(
  request: Request,
  getAssets: () => Promise<Assets | undefined>,
  render: Record<"menu" | "home", () => Promise<string | undefined>>,
): Promise<Response | undefined> {
  const url = new URL(request.url);
  const staging = url.hostname === DEMO_STAGING_HOST;
  const page = pages.get(url.pathname.replace(/\/$/, "") || "/");
  const assetPath = url.pathname.startsWith("/staging-design/");

  if (assetPath && (!staging || url.pathname.endsWith(".html"))) {
    return new Response("Not found", { status: 404 });
  }
  if (!staging || (!assetPath && !page) || !["GET", "HEAD"].includes(request.method)) return;
  const assets = await getAssets();
  if (!assets) return;

  if (!assetPath) url.pathname = `/staging-design/${page}.html`;
  const dynamic = page === "menu" || page === "home";
  const assetRequest = new Request(url, request);
  if (dynamic) {
    assetRequest.headers.delete("If-None-Match");
    assetRequest.headers.delete("If-Modified-Since");
    assetRequest.headers.delete("Range");
  }
  const response = await assets.fetch(assetRequest);
  const headers = new Headers(response.headers);
  applySecurityHeaders(headers);
  headers.set("X-Robots-Tag", "noindex, nofollow");
  if (!assetPath) headers.set("Cache-Control", "no-store");
  if (dynamic && response.ok) {
    for (const name of ["Content-Length", "Content-Encoding", "ETag", "Last-Modified", "Accept-Ranges"]) {
      headers.delete(name);
    }
    if (request.method === "HEAD") return new Response(null, { status: response.status, headers });
    const content = await render[page]();
    const html = await response.text();
    const body = page === "home"
      ? html.replaceAll("<!-- cms-events -->", () => content ?? "")
      : html.replace(/<!-- cms-menu -->[\s\S]*?<!-- \/cms-menu -->/g, (fallback) => content ?? fallback);
    return new Response(body, { status: response.status, headers });
  }
  return new Response(response.body, { status: response.status, headers });
}

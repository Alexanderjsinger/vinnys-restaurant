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
  renderMenu?: () => Promise<string | undefined>,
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
  const publishedMenu = page === "menu" && request.method === "GET" ? await renderMenu?.() : undefined;
  const assetRequest = new Request(url, request);
  if (publishedMenu) {
    assetRequest.headers.delete("If-None-Match");
    assetRequest.headers.delete("If-Modified-Since");
  }
  const response = await assets.fetch(assetRequest);
  const headers = new Headers(response.headers);
  applySecurityHeaders(headers);
  headers.set("X-Robots-Tag", "noindex, nofollow");
  if (!assetPath) headers.set("Cache-Control", "no-store");
  if (publishedMenu && response.ok) {
    const html = await response.text();
    const body = html.replace(/<!-- cms-menu -->[\s\S]*?<!-- \/cms-menu -->/g, () => publishedMenu);
    for (const name of ["Content-Length", "Content-Encoding", "ETag", "Last-Modified"]) headers.delete(name);
    return new Response(body, { status: response.status, headers });
  }
  return new Response(response.body, { status: response.status, headers });
}

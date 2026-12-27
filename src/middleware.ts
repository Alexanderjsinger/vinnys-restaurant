import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { serveStagingDesign } from "@/lib/staging-design";
import { applySecurityHeaders } from "@/lib/security-headers";

export async function middleware(request: NextRequest) {
  const design = await serveStagingDesign(request, async () => {
    const { env } = await import("cloudflare:workers");
    return (env as { ASSETS?: { fetch(request: Request): Promise<Response> } }).ASSETS;
  }, {
    async menu() {
      const { renderPublishedStagingMenu } = await import("@/lib/staging-menu");
      return renderPublishedStagingMenu();
    },
    async home() {
      const { renderPublishedStagingEvents } = await import("@/lib/staging-events");
      return renderPublishedStagingEvents();
    },
  });
  if (design) return design;

  const response = NextResponse.next();
  applySecurityHeaders(response.headers);
  // Avoid caching authenticated admin HTML at shared caches.
  if (request.nextUrl.pathname.startsWith("/admin")) {
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.svg|photos/|hero/|events/).*)"],
};

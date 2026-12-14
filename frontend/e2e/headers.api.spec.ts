import { expect, test } from "@playwright/test";

test("pages and the API answer with security headers and a strict content security policy", async ({ request }) => {
  for (const path of ["/", "/api/v1/health"]) {
    const response = await request.get(path);
    const headers = response.headers();
    expect(headers["content-security-policy"], path).toContain("default-src 'self'");
    expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy"], path).not.toContain("unsafe-inline");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe("no-referrer");
    expect(headers["x-frame-options"], path).toBe("DENY");
    expect(headers.server, path).toBeUndefined();
    expect(headers["x-powered-by"], path).toBeUndefined();
  }
});

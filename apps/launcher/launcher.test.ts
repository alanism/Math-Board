import { assert, assertEquals, assertMatch, assertStringIncludes } from "@std/assert";
import { join } from "@std/path";
import * as x509 from "@peculiar/x509";
import { createAuthority, createServerCert, isPrivateV4, nameConstraintsDer, PRIVATE_V4 } from "./certs.ts";
import { appFile, handler, type Launch } from "./main.ts";
import { profile, qrSvg, setupPage } from "./setup.ts";

const ca = await createAuthority("test-mac");

Deno.test("the authority is a name-constrained CA that signs server certificates only", () => {
  const c = new x509.X509Certificate(ca.cert);
  const bc = c.getExtension(x509.BasicConstraintsExtension)!;
  assert(bc.ca && bc.pathLength === 0 && bc.critical);
  const nc = c.extensions.find((e) => e.type === "2.5.29.30")!;
  assert(nc.critical, "name constraints are critical");
  assertEquals(new Uint8Array(nc.value), nameConstraintsDer(["local", "localhost"], PRIVATE_V4));
  assertMatch(c.subject, /Math Board on test-mac/);
});

Deno.test("the server certificate names only what the authority may vouch for", async () => {
  const s = await createServerCert(ca, ["localhost", "test-mac.local", "test-mac", "example.com"], ["127.0.0.1", "192.168.1.78", "8.8.8.8", "100.64.1.2"]);
  assertEquals(s.names, ["localhost", "test-mac.local", "127.0.0.1", "192.168.1.78"]);
  const leaf = new x509.X509Certificate(s.cert.split("\n\n")[0]);
  const days = (leaf.notAfter.getTime() - leaf.notBefore.getTime()) / 86_400_000;
  assert(days <= 398, `Apple accepts at most 398 days, got ${days}`);
  assert(leaf.getExtension(x509.ExtendedKeyUsageExtension)!.usages.includes(x509.ExtendedKeyUsage.serverAuth));
  assert(await leaf.verify({ publicKey: new x509.X509Certificate(ca.cert).publicKey, signatureOnly: true }));
});

Deno.test("private home-network addresses", () => {
  for (const ip of ["192.168.1.78", "10.0.0.5", "172.20.3.4", "127.0.0.1"]) assert(isPrivateV4(ip), ip);
  for (const ip of ["8.8.8.8", "172.32.0.1", "100.64.1.2", "192.169.0.1", "300.1.1.1", "1.2.3"]) assert(!isPrivateV4(ip), ip);
});

Deno.test("the iPad profile is one root certificate, removable, with a stable id", async () => {
  const a = await profile(ca.cert, "test-mac"), b = await profile(ca.cert, "test-mac");
  assertEquals(a, b);
  assertStringIncludes(a, "<string>com.apple.security.root</string>");
  assertStringIncludes(a, "<key>PayloadRemovalDisallowed</key>\n  <false/>");
  assertStringIncludes(a, "Math Board on test-mac");
});

Deno.test("the setup page escapes names and links the profile and the app", () => {
  const html = setupPage({ computer: "a<b>", appUrl: "https://a.local:4748/", profileUrl: "/profile.mobileconfig" });
  assertStringIncludes(html, "a&lt;b&gt;");
  assert(!html.includes("<b>"));
  assertStringIncludes(html, 'href="/profile.mobileconfig"');
  assertStringIncludes(html, 'href="https://a.local:4748/"');
  assert(!/<script/i.test(html), "no script on the setup page");
});

Deno.test("QR codes render", () => {
  assertMatch(qrSvg("http://test-mac.local:4747/"), /^<svg [^>]*viewBox="0 0 \d+ \d+"/);
});

// ---- serving ----------------------------------------------------------------------
const root = await Deno.makeTempDir();
await Deno.writeTextFile(join(root, "index.html"), "<!doctype html><title>app</title>");
await Deno.mkdir(join(root, "assets"));
await Deno.writeTextFile(join(root, "assets", "main-AbCdEf12.js"), "export {}");
await Deno.writeTextFile(join(root, "sw.js"), "self");
const outside = join(root, "..", "secret.txt");
await Deno.writeTextFile(outside, "secret");

Deno.test("only files inside the app folder are served", async () => {
  assertEquals((await appFile("/", root))!.status, 200);
  assertEquals((await appFile("/../secret.txt", root)), null);
  assertEquals((await appFile("/%2e%2e/secret.txt", root)), null);
  assertEquals((await appFile("/assets/%00", root)), null);
  assertEquals((await appFile("/missing.js", root)), null);
});

Deno.test("caching: hashed assets forever, the page and the service worker always fresh", async () => {
  assertEquals((await appFile("/assets/main-AbCdEf12.js", root))!.headers.get("Cache-Control"), "public, max-age=31536000, immutable");
  assertEquals((await appFile("/sw.js", root))!.headers.get("Cache-Control"), "no-cache");
  assertEquals((await appFile("/", root))!.headers.get("Cache-Control"), "no-cache");
  assertEquals((await appFile("/", root))!.headers.get("X-Frame-Options"), "DENY");
});

const launch: Launch = { computer: "test-mac", appUrl: "https://test-mac.local:4748/", setupUrl: "http://test-mac.local:4747/", localUrl: "http://localhost:4747/", profileName: "Math Board on test-mac", ca };
const from = (hostname: string) => ({ remoteAddr: { transport: "tcp", hostname, port: 50000 } }) as unknown as Deno.ServeHandlerInfo;
const get = (h: ReturnType<typeof handler>, path: string, who: string) => h(new Request(`http://x${path}`), from(who));

Deno.test("this computer gets launcher.json and the QR; the Wi-Fi does not", async () => {
  const http = handler(launch, false), https = handler(launch, true);
  const j = await (await get(http, "/launcher.json", "127.0.0.1")).json();
  assertEquals(j.setupUrl, "http://test-mac.local:4747/");
  assertEquals((await get(http, "/ipad-qr.svg", "::1")).headers.get("Content-Type"), "image/svg+xml");
  assertEquals((await get(http, "/launcher.json", "192.168.1.20")).status, 302);
  assertEquals((await get(https, "/launcher.json", "192.168.1.20")).status, 404);
});

Deno.test("plain Wi-Fi gets only the setup page and the profile, never the app", async () => {
  const http = handler(launch, false);
  const page = await get(http, "/", "192.168.1.20");
  assertStringIncludes(await page.text(), "Math Board on this iPad");
  assertEquals((await get(http, "/profile.mobileconfig", "192.168.1.20")).headers.get("Content-Type"), "application/x-apple-aspen-config");
  assertEquals((await get(http, "/sw.js", "192.168.1.20")).status, 302);
  assertEquals((await get(http, "/assets/main.js", "::ffff:192.168.1.20")).status, 302);
});

Deno.test("only GET and HEAD", async () => {
  const r = await handler(launch, true)(new Request("http://x/", { method: "POST" }), from("127.0.0.1"));
  assertEquals(r.status, 405);
});

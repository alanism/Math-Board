// A certificate authority that lives on this computer, so an iPad on the same Wi-Fi can open
// Math Board over https. Safari only allows offline install and the microphone on a secure
// address, and an iPad can't run the app's server itself.
//
// The authority is NAME-CONSTRAINED: it can only vouch for ".local" names, "localhost" and
// private home-network addresses. Even if its key leaked, it could not be used to pretend to be
// a real website to the iPad that trusts it. The key never leaves this computer.

import * as x509 from "@peculiar/x509";

x509.cryptoProvider.set(crypto);

const ALG = { name: "ECDSA", namedCurve: "P-256", hash: "SHA-256" } as const;
const DAY = 86_400_000;

export interface Pem {
  cert: string;
  key: string;
}

/** Private IPv4 ranges the authority may vouch for: home networks and loopback. */
export const PRIVATE_V4: [string, string][] = [
  ["10.0.0.0", "255.0.0.0"],
  ["172.16.0.0", "255.240.0.0"],
  ["192.168.0.0", "255.255.0.0"],
  ["127.0.0.0", "255.0.0.0"],
];

const v4 = (ip: string) => ip.split(".").map(Number);
export function isPrivateV4(ip: string): boolean {
  const a = v4(ip);
  if (a.length !== 4 || a.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return PRIVATE_V4.some(([net, mask]) => {
    const n = v4(net), m = v4(mask);
    return a.every((b, i) => (b & m[i]) === n[i]);
  });
}

// ---- tiny DER writer for the Name Constraints extension -----------------------------
function tlv(tag: number, body: Uint8Array): Uint8Array<ArrayBuffer> {
  const n = body.length;
  const len = n < 0x80 ? [n] : n < 0x100 ? [0x81, n] : [0x82, n >> 8, n & 0xff];
  return new Uint8Array([tag, ...len, ...body]);
}
const cat = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) (out.set(p, o), (o += p.length));
  return out;
};

/** NameConstraints ::= SEQUENCE { permittedSubtrees [0] GeneralSubtrees } (RFC 5280 4.2.1.10) */
export function nameConstraintsDer(dnsNames: string[], v4Nets: [string, string][]): Uint8Array<ArrayBuffer> {
  const subtree = (generalName: Uint8Array) => tlv(0x30, generalName);
  const dns = dnsNames.map((d) => subtree(tlv(0x82, new TextEncoder().encode(d)))); // [2] dNSName
  const ips = v4Nets.map(([net, mask]) => subtree(tlv(0x87, new Uint8Array([...v4(net), ...v4(mask)])))); // [7] iPAddress
  return tlv(0x30, tlv(0xa0, cat(...dns, ...ips)));
}

async function keyPem(key: CryptoKey): Promise<string> {
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", key));
  const b64 = btoa(String.fromCharCode(...der)).replace(/(.{64})/g, "$1\n");
  return `-----BEGIN PRIVATE KEY-----\n${b64}\n-----END PRIVATE KEY-----\n`;
}

async function importKeyPem(pem: string): Promise<CryptoKey> {
  const b64 = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return await crypto.subtle.importKey("pkcs8", der, ALG, true, ["sign"]);
}

const serial = () => {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[0] &= 0x7f; // positive
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
};

/** A new authority for this computer: ten years, name-constrained, signs server certs only. */
export async function createAuthority(computer: string, now = new Date()): Promise<Pem> {
  const keys = (await crypto.subtle.generateKey(ALG, true, ["sign", "verify"])) as CryptoKeyPair;
  const cert = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: serial(),
    name: `CN=Math Board on ${computer.replace(/[,=+<>#;"\\]/g, " ")}, O=Math Board (local)`,
    notBefore: new Date(now.getTime() - DAY),
    notAfter: new Date(now.getTime() + 3650 * DAY),
    signingAlgorithm: ALG,
    keys,
    extensions: [
      new x509.BasicConstraintsExtension(true, 0, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.keyCertSign | x509.KeyUsageFlags.cRLSign, true),
      await x509.SubjectKeyIdentifierExtension.create(keys.publicKey),
      new x509.Extension("2.5.29.30", true, nameConstraintsDer(["local", "localhost"], PRIVATE_V4)),
    ],
  });
  return { cert: cert.toString("pem"), key: await keyPem(keys.privateKey) };
}

/** A server certificate for this computer's names, signed by the authority. Remade at every
 *  start, so a new Wi-Fi address is always covered. Only names the authority may vouch for are
 *  included; anything else would make Apple's check reject the whole certificate. */
export async function createServerCert(ca: Pem, dnsNames: string[], ips: string[], now = new Date()): Promise<Pem & { names: string[] }> {
  const caCert = new x509.X509Certificate(ca.cert);
  const caKey = await importKeyPem(ca.key);
  const dns = [...new Set(dnsNames.map((d) => d.toLowerCase()))].filter((d) => d === "localhost" || d.endsWith(".local"));
  const ip = [...new Set(ips)].filter(isPrivateV4);
  const keys = (await crypto.subtle.generateKey(ALG, true, ["sign", "verify"])) as CryptoKeyPair;
  const cert = await x509.X509CertificateGenerator.create({
    serialNumber: serial(),
    subject: `CN=${dns.find((d) => d !== "localhost") ?? "localhost"}`,
    issuer: caCert.subject,
    notBefore: new Date(now.getTime() - DAY),
    notAfter: new Date(now.getTime() + 397 * DAY), // Apple accepts at most 398 days
    signingAlgorithm: ALG,
    publicKey: keys.publicKey,
    signingKey: caKey,
    extensions: [
      new x509.BasicConstraintsExtension(false, undefined, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
      new x509.ExtendedKeyUsageExtension([x509.ExtendedKeyUsage.serverAuth]),
      new x509.SubjectAlternativeNameExtension([...dns.map((value) => ({ type: "dns" as const, value })), ...ip.map((value) => ({ type: "ip" as const, value }))]),
      await x509.SubjectKeyIdentifierExtension.create(keys.publicKey),
      await x509.AuthorityKeyIdentifierExtension.create(caCert),
    ],
  });
  return { cert: cert.toString("pem") + "\n" + ca.cert, key: await keyPem(keys.privateKey), names: [...dns, ...ip] };
}

/** The authority's certificate as DER, for the iPad profile. */
export function certDer(pem: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new x509.X509Certificate(pem).rawData);
}

export async function fingerprint(pem: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", certDer(pem)));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}

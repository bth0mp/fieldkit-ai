/**
 * SSRF guard for read_url: decides whether a URL may be fetched from the phone. It parses the address by
 * hand because React Native's built-in URL class has no working hostname, and a regex that stops at the
 * first colon or slash is easy to get around (IPv6 brackets, user@host, decimal and hex IPv4).
 *
 * ponytail: this only judges the address as written. A public name that resolves to a private IP (DNS
 * rebinding, or a name an attacker points at 192.168.x.x) cannot be caught without a native DNS lookup,
 * which the app does not have.
 */

const BLOCKED_NAME_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain', '.lan', '.home.arpa'];

/** The host part of an http(s) URL, lowercased and without brackets, port, userinfo or a trailing dot. Null if it is not one. */
function hostOfUrl(url: string): string | null {
  const m = /^https?:\/\/([^/?#\\]*)/i.exec(url);
  if (!m) return null;
  let authority = m[1];
  const at = authority.lastIndexOf('@');
  if (at >= 0) authority = authority.slice(at + 1);
  let host: string;
  if (authority.startsWith('[')) {
    const close = authority.indexOf(']');
    if (close < 0) return null;
    const rest = authority.slice(close + 1);
    if (rest !== '' && !/^:\d*$/.test(rest)) return null;
    host = authority.slice(1, close);
    if (!host.includes(':')) return null;
  } else {
    host = authority.replace(/:\d*$/, '');
  }
  try { host = decodeURIComponent(host); } catch { return null; }
  host = host.toLowerCase();
  while (host.endsWith('.')) host = host.slice(0, -1);
  return host === '' ? null : host;
}

function parseV4Parts(parts: string[]): number[] | null {
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const p of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(p)) return null;
    const n = Number(p);
    if (n > 255) return null;
    nums.push(n);
  }
  return nums;
}

function isPrivateV4([a, b, c]: number[]): boolean {
  return a === 0 || a === 10 || a === 127
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 0 && c === 0)
    || (a === 192 && b === 168)
    || (a === 198 && (b === 18 || b === 19))
    || a >= 224;
}

/** Eight 16-bit groups of an IPv6 address, or null when it is malformed. */
function parseV6(text: string): number[] | null {
  let s = text;
  const dot = s.lastIndexOf('.');
  if (dot >= 0) {
    const colon = s.lastIndexOf(':');
    const v4 = parseV4Parts(s.slice(colon + 1).split('.'));
    if (!v4) return null;
    s = `${s.slice(0, colon + 1)}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const toGroups = (part: string): number[] | null => {
    if (part === '') return [];
    const out: number[] = [];
    for (const g of part.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
      out.push(Number.parseInt(g, 16));
    }
    return out;
  };
  const head = toGroups(halves[0]);
  const tail = halves.length === 2 ? toGroups(halves[1]) : [];
  if (!head || !tail) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const fill = 8 - head.length - tail.length;
  if (fill < 1) return null;
  return [...head, ...new Array<number>(fill).fill(0), ...tail];
}

function v4FromGroups(hi: number, lo: number): number[] {
  return [hi >> 8, hi & 255, lo >> 8, lo & 255];
}

function isPrivateV6(g: number[]): boolean {
  if (g.slice(0, 7).every(x => x === 0) && g[7] <= 1) return true; // :: and ::1
  if (g.slice(0, 5).every(x => x === 0) && (g[5] === 0xffff || g[5] === 0)) return isPrivateV4(v4FromGroups(g[6], g[7])); // mapped, compatible
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every(x => x === 0)) return isPrivateV4(v4FromGroups(g[6], g[7])); // NAT64
  if (g[0] === 0x2002) return isPrivateV4(v4FromGroups(g[1], g[2])); // 6to4
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
  return (g[0] & 0xff00) === 0xff00; // multicast
}

/** True when the URL points at this phone, a private network, or anything that is not a plain public address. */
export function isPrivateUrl(url: string): boolean {
  const host = hostOfUrl(url);
  if (host === null) return true;
  if (/[^a-z0-9.:_-]/.test(host)) return true;
  if (host.includes(':')) {
    const groups = parseV6(host);
    return groups === null || isPrivateV6(groups);
  }
  if (host === 'localhost' || host === 'metadata.google.internal') return true;
  if (BLOCKED_NAME_SUFFIXES.some(suffix => host.endsWith(suffix))) return true;
  const labels = host.split('.');
  // A last label that is a number (decimal, 0x hex) makes browsers read the host as an IPv4 address in forms
  // such as 2130706433, 0x7f.1 or 017700000001. Only a canonical dotted quad is judged; the rest is refused.
  if (/^(\d+|0x[0-9a-f]*)$/.test(labels[labels.length - 1])) {
    const quad = parseV4Parts(labels);
    return quad === null || isPrivateV4(quad);
  }
  return false;
}

/** Where a redirect response points, resolved against the URL it came from. Null when it has no usable Location. */
export function redirectTarget(from: string, location: string | null | undefined): string | null {
  if (!location) return null;
  const loc = location.trim();
  if (/^https?:\/\//i.test(loc)) return loc;
  if (/^[a-z][a-z0-9+.-]*:/i.test(loc)) return loc; // another scheme: the guard refuses it
  const origin = /^https?:\/\/[^/?#\\]*/i.exec(from)?.[0];
  if (!origin) return null;
  if (loc.startsWith('//')) return `${/^https?:/i.exec(from)?.[0]}${loc}`;
  if (loc.startsWith('/')) return origin + loc;
  const base = from.split(/[?#]/)[0];
  const dir = base.slice(0, base.lastIndexOf('/') + 1);
  return (dir.length > origin.length ? dir : `${origin}/`) + loc;
}

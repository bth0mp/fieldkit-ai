import { isPrivateUrl, redirectTarget } from '../../../../src/services/tools/urlGuard';

describe('isPrivateUrl', () => {
  it.each([
    'http://localhost/', 'http://LOCALHOST:8080/x', 'http://foo.localhost/', 'http://printer.local/',
    'http://db.internal/', 'http://metadata.google.internal/computeMetadata/v1/',
    'http://127.0.0.1/', 'http://127.1.2.3:80/', 'http://10.0.0.5/', 'http://192.168.1.1/', 'http://172.16.0.1/',
    'http://172.31.255.255/', 'http://169.254.169.254/latest/meta-data', 'http://100.64.0.1/', 'http://100.127.255.255/',
    'http://0.0.0.0/', 'http://0.1.2.3/', 'http://224.0.0.1/', 'http://255.255.255.255/',
    'http://[::1]/', 'http://[::1]:8080/', 'http://[::]/', 'http://[fc00::1]/', 'http://[fd12:3456::1]/',
    'http://[fe80::1]/', 'http://[febf::1]/', 'http://[ff02::1]/', 'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:7f00:1]/', 'http://[::ffff:192.168.0.1]/', 'http://[64:ff9b::7f00:1]/', 'http://[2002:7f00:1::]/',
    'http://user@127.0.0.1/', 'http://user:pw@localhost:80/', 'http://evil.com@127.0.0.1/', 'http://public.com:80@10.0.0.1/',
    'http://2130706433/', 'http://0x7f000001/', 'http://0x7f.1/', 'http://017700000001/', 'http://0177.0.0.1/',
    'http://127.1/', 'http://127.0.1/', 'http://localhost./', 'http://127.0.0.1./', 'http://%31%32%37.0.0.1/',
    'http://[::1', 'http://[zz]/', 'ftp://example.com/', 'http:///path',
  ])('blocks %s', (url) => {
    expect(isPrivateUrl(url)).toBe(true);
  });

  it.each([
    'https://example.com/', 'http://example.com:8080/a?b=c', 'https://en.wikipedia.org/wiki/Cat',
    'http://8.8.8.8/', 'https://1.1.1.1/dns', 'http://172.32.0.1/', 'http://100.63.0.1/', 'http://100.128.0.1/',
    'http://[2606:4700:4700::1111]/', 'http://[2001:4860:4860::8888]/', 'https://user@example.com/',
    'https://my-site.example.co.uk/path', 'http://local.example.com/',
  ])('allows %s', (url) => {
    expect(isPrivateUrl(url)).toBe(false);
  });
});

describe('redirectTarget', () => {
  it('resolves absolute, protocol-relative, root-relative and relative locations', () => {
    expect(redirectTarget('https://a.com/x/y?q=1', 'http://192.168.1.1/')).toBe('http://192.168.1.1/');
    expect(redirectTarget('https://a.com/x/y', '//b.com/z')).toBe('https://b.com/z');
    expect(redirectTarget('https://a.com/x/y', '/z')).toBe('https://a.com/z');
    expect(redirectTarget('https://a.com/x/y', 'z')).toBe('https://a.com/x/z');
    expect(redirectTarget('https://a.com', 'z')).toBe('https://a.com/z');
    expect(redirectTarget('https://a.com/', null)).toBeNull();
  });
});

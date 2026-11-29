import { parseEylanStyleSubUrl, parseEylanSubpageData, parseShareLinkFeed } from './native-sub-configs.util';

describe('native-sub-configs.util', () => {
  it('recognises the Eylan /sub/{token}/{user} link', () => {
    expect(parseEylanStyleSubUrl('http://h.test:8050/sub/68af52/u1')).toEqual({
      origin: 'http://h.test:8050',
      token: '68af52',
      user: 'u1',
    });
    expect(parseEylanStyleSubUrl('https://p.test/sub/abcdef')).toBeNull();
  });

  it('parses Eylan sub-page data: WireGuard, OpenVPN endpoints, sing-box, logins', () => {
    const c = parseEylanSubpageData(
      {
        token: 'tok',
        username: 'u1',
        wireguard: { enabled: true, display_name: 'Armenia', servers: [{ name: 'A', download_url: '/download_wg1/tok/u1/main_tunnel/1' }] },
        wg_instances: [{ display_name: 'Turkey', servers: [{ name: 'T', download_url: '/download_wg_instance/wg2/tok/u1/main_tunnel/1' }] }],
        openvpn: {
          enabled: true,
          import_url: 'https://h.test:8050/sub/tok/u1/ovpn',
          auth: { enabled: true, username: 'u1', password: 'pw' },
          groups: [{ name: 'DE', ports: [{ port: 1194, protocol: 'UDP' }], endpoints: [{ type: 'multi_server', name: 'Multi' }, { type: 'main_tunnel', id: 7, name: 'DE-1' }] }],
        },
        singbox: [{ display_name: 'VLESS', servers: [{ name: 'S1', share_link: 'vless://x@h:443#S1' }] }],
        l2tp: { enabled: true, password: 'p', psk: 'k', servers: [{ address: 'h' }] },
        cisco: { enabled: false, servers: [] },
      },
      'http://h.test:8050',
      'u1',
    );
    expect(c.files.map((f) => [f.kind, f.group, f.downloadUrl])).toEqual([
      ['openvpn', 'DE', 'http://h.test:8050/download_multi_ovpn/tok/u1'],
      ['openvpn', 'DE', 'http://h.test:8050/download_specific_ovpn/tok/u1/main_tunnel/7/1194/udp'],
      ['wireguard', 'Armenia', 'http://h.test:8050/download_wg1/tok/u1/main_tunnel/1'],
      ['wireguard', 'Turkey', 'http://h.test:8050/download_wg_instance/wg2/tok/u1/main_tunnel/1'],
    ]);
    expect(c.files.filter((f) => f.kind === 'openvpn').map((f) => f.importUrl)).toEqual([
      'openvpn://import-profile/https://h.test:8050/sub/tok/u1/ovpn',
      'openvpn://import-profile/https://h.test:8050/sub/tok/u1/ovpn/main_tunnel/7/1194/udp',
    ]);
    expect(c.shareLinks).toEqual([{ name: 'S1', link: 'vless://x@h:443#S1' }]);
    expect(c.credentials.map((x) => x.kind)).toEqual(['openvpn', 'l2tp']);
  });

  it('decodes a base64 Pasarguard feed into share links', () => {
    const body = Buffer.from('vless://a@h:443?x=1#DE%201\ntrojan://b@h:443#NL\n').toString('base64');
    expect(parseShareLinkFeed(body)).toEqual([
      { name: 'DE 1', link: 'vless://a@h:443?x=1#DE%201' },
      { name: 'NL', link: 'trojan://b@h:443#NL' },
    ]);
    expect(parseShareLinkFeed('<!doctype html><html></html>')).toEqual([]);
  });
});

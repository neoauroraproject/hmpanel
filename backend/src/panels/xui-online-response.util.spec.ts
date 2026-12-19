import {
  extractOnlineEmails,
  extractOnlineIpCounts,
  extractOnlineIpDetails,
  extractHwidDevices,
  extractHwidRegistrations,
} from './xui-online-response.util';

describe('extractOnlineEmails', () => {
  it('reads a flat email array', () => {
    expect(extractOnlineEmails(['A@x.com', 'b@x.com', 'a@x.com'])).toEqual([
      'a@x.com',
      'b@x.com',
    ]);
  });

  it('unwraps { obj: [...] } envelopes', () => {
    expect(extractOnlineEmails({ success: true, obj: ['user@x.com'] })).toEqual([
      'user@x.com',
    ]);
  });
});

describe('extractOnlineIpCounts', () => {
  it('counts IP arrays keyed by email', () => {
    expect(
      extractOnlineIpCounts({
        'a@x.com': ['1.1.1.1', '2.2.2.2'],
        'b@x.com': ['3.3.3.3'],
      }),
    ).toEqual({ 'a@x.com': 2, 'b@x.com': 1 });
  });

  it('splits comma-separated IP strings', () => {
    expect(extractOnlineIpCounts({ 'a@x.com': '1.1.1.1, 8.8.8.8' })).toEqual({
      'a@x.com': 2,
    });
  });
});

describe('extractOnlineIpDetails', () => {
  it('returns IP sessions keyed by email', () => {
    expect(
      extractOnlineIpDetails({
        'a@x.com': ['1.1.1.1', '2.2.2.2'],
        'b@x.com': '3.3.3.3, 4.4.4.4',
      }),
    ).toEqual({
      'a@x.com': [
        { ip: '1.1.1.1', device: null, hwid: null },
        { ip: '2.2.2.2', device: null, hwid: null },
      ],
      'b@x.com': [
        { ip: '3.3.3.3', device: null, hwid: null },
        { ip: '4.4.4.4', device: null, hwid: null },
      ],
    });
  });

  it('reads device fields from object rows', () => {
    expect(
      extractOnlineIpDetails([
        {
          email: 'u@x.com',
          ips: [{ ip: '9.9.9.9', device: 'iPhone', hwid: 'abc' }],
        },
      ]),
    ).toEqual({
      'u@x.com': [{ ip: '9.9.9.9', device: 'iPhone', hwid: 'abc' }],
    });
  });
});

describe('extractHwidDevices', () => {
  it('parses hwid device rows', () => {
    expect(
      extractHwidDevices([
        { hwid: 'h1', device: 'Android', ip: '1.2.3.4' },
        'plain-hwid',
      ]),
    ).toEqual([
      { hwid: 'h1', device: 'Android', ip: '1.2.3.4' },
      { hwid: 'plain-hwid', device: null, ip: null },
    ]);
  });
});

describe('extractHwidRegistrations', () => {
  it('reads the 3x-ui hwids response', () => {
    expect(
      extractHwidRegistrations({
        success: true,
        obj: [
          {
            id: 1,
            firstSeen: 1735000000000,
            lastSeen: 1735100000000,
            userAgent: 'Happ/1.0',
            deviceOs: 'android',
            osVersion: '15',
            deviceModel: 'Pixel 9',
            fingerprint: '6ad17c93e821',
          },
        ],
      }),
    ).toEqual([
      {
        id: '1',
        fingerprint: '6ad17c93e821',
        model: 'Pixel 9',
        os: 'android 15',
        userAgent: 'Happ/1.0',
        firstSeen: 1735000000000,
        lastSeen: 1735100000000,
      },
    ]);
  });

  it('accepts seconds timestamps and missing fields', () => {
    const [d] = extractHwidRegistrations([{ id: 7, lastSeen: 1735100000 }]);
    expect(d.lastSeen).toBe(1735100000000);
    expect(d.model).toBeNull();
    expect(d.os).toBeNull();
  });

  it('returns no devices for an empty or null list', () => {
    expect(extractHwidRegistrations([])).toEqual([]);
    expect(extractHwidRegistrations(null)).toEqual([]);
  });
});

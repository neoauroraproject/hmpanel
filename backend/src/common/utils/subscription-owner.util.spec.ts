import { pickSubscriptionOwners } from './subscription-owner.util';

const d = (s: string) => new Date(s);
const eylan = { id: 'e1', email: 'user327', subId: null, subToken: null, uuid: 'u-e', createdAt: d('2026-11-29'), providerMeta: {}, panel: { panelType: 'eylan' } };
const xui = { id: 'x1', email: 'user327', subId: 'o8z9', subToken: '7c28', uuid: 'u-x', createdAt: d('2026-06-12'), providerMeta: {}, panel: { panelType: '3x-ui' } };
const xui2 = { ...xui, id: 'x2', subToken: null, uuid: 'u-x2' };
const pgEarly = { id: 'p1', email: 'Nima', subId: null, subToken: null, uuid: 'u-p1', createdAt: d('2026-11-29'), providerMeta: { remote_created_at: '2026-08-01T19:54:40Z' }, panel: { panelType: 'pasarguard' } };
const pgLate = { ...pgEarly, id: 'p2', email: 'user2', providerMeta: { remote_created_at: '2026-11-18T09:10:50Z' } };
const xuiNima = { ...xui, id: 'xn', email: 'Nima', createdAt: d('2026-11-24') };
const xuiUser2 = { ...xui, id: 'xu2', email: 'user2', createdAt: d('2026-06-12') };

describe('pickSubscriptionOwners', () => {
  it('Eylan (no remote date) keeps its email link over a 3x-ui client with the same email', () => {
    expect(pickSubscriptionOwners([xui, eylan], 'user327').map((c) => c.id)).toEqual(['e1']);
  });
  it('Pasarguard created first owns the email link', () => {
    expect(pickSubscriptionOwners([xuiNima, pgEarly], 'Nima').map((c) => c.id)).toEqual(['p1']);
  });
  it('3x-ui created first owns the email link', () => {
    expect(pickSubscriptionOwners([pgLate, xuiUser2], 'user2').map((c) => c.id)).toEqual(['xu2']);
  });
  it('a 3x-ui subId link merges its own rows and never the external client', () => {
    expect(pickSubscriptionOwners([eylan, xui, xui2], 'o8z9').map((c) => c.id)).toEqual(['x1', 'x2']);
  });
  it('an exact uuid wins', () => {
    expect(pickSubscriptionOwners([xui, eylan], 'u-x').map((c) => c.id)).toEqual(['x1']);
  });
});

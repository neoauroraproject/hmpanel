/** Reseller dashboard thresholds (v3.1): fixed amounts, not percentages. */
export const LOW_TRAFFIC_BYTES = 200 * 1024 ** 3;
export const LOW_CAPACITY_LEFT = 10;

export function resellerAlerts(a: any, clientCount: number) {
  const available = Math.max(0, Number(a?.availableTraffic || 0));
  const cap = Number(a?.clientCapacity || 0);
  const clientsLeft = cap > 0 ? Math.max(0, cap - clientCount) : null;
  return {
    available,
    clientsLeft,
    trafficLow: !!a && !a.unlimitedTraffic && available < LOW_TRAFFIC_BYTES,
    capacityLow: clientsLeft != null && clientsLeft < LOW_CAPACITY_LEFT,
  };
}

/**
 * Minimal runtime contract shared by sport data adapters.
 * Adapters must return canonical normalized objects and must not fabricate fields.
 */
export function assertProviderAdapter(adapter) {
  const required = ["id", "capabilities", "healthCheck", "getLiveEvents", "getFixtures", "getEventDetails"];
  for (const key of required) {
    if (adapter?.[key] === undefined) throw new TypeError(`Provider adapter missing: ${key}`);
  }
  if (typeof adapter.id !== "string" || !adapter.id.trim()) throw new TypeError("Provider adapter id must be a non-empty string");
  for (const method of required.slice(2)) {
    if (typeof adapter[method] !== "function") throw new TypeError(`Provider adapter ${method} must be a function`);
  }
  return adapter;
}

export function supportsCapability(adapter, sport, capability) {
  return (adapter.capabilities?.() ?? []).some(item => item.sport === sport && item.capabilities?.includes(capability));
}
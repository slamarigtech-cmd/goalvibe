const { assertProviderAdapter, supportsCapability } = require("../../providers/providerContract");

/** In-process adapter registry. Persist configuration in PostgreSQL in the next phase. */
class ProviderRegistry {
  #adapters = new Map();
  register(adapter) {
    assertProviderAdapter(adapter);
    if (this.#adapters.has(adapter.id)) throw new Error(`Provider already registered: ${adapter.id}`);
    this.#adapters.set(adapter.id, adapter);
    return this;
  }
  get(id) { return this.#adapters.get(id) ?? null; }
  list() { return [...this.#adapters.values()].map(adapter => ({ id:adapter.id, capabilities:adapter.capabilities() })); }
  eligible(sport, capability) { return [...this.#adapters.values()].filter(adapter => supportsCapability(adapter, sport, capability)); }
}
module.exports = { ProviderRegistry };
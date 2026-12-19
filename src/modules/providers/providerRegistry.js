import { assertProviderAdapter, supportsCapability } from "../../providers/providerContract.js";

/**
 * In-process registry for adapter instances. Persist provider enablement,
 * credentials references and priorities in the database in the next phase.
 */
export class ProviderRegistry {
  #adapters = new Map();
  register(adapter) {
    assertProviderAdapter(adapter);
    if (this.#adapters.has(adapter.id)) throw new Error(`Provider already registered: ${adapter.id}`);
    this.#adapters.set(adapter.id, adapter);
    return this;
  }
  get(id) { return this.#adapters.get(id) ?? null; }
  list() { return [...this.#adapters.values()].map(adapter => ({ id: adapter.id, capabilities: adapter.capabilities() })); }
  eligible(sport, capability) {
    return [...this.#adapters.values()].filter(adapter => supportsCapability(adapter, sport, capability));
  }
}
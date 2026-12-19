const test = require("node:test");
const assert = require("node:assert/strict");
const { SPORT_CATALOG, getSport } = require("../../src/modules/sports/catalog");
const { normalizeEvent } = require("../../src/modules/events/normalization");
const { hasPermission } = require("../../src/modules/admin/permissions");
const { assertProviderAdapter } = require("../../src/providers/providerContract");

test("sport catalogue includes multiple sport families", () => {
  assert.ok(SPORT_CATALOG.some(item => item.code === "football"));
  assert.ok(SPORT_CATALOG.some(item => item.code === "cricket"));
  assert.equal(getSport("tennis").scoringModel, "sets-games");
});
test("event normalization preserves sport and provenance", () => {
  const event = normalizeEvent({ id:"e1", externalId:"provider-1", sport:"tennis", startTime:"2026-12-19T12:00:00Z", status:"live", participants:[] }, "sample-provider");
  assert.equal(event.sport, "tennis");
  assert.equal(event.provenance[0].providerId, "sample-provider");
  assert.equal(event.status, "live");
});
test("unknown event status is normalized safely", () => {
  const event = normalizeEvent({ id:"e2", sport:"football", startTime:"2026-12-19T12:00:00Z", status:"mystery" }, "sample-provider");
  assert.equal(event.status, "unknown");
});
test("admin permission checks deny unspecified permissions", () => {
  assert.equal(hasPermission("SPORTS_EDITOR", "events.correct"), true);
  assert.equal(hasPermission("SUPPORT", "providers.manage"), false);
  assert.equal(hasPermission("USER", "settings.manage"), false);
});
test("provider adapter contract rejects incomplete adapters", () => {
  assert.throws(() => assertProviderAdapter({ id:"bad" }), /missing/);
});
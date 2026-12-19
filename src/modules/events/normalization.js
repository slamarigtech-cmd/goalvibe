const statuses = new Set(["scheduled","live","halftime","completed","postponed","cancelled","suspended","unknown"]);
function normalizeEvent(input, providerId) {
  if (!input || typeof input !== "object") throw new TypeError("Event payload must be an object");
  if (!input.id || !input.sport || !input.startTime) throw new TypeError("Event id, sport and startTime are required");
  const startTime = new Date(input.startTime);
  if (Number.isNaN(startTime.getTime())) throw new TypeError("Event startTime must be a valid date");
  const status = String(input.status ?? "unknown").toLowerCase();
  return { id:String(input.id), sport:String(input.sport).toLowerCase(), startTime:startTime.toISOString(),
    status:statuses.has(status) ? status : "unknown", participants:Array.isArray(input.participants) ? input.participants : [],
    score:input.score && typeof input.score === "object" ? input.score : null,
    provenance:[{ providerId, externalId:String(input.externalId ?? input.id), fetchedAt:new Date().toISOString() }] };
}
module.exports = { normalizeEvent };
/**
 * GoalVibe ingestion worker bootstrap.
 * Provider polling must be enabled only after provider credentials, coverage,
 * quota policy and licensing are verified in the admin control plane.
 */
const enabled = process.env.INGESTION_ENABLED === "true";
if (!enabled) {
  console.info("[goalvibe-worker] ingestion disabled; set INGESTION_ENABLED=true after configuration");
} else {
  console.info("[goalvibe-worker] worker starting; queue processors are registered in the next integration milestone");
}
process.on("SIGTERM", () => { console.info("[goalvibe-worker] SIGTERM received"); process.exit(0); });
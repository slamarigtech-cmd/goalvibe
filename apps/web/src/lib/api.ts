const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || "https://goalvibe.onrender.com").replace(/\/$/, "");

export async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE}${path.startsWith("/") ? path : `/${path}`}`, {
    next: { revalidate: 20 },
    headers: { accept: "application/json" }
  });
  if (!response.ok) throw new Error(`GoalVibe API request failed: ${response.status}`);
  return response.json() as Promise<T>;
}

export type EventSummary = {
  id: string; sport: string; competition?: string; home: string; away: string;
  homeScore?: number | null; awayScore?: number | null; status: string; startTime: string;
  isLive?: boolean; source?: string; updatedAt?: string;
};

type RenderSportsEvent = Record<string, unknown>;
type RenderLivePayload = {
  response?: RenderSportsEvent[];
  updatedAt?: string;
};

function numberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

export async function getLiveEvents(): Promise<EventSummary[]> {
  try {
    // Render currently serves the Express API/dashboard. Its live feed is /sports/live
    // and returns { response: [...], updatedAt, ... }, not the future /api/v1 contract.
    const payload = await apiGet<RenderLivePayload>("/sports/live");
    return (Array.isArray(payload.response) ? payload.response : []).map((event, index) => {
      const live = Boolean(event.isLive);
      const finished = Boolean(event.isFinished);
      const home = String(event.homeName ?? event.home ?? event.homeTeam ?? "Home");
      const away = String(event.awayName ?? event.away ?? event.awayTeam ?? "Away");
      return {
        id: String(event.id ?? event.fixtureId ?? `${home}-${away}-${index}`),
        sport: String(event.sport ?? "Football"),
        competition: String(event.league ?? event.competition ?? ""),
        home,
        away,
        homeScore: numberOrNull(event.homeScore ?? event.goalsHome),
        awayScore: numberOrNull(event.awayScore ?? event.goalsAway),
        status: String(event.statusLong ?? event.status ?? (live ? "LIVE" : finished ? "FT" : "Scheduled")),
        startTime: String(event.date ?? event.startTime ?? ""),
        isLive: live,
        source: String(event.source ?? ""),
        updatedAt: payload.updatedAt
      };
    });
  } catch {
    return [];
  }
}

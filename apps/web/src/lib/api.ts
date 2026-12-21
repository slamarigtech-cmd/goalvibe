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
  homeLogo?: string; awayLogo?: string;
  homeScore?: number | null; awayScore?: number | null; status: string; startTime: string;
  isLive?: boolean; source?: string; updatedAt?: string;
  statistics?: Array<{ type: string; homeValue: any; awayValue: any }>;
};

type RenderSportsEvent = Record<string, any>;
type RenderLivePayload = {
  response?: RenderSportsEvent[];
  updatedAt?: string;
};

function numberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function teamName(value: unknown, fallback: unknown): string {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (value && typeof value === "object") {
    const team = value as Record<string, unknown>;
    const name = team.name ?? team.displayName ?? team.shortName;
    if (typeof name === "string" && name.trim()) return name.trim();
  }
  return typeof fallback === "string" && fallback.trim() ? fallback.trim() : "Team";
}

export async function getLiveEvents(): Promise<EventSummary[]> {
  try {
    const payload = await apiGet<RenderLivePayload>("/sports/live?mode=live");
    return (Array.isArray(payload.response) ? payload.response : [])
      .filter((event) => event.isLive === true)
      .map((event, index) => {
        const homeTeam = event.teams?.home ?? event.home_team ?? event.homeTeam;
        const awayTeam = event.teams?.away ?? event.away_team ?? event.awayTeam;
        const home = teamName(homeTeam, event.homeName ?? event.home);
        const away = teamName(awayTeam, event.awayName ?? event.away);
        const homeLogo = String(homeTeam?.logo ?? homeTeam?.image ?? event.homeLogo ?? "");
        const awayLogo = String(awayTeam?.logo ?? awayTeam?.image ?? event.awayLogo ?? "");
        const goals = event.goals ?? event.score ?? {};
        const fixture = event.fixture ?? {};
        const statistics = Array.isArray(event.statistics) ? event.statistics : [];
        return {
          id: String(event.providerMatchId ?? event.id ?? fixture.id ?? event.fixtureId ?? `${home}-${away}-${index}`),
          sport: String(event.sport ?? "Football"),
          competition: String(event.league?.name ?? event.league ?? event.competition?.name ?? event.competition ?? ""),
          home,
          away,
          homeLogo,
          awayLogo,
          homeScore: numberOrNull(event.homeScore ?? goals.home ?? goals.homeScore),
          awayScore: numberOrNull(event.awayScore ?? goals.away ?? goals.awayScore),
          status: String(event.statusLong ?? event.statusShort ?? fixture.status?.long ?? fixture.status?.short ?? event.status ?? "LIVE"),
          startTime: String(event.date ?? fixture.date ?? event.startTime ?? ""),
          isLive: true,
          source: String(event.source ?? ""),
          updatedAt: payload.updatedAt,
          statistics
        };
      });
  } catch {
    return [];
  }
}

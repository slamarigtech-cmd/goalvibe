const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:3000/api/v1";

export async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, { next: { revalidate: 20 }, headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`GoalVibe API request failed: ${response.status}`);
  return response.json() as Promise<T>;
}

export type EventSummary = {
  id: string; sport: string; competition?: string; home: string; away: string;
  homeScore?: number | null; awayScore?: number | null; status: string; startTime: string;
  isLive?: boolean; source?: string; updatedAt?: string;
};

export async function getLiveEvents(): Promise<EventSummary[]> {
  try {
    const data = await apiGet<{ data?: EventSummary[] } | EventSummary[]>("/events/live");
    return Array.isArray(data) ? data : data.data ?? [];
  } catch { return []; }
}
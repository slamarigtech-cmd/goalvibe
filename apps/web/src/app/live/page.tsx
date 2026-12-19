import Link from "next/link";
import { getLiveEvents } from "@/lib/api";
export default async function LivePage() {
  const events = await getLiveEvents();
  return <main className="container" style={{padding:"36px 0"}}><Link href="/">← GoalVibe</Link><h1>Live scores</h1><p className="muted">Live events returned by configured providers.</p>
    {events.length ? events.map(e=><div className="panel" key={e.id} style={{padding:18,margin:"12px 0"}}>{e.competition} · {e.home} {e.homeScore ?? "–"} - {e.awayScore ?? "–"} {e.away} · {e.status}</div>) : <div className="panel" style={{padding:24}}>No live events currently available from the API.</div>}
  </main>;
}
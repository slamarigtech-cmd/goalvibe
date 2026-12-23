"use client";

import { useState, useEffect } from "react";
import { EventSummary } from "@/lib/api";

type TabType = "overview" | "stats" | "lineup" | "events" | "h2h" | "poll";

export function LiveEventsGrid({ events }: { events: EventSummary[] }) {
  const [clockNow, setClockNow] = useState(0);
  const [clockStart, setClockStart] = useState(0);
  const [selectedEvent, setSelectedEvent] = useState<EventSummary | null>(null);
  const [activeTab, setActiveTab] = useState<TabType>("overview");
  const [pollVote, setPollVote] = useState<"home" | "draw" | "away" | null>(null);
  const [pollCounts, setPollCounts] = useState({ home: 65, draw: 20, away: 45 });

  // Async detail state
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailedStats, setDetailedStats] = useState<any[]>([]);
  const [lineupsData, setLineupsData] = useState<any[]>([]);
  const [eventsData, setEventsData] = useState<any[]>([]);
  const [h2hData, setH2hData] = useState<any[]>([]);

  useEffect(() => {
    const startedAt = Date.now();
    setClockStart(startedAt);
    setClockNow(startedAt);
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [events]);

  const liveStatus = (event: EventSummary) => {
    if (event.elapsedSeconds == null) return event.status;
    const seconds = event.elapsedSeconds + Math.floor((clockNow - clockStart) / 1000);
    const minute = Math.floor(seconds / 60);
    const second = String(seconds % 60).padStart(2, "0");
    return `${minute}+${second}`;
  };

  useEffect(() => {
    if (!selectedEvent) return;
    setActiveTab("overview");
    setPollVote(null);
    setLoadingDetail(true);

    const API_BASE = "https://goalvibe.onrender.com";
    const fixtureId = selectedEvent.id;

    Promise.allSettled([
      fetch(`${API_BASE}/fixtures/${fixtureId}/statistics`).then(r => r.json()),
      fetch(`${API_BASE}/fixtures/${fixtureId}/lineups`).then(r => r.json()),
      fetch(`${API_BASE}/fixtures/${fixtureId}/events`).then(r => r.json()),
    ]).then(([statsRes, lineupsRes, eventsRes]) => {
      if (statsRes.status === "fulfilled" && Array.isArray(statsRes.value?.response)) {
        setDetailedStats(statsRes.value.response);
      } else {
        setDetailedStats(selectedEvent.statistics || []);
      }
      if (lineupsRes.status === "fulfilled" && Array.isArray(lineupsRes.value?.response)) {
        setLineupsData(lineupsRes.value.response);
      } else {
        setLineupsData([]);
      }
      if (eventsRes.status === "fulfilled" && Array.isArray(eventsRes.value?.response)) {
        setEventsData(eventsRes.value.response);
      } else {
        setEventsData([]);
      }
      setLoadingDetail(false);
    });
  }, [selectedEvent]);

  const handleVote = (type: "home" | "draw" | "away") => {
    if (pollVote === type) return;
    setPollCounts(prev => ({
      ...prev,
      [type]: prev[type] + 1,
      ...(pollVote ? { [pollVote]: Math.max(0, prev[pollVote] - 1) } : {})
    }));
    setPollVote(type);
  };

  const totalVotes = pollCounts.home + pollCounts.draw + pollCounts.away;
  const homePct = totalVotes > 0 ? Math.round((pollCounts.home / totalVotes) * 100) : 33;
  const drawPct = totalVotes > 0 ? Math.round((pollCounts.draw / totalVotes) * 100) : 33;
  const awayPct = totalVotes > 0 ? Math.max(0, 100 - homePct - drawPct) : 34;

  if (!events.length) {
    return (
      <div className="panel" style={{ padding: 24, textAlign: "center" }}>
        <div style={{ fontWeight: 800, fontSize: 18 }}>No live matches right now</div>
        <p className="muted" style={{ lineHeight: 1.6, marginTop: 8 }}>
          The GoalVibe multi-provider engine is active. Matches will appear here automatically as soon as kickoff occurs.
        </p>
      </div>
    );
  }

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 14 }}>
        {events.map((e) => (
          <article
            key={e.id}
            className="panel"
            onClick={() => setSelectedEvent(e)}
            style={{
              padding: 18,
              cursor: "pointer",
              transition: "transform 0.15s, border-color 0.2s",
              border: "1px solid #1b3964",
              borderRadius: 16,
              background: "linear-gradient(145deg, #10264b, #0d1d39)",
            }}
          >
            <div className="muted" style={{ fontSize: 11, fontWeight: 700, display: "flex", justifyContent: "space-between", textTransform: "uppercase", letterSpacing: 0.5 }}>
              <span style={{ color: "#9cb1d0" }}>{e.competition || e.sport}</span>
              <span style={{ color: "#ff4d6d", display: "flex", alignItems: "center", gap: 5 }}>
                <i className="live-dot" style={{ width: 7, height: 7, borderRadius: "50%", background: "#ff4d6d", display: "inline-block" }} />
                {liveStatus(e)}
              </span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16, fontWeight: 700 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14 }}>
                {e.homeLogo ? <img src={e.homeLogo} alt="" width={24} height={24} style={{ borderRadius: 6, objectFit: "contain" }} /> : <span style={{ fontSize: 18 }}>⚽</span>}
                {e.home}
              </span>
              <span style={{ fontSize: 20, fontWeight: 900, color: "#2563eb" }}>{e.homeScore ?? "–"}</span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10, fontWeight: 700 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14 }}>
                {e.awayLogo ? <img src={e.awayLogo} alt="" width={24} height={24} style={{ borderRadius: 6, objectFit: "contain" }} /> : <span style={{ fontSize: 18 }}>⚽</span>}
                {e.away}
              </span>
              <span style={{ fontSize: 20, fontWeight: 900, color: "#2563eb" }}>{e.awayScore ?? "–"}</span>
            </div>

            <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,0.06)", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11 }} className="muted">
              <span>{e.source ? `Source: ${e.source}` : "GoalVibe Engine"}</span>
              <span style={{ color: "#28c8ff", fontWeight: 700 }}>View Full Details →</span>
            </div>
          </article>
        ))}
      </div>

      {/* FULL MATCH DETAIL MODAL */}
      {selectedEvent && (
        <div
          style={{
            position: "fixed", inset: 0, background: "rgba(5, 14, 31, 0.88)", backdropFilter: "blur(6px)",
            display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000, padding: 16
          }}
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="panel"
            style={{
              width: "100%", maxWidth: 640, maxHeight: "90vh", overflowY: "auto", borderRadius: 20,
              background: "#0a192f", border: "1px solid #1e3a8a", boxShadow: "0 20px 50px rgba(0,0,0,0.6)",
              position: "relative", display: "flex", flexDirection: "column"
            }}
            onClick={(ev) => ev.stopPropagation()}
          >
            {/* Header */}
            <div style={{ padding: "18px 24px", borderBottom: "1px solid #1e3a8a", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#2563eb", textTransform: "uppercase", letterSpacing: 1 }}>
                  {selectedEvent.sport} • {selectedEvent.competition || "Live Match"}
                </div>
                <h3 style={{ margin: "2px 0 0", fontSize: 17, fontWeight: 800, color: "#ffffff" }}>
                  {selectedEvent.home} vs {selectedEvent.away}
                </h3>
              </div>
              <button
                onClick={() => setSelectedEvent(null)}
                style={{ background: "#1e293b", border: "1px solid #334155", color: "#94a3b8", width: 32, height: 32, borderRadius: "50%", cursor: "pointer", fontSize: 16, display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                ✕
              </button>
            </div>

            {/* Live Score Board Card */}
            <div style={{ padding: 20 }}>
              <div style={{
                background: "linear-gradient(135deg, #1e3a8a 0%, #0f172a 100%)",
                borderRadius: 16, padding: 20, border: "1px solid rgba(37, 99, 235, 0.4)",
                boxShadow: "0 8px 24px rgba(0, 0, 0, 0.3)", position: "relative"
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ textAlign: "center", flex: 1 }}>
                    {selectedEvent.homeLogo ? (
                      <img src={selectedEvent.homeLogo} alt="" width={52} height={52} style={{ objectFit: "contain", marginBottom: 8 }} />
                    ) : (
                      <div style={{ fontSize: 36, marginBottom: 4 }}>⚽</div>
                    )}
                    <div style={{ fontWeight: 800, fontSize: 14, color: "#fff" }}>{selectedEvent.home}</div>
                  </div>

                  <div style={{ textAlign: "center", padding: "0 16px" }}>
                    <div style={{ fontSize: 32, fontWeight: 900, color: "#ffffff", letterSpacing: 2 }}>
                      {selectedEvent.homeScore ?? "–"} : {selectedEvent.awayScore ?? "–"}
                    </div>
                    <div style={{
                      display: "inline-block", background: "rgba(239, 68, 68, 0.2)", color: "#ef4444",
                      padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 800, marginTop: 4,
                      border: "1px solid rgba(239, 68, 68, 0.4)"
                    }}>
                      ● {liveStatus(selectedEvent)}
                    </div>
                  </div>

                  <div style={{ textAlign: "center", flex: 1 }}>
                    {selectedEvent.awayLogo ? (
                      <img src={selectedEvent.awayLogo} alt="" width={52} height={52} style={{ objectFit: "contain", marginBottom: 8 }} />
                    ) : (
                      <div style={{ fontSize: 36, marginBottom: 4 }}>⚽</div>
                    )}
                    <div style={{ fontWeight: 800, fontSize: 14, color: "#fff" }}>{selectedEvent.away}</div>
                  </div>
                </div>

                <div style={{ textAlign: "center", marginTop: 14, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,0.1)", fontSize: 11, color: "#94a3b8" }}>
                  📊 Live match centre • Auto refresh enabled
                </div>
              </div>

              {/* Navigation Tabs */}
              <div style={{ display: "flex", gap: 6, margin: "16px 0 12px", overflowX: "auto", paddingBottom: 4 }}>
                {[
                  { id: "overview", label: "Info" },
                  { id: "stats", label: "Stats" },
                  { id: "lineup", label: "Lineup" },
                  { id: "events", label: "Summary" },
                  { id: "poll", label: "Fan Poll" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as TabType)}
                    style={{
                      flex: 1, minWidth: 70, padding: "8px 12px", borderRadius: 10, fontSize: 12, fontWeight: 700,
                      cursor: "pointer", border: "1px solid",
                      background: activeTab === tab.id ? "#2563eb" : "#0f172a",
                      borderColor: activeTab === tab.id ? "#2563eb" : "#1e293b",
                      color: activeTab === tab.id ? "#ffffff" : "#94a3b8"
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Tab Content */}
              {activeTab === "overview" && (
                <div style={{ background: "#0f172a", borderRadius: 14, padding: 16, border: "1px solid #1e293b" }}>
                  <h4 style={{ margin: "0 0 12px", fontSize: 14, color: "#fff" }}>Match Information</h4>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #1e293b", paddingBottom: 6 }}>
                      <span style={{ color: "#94a3b8" }}>Sport</span>
                      <strong style={{ color: "#fff" }}>{selectedEvent.sport}</strong>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #1e293b", paddingBottom: 6 }}>
                      <span style={{ color: "#94a3b8" }}>Competition</span>
                      <strong style={{ color: "#fff" }}>{selectedEvent.competition || "League"}</strong>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #1e293b", paddingBottom: 6 }}>
                      <span style={{ color: "#94a3b8" }}>Status</span>
                      <strong style={{ color: "#22c55e" }}>{selectedEvent.status}</strong>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #1e293b", paddingBottom: 6 }}>
                      <span style={{ color: "#94a3b8" }}>Kickoff Date</span>
                      <strong style={{ color: "#fff" }}>{selectedEvent.startTime ? new Date(selectedEvent.startTime).toLocaleString() : "Live"}</strong>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ color: "#94a3b8" }}>Source Provider</span>
                      <strong style={{ color: "#28c8ff" }}>{selectedEvent.source || "GoalVibe Multi-Feed Proxy"}</strong>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "stats" && (
                <div style={{ background: "#0f172a", borderRadius: 14, padding: 16, border: "1px solid #1e293b" }}>
                  <h4 style={{ margin: "0 0 12px", fontSize: 14, color: "#fff" }}>Team Statistics</h4>
                  {detailedStats.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      {detailedStats.map((st, i) => (
                        <div key={i} style={{ fontSize: 12 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, fontWeight: 700 }}>
                            <span style={{ color: "#2563eb" }}>{st.homeValue ?? st.value ?? 0}</span>
                            <span style={{ color: "#94a3b8" }}>{st.type || "Stat"}</span>
                            <span style={{ color: "#38bdf8" }}>{st.awayValue ?? st.value ?? 0}</span>
                          </div>
                          <div style={{ height: 6, background: "#1e293b", borderRadius: 3, display: "flex", overflow: "hidden" }}>
                            <div style={{ width: `${Math.min(100, (Number(st.homeValue || 50) / (Number(st.homeValue || 50) + Number(st.awayValue || 50) || 1)) * 100)}%`, background: "#2563eb" }} />
                            <div style={{ flex: 1, background: "#38bdf8" }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ textAlign: "center", color: "#94a3b8", padding: "20px 0", fontSize: 13 }}>
                      Live in-game statistics updating...
                    </div>
                  )}
                </div>
              )}

              {activeTab === "lineup" && (
                <div style={{ background: "#0f172a", borderRadius: 14, padding: 16, border: "1px solid #1e293b" }}>
                  <h4 style={{ margin: "0 0 12px", fontSize: 14, color: "#fff" }}>Team Lineups</h4>
                  {lineupsData.length > 0 ? (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                      {lineupsData.map((ln, idx) => (
                        <div key={idx} style={{ background: "#1e293b", padding: 12, borderRadius: 10 }}>
                          <div style={{ fontWeight: 800, fontSize: 13, color: "#fff", marginBottom: 6 }}>
                            {ln.team?.name || (idx === 0 ? selectedEvent.home : selectedEvent.away)}
                          </div>
                          <div style={{ fontSize: 11, color: "#38bdf8", marginBottom: 8 }}>
                            Formation: {ln.formation || "Standard"}
                          </div>
                          <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                            {(ln.startXI || []).slice(0, 11).map((p: any, pi: number) => (
                              <div key={pi} style={{ color: "#cbd5e1" }}>
                                <span style={{ color: "#2563eb", fontWeight: 700, width: 20, display: "inline-block" }}>{p.number || pi + 1}</span>
                                {p.name || p.player?.name}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ textAlign: "center", color: "#94a3b8", padding: "20px 0", fontSize: 13 }}>
                      Lineup information will be posted before kickoff.
                    </div>
                  )}
                </div>
              )}

              {activeTab === "events" && (
                <div style={{ background: "#0f172a", borderRadius: 14, padding: 16, border: "1px solid #1e293b" }}>
                  <h4 style={{ margin: "0 0 12px", fontSize: 14, color: "#fff" }}>Match Summary & Timeline</h4>
                  {eventsData.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {eventsData.map((ev, i) => (
                        <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12, borderBottom: "1px solid #1e293b", paddingBottom: 6 }}>
                          <span style={{ fontWeight: 800, color: "#2563eb", minWidth: 30 }}>{ev.elapsed}&apos;</span>
                          <span style={{ fontSize: 16 }}>
                            {ev.type === "Goal" ? "⚽" : ev.type === "Card" ? "🟨" : "🔄"}
                          </span>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 700, color: "#fff" }}>{ev.playerName || ev.detail}</div>
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>{ev.teamName}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ textAlign: "center", color: "#94a3b8", padding: "20px 0", fontSize: 13 }}>
                      Live timeline events will update dynamically.
                    </div>
                  )}
                </div>
              )}

              {activeTab === "poll" && (
                <div style={{ background: "#0f172a", borderRadius: 14, padding: 16, border: "1px solid #1e293b" }}>
                  <h4 style={{ margin: "0 0 4px", fontSize: 14, color: "#fff" }}>Fan Match Poll</h4>
                  <p style={{ margin: "0 0 14px", fontSize: 12, color: "#94a3b8" }}>
                    Who will win this match? Tap to cast your vote!
                  </p>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 14 }}>
                    <button
                      onClick={() => handleVote("home")}
                      style={{
                        padding: "10px 4px", borderRadius: 10, border: "1px solid",
                        background: pollVote === "home" ? "#2563eb" : "#1e293b",
                        borderColor: pollVote === "home" ? "#2563eb" : "#334155",
                        color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer"
                      }}
                    >
                      {selectedEvent.home} ({homePct}%)
                    </button>
                    <button
                      onClick={() => handleVote("draw")}
                      style={{
                        padding: "10px 4px", borderRadius: 10, border: "1px solid",
                        background: pollVote === "draw" ? "#2563eb" : "#1e293b",
                        borderColor: pollVote === "draw" ? "#2563eb" : "#334155",
                        color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer"
                      }}
                    >
                      Draw ({drawPct}%)
                    </button>
                    <button
                      onClick={() => handleVote("away")}
                      style={{
                        padding: "10px 4px", borderRadius: 10, border: "1px solid",
                        background: pollVote === "away" ? "#2563eb" : "#1e293b",
                        borderColor: pollVote === "away" ? "#2563eb" : "#334155",
                        color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer"
                      }}
                    >
                      {selectedEvent.away} ({awayPct}%)
                    </button>
                  </div>

                  <a
                    href={`/live`}
                    style={{
                      display: "block", width: "100%", padding: 12, borderRadius: 10, textAlign: "center",
                      background: "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)", color: "#fff",
                      fontWeight: 800, fontSize: 13, border: "none", cursor: "pointer"
                    }}
                  >
                    ▶ WATCH LIVE STREAM
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

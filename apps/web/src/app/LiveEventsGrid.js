"use client";

import { useState } from "react";
import { EventSummary } from "@/lib/api";

export function LiveEventsGrid({ events }: { events: EventSummary[] }) {
  const [selectedEvent, setSelectedEvent] = useState<EventSummary | null>(null);

  if (!events.length) {
    return (
      <div className="panel" style={{ padding: 24 }}>
        <div style={{ fontWeight: 700 }}>No live matches right now</div>
        <p className="muted" style={{ lineHeight: 1.6, marginBottom: 0 }}>
          The live feed is checked automatically. Upcoming fixtures and completed results are available from the sports pages.
        </p>
      </div>
    );
  }

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(270px,1fr))", gap: 14 }}>
        {events.map((e) => (
          <article
            key={e.id}
            className="panel"
            onClick={() => setSelectedEvent(e)}
            style={{ padding: 18, cursor: "pointer", transition: "border-color 0.2s" }}
          >
            <div className="muted" style={{ fontSize: 12, display: "flex", justifyContent: "space-between" }}>
              <span>{e.competition || e.sport}</span>
              <span><i className="live-dot" />{e.status}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16, fontWeight: 700 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {e.homeLogo ? <img src={e.homeLogo} alt="" width={22} height={22} style={{ borderRadius: 4, objectFit: "contain" }} /> : null}
                {e.home}
              </span>
              <span style={{ fontSize: 18, color: "#4d91ff" }}>{e.homeScore ?? "–"} : {e.awayScore ?? "–"}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10, fontWeight: 700 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {e.awayLogo ? <img src={e.awayLogo} alt="" width={22} height={22} style={{ borderRadius: 4, objectFit: "contain" }} /> : null}
                {e.away}
              </span>
              <span className="muted" style={{ fontSize: 11 }}>{e.source ? `Via ${e.source}` : "LIVE"}</span>
            </div>
          </article>
        ))}
      </div>

      {selectedEvent && (
        <div style={{
          position: "fixed", inset: 0, background: "rgba(7, 19, 41, 0.82)", backdropFilter: "blur(4px)",
          display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 20
        }} onClick={() => setSelectedEvent(null)}>
          <div className="panel" style={{ width: "100%", maxWidth: 520, padding: 24, position: "relative" }} onClick={(ev) => ev.stopPropagation()}>
            <button onClick={() => setSelectedEvent(null)} style={{ position: "absolute", top: 16, right: 16, background: "none", border: "none", color: "#9cb1d0", fontSize: 18, cursor: "pointer" }}>✕</button>
            <div className="muted" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 1 }}>{selectedEvent.sport} · {selectedEvent.competition || "Live Match"}</div>
            <h3 style={{ marginTop: 8, fontSize: 18 }}>{selectedEvent.home} vs {selectedEvent.away}</h3>

            <div style={{ display: "flex", justifyContent: "space-around", alignItems: "center", background: "#081525", padding: 18, borderRadius: 12, margin: "18px 0" }}>
              <div style={{ textAlign: "center" }}>
                {selectedEvent.homeLogo ? <img src={selectedEvent.homeLogo} alt="" width={40} height={40} style={{ marginBottom: 6 }} /> : null}
                <div style={{ fontWeight: 700 }}>{selectedEvent.home}</div>
              </div>
              <div style={{ fontSize: 28, fontWeight: 900, color: "#28c8ff" }}>
                {selectedEvent.homeScore ?? "—"} : {selectedEvent.awayScore ?? "—"}
              </div>
              <div style={{ textAlign: "center" }}>
                {selectedEvent.awayLogo ? <img src={selectedEvent.awayLogo} alt="" width={40} height={40} style={{ marginBottom: 6 }} /> : null}
                <div style={{ fontWeight: 700 }}>{selectedEvent.away}</div>
              </div>
            </div>

            <div style={{ fontSize: 13, background: "#0d1d39", padding: 14, borderRadius: 10, display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span className="muted">Status:</span> <strong>{selectedEvent.status}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span className="muted">Provider Source:</span> <strong>{selectedEvent.source || "Aggregated Feed"}</strong>
              </div>
            </div>

            {selectedEvent.statistics && selectedEvent.statistics.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <h4 style={{ fontSize: 14, marginBottom: 8 }}>Match Statistics</h4>
                {selectedEvent.statistics.map((stat: any, idx: number) => (
                  <div key={idx} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, padding: "6px 0", borderBottom: "1px solid #1b3964" }}>
                    <span>{stat.homeValue ?? 0}</span>
                    <span className="muted">{stat.type}</span>
                    <span>{stat.awayValue ?? 0}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

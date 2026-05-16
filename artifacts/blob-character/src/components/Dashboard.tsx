import App from "../App";
import BackgroundCanvas from "./BackgroundCanvas";
import CursorOverlay from "./CursorOverlay";
import { LeftPanels } from "./StatPanels";
import RightPanels from "./ActivityFeed";

export default function Dashboard() {
  return (
    <div style={{
      position: "fixed", inset: 0, background: "#04050A",
      overflow: "hidden", color: "#cfe6ff",
    }}>
      <BackgroundCanvas />
      {/* Blob canvas on top of background — stays untouched */}
      <div style={{ position: "absolute", inset: 0, zIndex: 1 }}>
        <App />
      </div>
      <LeftPanels />
      <RightPanels />
      <CursorOverlay />

      {/* Top center title strip */}
      <div style={{
        position: "fixed", top: 22, left: "50%", transform: "translateX(-50%)",
        zIndex: 5, fontFamily: "'JetBrains Mono', monospace",
        fontSize: 10, letterSpacing: "0.5em", color: "rgba(120,180,230,0.45)",
        pointerEvents: "none",
      }}>
        REACTOR MONITORING SYSTEM · v3.1.7
      </div>

      {/* Bottom center diagnostic bar */}
      <div style={{
        position: "fixed", bottom: 22, left: "50%", transform: "translateX(-50%)",
        zIndex: 5, fontFamily: "'JetBrains Mono', monospace",
        fontSize: 10, letterSpacing: "0.3em", color: "rgba(120,180,230,0.45)",
        display: "flex", alignItems: "center", gap: 14, pointerEvents: "none",
      }}>
        <span style={{
          display: "inline-block", width: 6, height: 6, borderRadius: "50%",
          background: "#7aff9f", boxShadow: "0 0 8px #7aff9f",
          animation: "pulseDot 1.6s ease-in-out infinite",
        }} />
        <span>CHAMBER A-7 :: BIOSEAL ENGAGED</span>
        <span style={{ opacity: 0.4 }}>|</span>
        <span>UPLINK 442.71 MHz</span>
        <span style={{ opacity: 0.4 }}>|</span>
        <span>OBSERVER MODE</span>
      </div>

      {/* Global keyframes */}
      <style>{`
        @keyframes pulseDot {
          0%, 100% { opacity: 1; transform: scale(1); }
          50%      { opacity: 0.4; transform: scale(0.85); }
        }
        @keyframes feedIn {
          from { opacity: 0; transform: translateX(8px); }
          to   { opacity: 1; transform: translateX(0); }
        }
      `}</style>
    </div>
  );
}

import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "CodeDefend — Defend every AI PR in 60 seconds";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        backgroundColor: "#0A0A0B",
        color: "#F4F4F5",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "72px",
        fontFamily: "system-ui, sans-serif",
        border: "2px solid #2C2C33",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
        <div
          style={{
            width: "44px",
            height: "44px",
            borderRadius: "10px",
            border: "2px solid #10B981",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#10B981",
            fontSize: "24px",
            fontWeight: 700,
          }}
        >
          ✓
        </div>
        <span style={{ fontSize: "28px", fontWeight: 700, letterSpacing: "-0.02em" }}>
          CodeDefend
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        <div
          style={{ fontSize: "76px", fontWeight: 700, lineHeight: 1.05, letterSpacing: "-0.03em" }}
        >
          Defend every AI PR
        </div>
        <div
          style={{
            fontSize: "76px",
            fontWeight: 700,
            lineHeight: 1.05,
            letterSpacing: "-0.03em",
            color: "#10B981",
          }}
        >
          in 60 seconds
        </div>
        <div style={{ fontSize: "28px", color: "#A1A1AA", marginTop: "8px" }}>
          Answer 3 short questions about your pull request and earn a signed badge.
        </div>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderTop: "1px solid #2C2C33",
          paddingTop: "24px",
          fontSize: "22px",
          color: "#A1A1AA",
        }}
      >
        <span>Free and open source</span>
        <span style={{ color: "#10B981" }}>Try demo — no login needed</span>
      </div>
    </div>,
    { ...size },
  );
}

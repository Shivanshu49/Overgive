import { ImageResponse } from "next/og";

export const alt =
  "Crossfire — Pre-launch AI agent giveaway test and past-order leak report";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#f8f8f6",
          color: "#14171a",
          padding: "64px 72px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: 6,
              backgroundColor: "#0f5c5c",
            }}
          />
          <span style={{ fontSize: 30, fontWeight: 700 }}>Crossfire</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 54, fontWeight: 700, lineHeight: 1.15 }}>
            Find how separate AI agents combine into a loss before launch
          </div>
          <div style={{ fontSize: 26, color: "#4a525d", lineHeight: 1.4 }}>
            Test discount, refund and support credit rules together, replay them in a fake shop, and suggest one shared order budget.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            borderTop: "2px solid #dce0e4",
            paddingTop: 24,
            fontSize: 22,
            color: "#4a525d",
          }}
        >
          <span>Sample test in one click</span>
          <span>Order files stay in your browser</span>
        </div>
      </div>
    ),
    { ...size },
  );
}

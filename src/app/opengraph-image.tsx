import { ImageResponse } from "next/og";

export const alt = "SiteIQ: find the broken part before visitors do";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 80,
          background: "#ffffff",
          color: "#0c2226",
          borderTop: "24px solid #0b6468",
        }}
      >
        <div style={{ display: "flex", fontSize: 44, color: "#0b6468" }}>SiteIQ</div>
        <div style={{ display: "flex", fontSize: 96, lineHeight: 1.05, letterSpacing: -3 }}>
          Find the broken part before visitors do.
        </div>
        <div style={{ display: "flex", fontSize: 34, color: "#47605f" }}>
          Tests your website in a real browser and tells you what to fix.
        </div>
      </div>
    ),
    size
  );
}

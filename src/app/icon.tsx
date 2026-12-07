import { ImageResponse } from "next/og";

export const size = {
  width: 48,
  height: 48,
};
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          background: "linear-gradient(180deg, #38bdf8 0%, #bae6fd 100%)",
          borderRadius: 12,
          padding: "5px 6px 0 6px",
        }}
      >
        <div
          style={{
            width: 28,
            height: 38,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "flex-start",
            background: "#0f172a",
            borderTopLeftRadius: 6,
            borderTopRightRadius: 6,
            paddingTop: 5,
            border: "2px solid #ffffff",
            borderBottom: "none",
          }}
        >
          <div style={{ display: "flex", marginBottom: 4 }}>
            <div style={{ width: 6, height: 6, borderRadius: 2, background: "#fde047", marginRight: 4 }} />
            <div style={{ width: 6, height: 6, borderRadius: 2, background: "#38bdf8" }} />
          </div>
          <div style={{ display: "flex", marginBottom: 4 }}>
            <div style={{ width: 6, height: 6, borderRadius: 2, background: "#38bdf8", marginRight: 4 }} />
            <div style={{ width: 6, height: 6, borderRadius: 2, background: "#fb923c" }} />
          </div>
          <div style={{ display: "flex" }}>
            <div style={{ width: 6, height: 6, borderRadius: 2, background: "#4ade80", marginRight: 4 }} />
            <div style={{ width: 6, height: 6, borderRadius: 2, background: "#fde047" }} />
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}

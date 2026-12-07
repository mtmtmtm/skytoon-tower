import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-end",
          background: "linear-gradient(180deg, #0284c7 0%, #38bdf8 55%, #bae6fd 100%)",
          borderRadius: 36,
          paddingTop: 18,
        }}
      >
        {/* Spire */}
        <div
          style={{
            width: 8,
            height: 20,
            borderRadius: 4,
            background: "#facc15",
            marginBottom: -2,
          }}
        />
        {/* Crown */}
        <div
          style={{
            width: 72,
            height: 18,
            background: "#f59e0b",
            borderTopLeftRadius: 8,
            borderTopRightRadius: 8,
            border: "4px solid #0f172a",
            borderBottom: "none",
          }}
        />
        {/* Main Tower */}
        <div
          style={{
            width: 108,
            height: 122,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "flex-start",
            background: "#1e293b",
            borderTopLeftRadius: 12,
            borderTopRightRadius: 12,
            border: "5px solid #0f172a",
            borderBottom: "none",
            paddingTop: 14,
          }}
        >
          {[
            ["#fde047", "#38bdf8", "#fb7185"],
            ["#38bdf8", "#fde047", "#4ade80"],
            ["#fb923c", "#38bdf8", "#fde047"],
            ["#4ade80", "#f472b6", "#38bdf8"],
          ].map((row, rIdx) => (
            <div key={rIdx} style={{ display: "flex", marginBottom: 10 }}>
              {row.map((color, cIdx) => (
                <div
                  key={cIdx}
                  style={{
                    width: 20,
                    height: 16,
                    borderRadius: 4,
                    background: color,
                    marginRight: cIdx < 2 ? 10 : 0,
                  }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size },
  );
}

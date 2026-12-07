import { ImageResponse } from "next/og";

export const alt = "SkyToon Tower — Free 3D Cartoon SimTower & Skyscraper Builder";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          background: "linear-gradient(135deg, #0284c7 0%, #38bdf8 48%, #bae6fd 100%)",
          padding: "56px 68px",
          fontFamily: "sans-serif",
          position: "relative",
        }}
      >
        {/* Left Copy Column */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            justifyContent: "center",
            width: 680,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              background: "#fde047",
              color: "#0f172a",
              borderRadius: 999,
              padding: "8px 20px",
              fontSize: 22,
              fontWeight: 800,
              border: "3px solid #0f172a",
              marginBottom: 24,
            }}
          >
            PLAY FREE IN BROWSER · 3D SIMTOWER
          </div>

          <div
            style={{
              fontSize: 82,
              fontWeight: 900,
              color: "#0f172a",
              lineHeight: 1.03,
              letterSpacing: -2,
              marginBottom: 20,
              display: "flex",
            }}
          >
            SkyToon Tower
          </div>

          <div
            style={{
              fontSize: 30,
              fontWeight: 700,
              color: "#0f172a",
              lineHeight: 1.35,
              opacity: 0.9,
              marginBottom: 34,
              display: "flex",
            }}
          >
            Design living 3D cartoon skyscrapers with 2D floorplates, malls, smart lifts & 1,000 animated residents.
          </div>

          <div style={{ display: "flex", flexWrap: "wrap" }}>
            {[
              "Smart Lift Dispatch",
              "1,000 Live Residents",
              "4 Iconic Landmarks",
              "EN / 繁體中文",
            ].map((pill, idx) => (
              <div
                key={pill}
                style={{
                  display: "flex",
                  background: "rgba(255,255,255,0.92)",
                  color: "#0f172a",
                  borderRadius: 16,
                  padding: "10px 18px",
                  fontSize: 20,
                  fontWeight: 800,
                  border: "2px solid #0f172a",
                  marginRight: idx < 3 ? 12 : 0,
                  marginBottom: 10,
                }}
              >
                {pill}
              </div>
            ))}
          </div>
        </div>

        {/* Right Stylized Cartoon Skyscraper Illustration */}
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            width: 340,
            height: 510,
            background: "rgba(255,255,255,0.3)",
            borderRadius: 36,
            border: "4px solid rgba(255,255,255,0.7)",
            padding: "28px 28px 0 28px",
          }}
        >
          {/* Left Secondary Tower */}
          <div
            style={{
              width: 78,
              height: 270,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              background: "#334155",
              borderTopLeftRadius: 14,
              borderTopRightRadius: 14,
              border: "4px solid #0f172a",
              borderBottom: "none",
              paddingTop: 18,
              marginRight: -10,
            }}
          >
            {[0, 1, 2, 3, 4].map((r) => (
              <div key={r} style={{ display: "flex", marginBottom: 14 }}>
                <div style={{ width: 18, height: 18, borderRadius: 4, background: "#38bdf8", marginRight: 10 }} />
                <div style={{ width: 18, height: 18, borderRadius: 4, background: "#fde047" }} />
              </div>
            ))}
          </div>

          {/* Center Hero Tower */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            <div style={{ width: 10, height: 40, borderRadius: 6, background: "#fde047", border: "3px solid #0f172a", marginBottom: -4 }} />
            <div
              style={{
                width: 96,
                height: 30,
                background: "#f59e0b",
                borderTopLeftRadius: 12,
                borderTopRightRadius: 12,
                border: "4px solid #0f172a",
                borderBottom: "none",
              }}
            />
            <div
              style={{
                width: 156,
                height: 360,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                background: "#0f172a",
                borderTopLeftRadius: 18,
                borderTopRightRadius: 18,
                border: "5px solid #0f172a",
                borderBottom: "none",
                paddingTop: 22,
              }}
            >
              {[
                ["#fde047", "#38bdf8", "#f472b6"],
                ["#38bdf8", "#fde047", "#4ade80"],
                ["#fb923c", "#fde047", "#38bdf8"],
                ["#4ade80", "#38bdf8", "#f472b6"],
                ["#fde047", "#fb923c", "#4ade80"],
                ["#38bdf8", "#fde047", "#38bdf8"],
              ].map((row, rIdx) => (
                <div key={rIdx} style={{ display: "flex", marginBottom: 18 }}>
                  {row.map((color, cIdx) => (
                    <div
                      key={cIdx}
                      style={{
                        width: 30,
                        height: 24,
                        borderRadius: 6,
                        background: color,
                        marginRight: cIdx < 2 ? 14 : 0,
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>

          {/* Right Secondary Tower */}
          <div
            style={{
              width: 72,
              height: 220,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              background: "#475569",
              borderTopLeftRadius: 14,
              borderTopRightRadius: 14,
              border: "4px solid #0f172a",
              borderBottom: "none",
              paddingTop: 18,
              marginLeft: -10,
            }}
          >
            {[0, 1, 2, 3].map((r) => (
              <div key={r} style={{ display: "flex", marginBottom: 14 }}>
                <div style={{ width: 16, height: 18, borderRadius: 4, background: "#4ade80", marginRight: 8 }} />
                <div style={{ width: 16, height: 18, borderRadius: 4, background: "#fb923c" }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}

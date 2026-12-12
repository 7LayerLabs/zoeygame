import React from "react";
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

export interface RunwayReelProps {
  venueName: string;
  themeName: string;
  score: number;
  coverImageUrl: string;
}

export const RunwayReel: React.FC<RunwayReelProps> = ({
  venueName = "Paris Fashion Week",
  themeName = "Princess Ball",
  score = 32,
  coverImageUrl = ""
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const introScale = spring({ frame, fps, config: { damping: 12 } });
  const coverReveal = spring({ frame: Math.max(0, frame - 55), fps, config: { damping: 11, mass: 0.9 } });
  const titleOpacity = interpolate(frame, [40, 58], [1, 0], { extrapolateRight: "clamp" });

  return (
    <AbsoluteFill
      style={{
        background: "linear-gradient(160deg, #240046 0%, #7209b7 45%, #ff2d95 100%)",
        fontFamily: "'Arial Rounded MT Bold', system-ui, sans-serif",
        alignItems: "center",
        justifyContent: "center"
      }}
    >
      {/* Scene 1: Sparkling Venue Title Card */}
      {frame < 62 && (
        <div
          style={{
            position: "absolute",
            textAlign: "center",
            opacity: titleOpacity,
            transform: `scale(${introScale})`
          }}
        >
          <div style={{ fontSize: 44, letterSpacing: 6, color: "#ffd60a", fontWeight: 900 }}>
            {venueName.toUpperCase()}
          </div>
          <Img
            src={staticFile("sparkle-studio-logo.svg")}
            alt="Zoey’s Sparkle Studio"
            style={{ width: 820, margin: "32px auto 0" }}
          />
          <div style={{ fontSize: 46, color: "#ffccd5", fontWeight: 700, marginTop: 18 }}>
            ★ {themeName} Champion ★
          </div>
        </div>
      )}

      {/* Scene 2: Magazine Cover Reveal */}
      {frame >= 50 && (
        <div
          style={{
            transform: `scale(${coverReveal}) rotate(${interpolate(coverReveal, [0, 1], [-8, 0])}deg)`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 28
          }}
        >
          {coverImageUrl ? (
            <Img
              src={coverImageUrl}
              style={{
                width: 780,
                borderRadius: 32,
                border: "12px solid #ffffff",
                boxShadow: "0 30px 70px rgba(0,0,0,0.45)"
              }}
            />
          ) : (
            <div
              style={{
                width: 780,
                height: 1060,
                borderRadius: 32,
                background: "linear-gradient(180deg,#fff8fc,#ffe4f2,#e7c6ff)",
                border: "12px solid #ffffff",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                color: "#ff2d95",
                fontSize: 72,
                fontWeight: 900
              }}
            >
              <Img src={staticFile("sparkle-studio-logo.svg")} alt="Zoey’s Sparkle Studio" style={{ width: 670 }} />
            </div>
          )}
          <div
            style={{
              background: "#ffd60a",
              color: "#a4133c",
              padding: "16px 42px",
              borderRadius: 60,
              fontSize: 48,
              fontWeight: 900
            }}
          >
            SCORE: {score} ★ ZOEY WINS!
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

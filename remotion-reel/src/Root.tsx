import React from "react";
import { Composition } from "remotion";
import { RunwayReel } from "./RunwayReel";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="ZoeyHighlightReel"
      component={RunwayReel}
      durationInFrames={180}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={{
        venueName: "Paris Fashion Week",
        themeName: "Princess Ball",
        score: 32,
        coverImageUrl: ""
      }}
    />
  );
};

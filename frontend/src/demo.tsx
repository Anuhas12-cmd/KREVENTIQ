// Built with Remotion - https://remotion.pro/license
import { Composition } from "remotion";
import { Component } from "./components/ui/aurora-silk";
import { schema, defaults } from "./components/ui/aurora-silk.schema";

export const AuroraSilkComposition = () => (
  <Composition
    id="aurora-silk"
    component={Component}
    schema={schema}
    defaultProps={defaults}
    durationInFrames={240}
    fps={30}
    width={1920}
    height={1080}
  />
);

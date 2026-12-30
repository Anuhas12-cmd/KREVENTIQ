// Built with Remotion - https://remotion.pro/license
import { defineVideoMeta } from "../../kit/spec";
import { useLayoutEffect, useRef } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import type { SilkProps } from "./aurora-silk.schema";

export const meta = defineVideoMeta({
  spec: "21st.video/1",
  kind: "background",
  category: "background/aurora",
  tags: [
    "background",
    "aurora",
    "silk",
    "ribbons",
    "gradient",
    "ambient",
    "loop",
  ],
  engines: { remotion: ">=4.0.479 <5" },
  timing: {
    fps: 30,
    duration: { default: 240, min: 60, max: 1800 },
    stretch: "loop",
    phases: { in: 0, out: 0 },
    markers: { settled: 0 },
    beats: [0, 60, 120, 180],
    loop: true,
  },
  layout: {
    aspects: ["16:9", "9:16", "1:1"],
    mode: "responsive",
    fill: "frame",
    safeArea: "none",
    transparent: true,
    backdrop: ["background"],
  },
  slots: [],
  brand: {
    c1: "colors.primary",
    c2: "colors.secondary",
    background: "colors.background",
    c3: "colors.primary",
  },
  render: {
    deterministic: true,
    clientRenderable: true,
    webgl: false,
    requiresGpu: false,
  },
  preview: { poster: { frame: 60 }, hover: [0, 240] },
  provenance: {
    origin: "own",
    license: "MIT",
    sourceUrl: "21st first-party (Canvas2D port of the aurora hero look)",
  },
});

// Original Canvas2D implementation for the supplied metadata. Each ribbon
// consists of a soft gradient and fine strands twisting around its center.
export function Component(props: SilkProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx) drawFrame(ctx, props, frame, durationInFrames);
  }, [frame, width, height, durationInFrames, props]);

  return <canvas width={width} height={height} ref={canvas} />;
}

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  { background, c1, c2, c3, ribbons, intensity, cycles }: SilkProps,
  frame: number,
  durationInFrames: number,
) {
  const { width, height } = ctx.canvas;
  const t = (2 * Math.PI * cycles * frame) / durationInFrames;
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = "screen";
  for (let i = 0; i < ribbons; i++) {
    const color = [c1, c2, c3][i % 3];
    const phase = i * 1.24;
    const curve = (x: number) =>
      0.55 +
      0.16 * Math.sin(5.7 * x + phase + 0.48 * Math.sin(t + phase)) +
      0.064 * Math.cos(10 * x - t + phase) +
      0.07 * (i - 1);
    const twist = (x: number) =>
      0.12 * Math.cos(5 * x + phase + 0.7 * Math.sin(t)) + 0.035;
    const glow = ctx.createLinearGradient(0, -height * 0.31, 0, height * 0.31);
    for (const [stop, a] of [
      [0, "00"],
      [0.32, "22"],
      [0.5, "88"],
      [0.68, "22"],
      [1, "00"],
    ])
      glow.addColorStop(Number(stop), color + a);
    ctx.globalAlpha = Math.min(1, 0.65 * intensity);
    ctx.fillStyle = glow;
    for (let x = 0; x < width; x += 2) {
      ctx.setTransform(1, 0, 0, 1, 0, height * curve(x / width));
      ctx.fillRect(x, -height * 0.31, 2, height * 0.62);
    }
    ctx.resetTransform();
    ctx.strokeStyle = color;
    for (let j = -24; j <= 24; j++) {
      const f = j / 24;
      ctx.globalAlpha = Math.min(
        1,
        intensity * (0.035 + 0.18 * (1 - Math.abs(f)) ** 3),
      );
      ctx.lineWidth = height / 600;
      ctx.beginPath();
      for (let k = 0; k <= 160; k++) {
        const x = k / 160;
        ctx.lineTo(
          x * width,
          height *
            (curve(x) + f * twist(x) + 0.012 * f * f * Math.sin(x * 9 + t)),
        );
      }
      ctx.stroke();
    }
  }
}

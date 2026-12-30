import { z } from "zod";
export const schema = z.object({
  background: z.string(),
  c1: z.string(),
  c2: z.string(),
  c3: z.string(),
  ribbons: z.number().int().min(1).max(6),
  intensity: z.number().min(0).max(2),
  cycles: z.number().int().min(1).max(4),
});
export type SilkProps = z.infer<typeof schema>;
export const defaults = schema.parse({
  background: "#0d1014",
  c1: "#4078ff",
  c2: "#22ddcf",
  c3: "#756aff",
  ribbons: 3,
  intensity: 1,
  cycles: 1,
});

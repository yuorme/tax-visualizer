import { z } from "zod";
import { jurisdictionSchema } from "../../contracts/values.ts";
import { regions } from "../../data/load.ts";
import { cardNames } from "./cards.ts";

export const topicNames = ["Household", "Home", "Driving", "Retirement", "Dependent care"] as const;
export type Topic = (typeof topicNames)[number];
export type Region = keyof typeof regions;
export const regionSchema = z.enum(Object.keys(regions) as Region[]);
export const viewSchema = z.object({
  topic: z.enum(topicNames).default("Household"),
  card: z.enum(cardNames).optional(),
  advanced: z.array(z.enum(topicNames)).max(topicNames.length).default([]),
  units: z.enum(["us", "metric"]).default("us"),
  destination: jurisdictionSchema.optional(),
  region: regionSchema.optional(),
  /** Overflow of the six-digit retired person counter in older links and saves. */
  retiredThrough: z
    .string()
    .regex(/^[1-9]\d{6,}$/)
    .optional(),
});
export type TopicView = z.infer<typeof viewSchema>;

import { z } from "zod";
import { jurisdictionSchema } from "../../contracts/values.ts";

export const topicNames = ["Household", "Home", "Driving", "Retirement"] as const;
export type Topic = (typeof topicNames)[number];
export const viewSchema = z.object({
  topic: z.enum(topicNames).default("Household"),
  advanced: z.array(z.enum(topicNames)).max(topicNames.length).default([]),
  units: z.enum(["us", "metric"]).default("us"),
  destination: jurisdictionSchema.optional(),
});
export type TopicView = z.infer<typeof viewSchema>;

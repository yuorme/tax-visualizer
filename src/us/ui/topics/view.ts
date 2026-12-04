import { z } from "zod";
import { jurisdictionSchema } from "../../contracts/values.ts";

export const topicNames = ["Household", "Home", "Driving", "Retirement"] as const;
export type Topic = (typeof topicNames)[number];
export const regionSchema = z.enum(["northeast", "midwest", "south-atlantic", "south-central", "west"]);
export type Region = z.infer<typeof regionSchema>;
export const viewSchema = z.object({
  topic: z.enum(topicNames).default("Household"),
  advanced: z.array(z.enum(topicNames)).max(topicNames.length).default([]),
  units: z.enum(["us", "metric"]).default("us"),
  destination: jurisdictionSchema.optional(),
  region: regionSchema.optional(),
});
export type TopicView = z.infer<typeof viewSchema>;

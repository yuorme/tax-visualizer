import type { UsScenario } from "../../contracts/household.ts";
import type { UsYearData } from "../../data/schema.ts";
import { type TopicEstimate, topicEstimate } from "../topics/estimate.ts";

export function wageEstimate(scenario: UsScenario, data: UsYearData) {
  return topicEstimate({ scenario }, data).home;
}
export type WageEstimate = TopicEstimate["home"];

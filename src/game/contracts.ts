import type { GameMetrics, ManagementContract } from "./types";

type Conditions = Pick<GameMetrics, "disconnectedRooms" | "population" | "efficiencyScore" |
  "avgLiftWaitSec" | "servedToday" | "avgSynergyBonus">;

/** Timed goals use continuous game minutes. Throughput uses deliveries today. */
export function contractProgress(
  contract: ManagementContract,
  metrics: Conditions,
  tenantCount: number,
  elapsedMinutes: number,
) {
  let qualifies: boolean;
  switch (contract.id) {
    case "c-connected":
      qualifies = metrics.disconnectedRooms === 0 && metrics.population >= 20;
      break;
    case "smooth_logistics":
      qualifies = metrics.servedToday >= 15 && metrics.efficiencyScore >= 82 && metrics.population >= 15;
      break;
    case "synergy_architect":
      qualifies = tenantCount >= 8 && metrics.avgSynergyBonus >= 10;
      break;
    case "throughput_master":
      return metrics.avgLiftWaitSec <= 12 ? metrics.servedToday : 0;
    default:
      return contract.progress;
  }
  return qualifies ? contract.progress + elapsedMinutes : 0;
}

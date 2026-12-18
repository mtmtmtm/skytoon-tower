import { INITIAL_PLOT_BOUNDS } from "./constants";
import type { PlotBounds } from "./types";

export type WeeklyTemplateId =
  | "skyline_sprint"
  | "rush_hour_maestro"
  | "luxury_hotelier"
  | "retail_tycoon"
  | "compact_architect"
  | "zero_waste_mogul";

export interface WeeklyChallengeTemplate {
  id: WeeklyTemplateId;
  titleEn: string;
  titleZh: string;
  subtitleEn: string;
  subtitleZh: string;
  rulesEn: string;
  rulesZh: string;
  scoringEn: string;
  scoringZh: string;
  startingFunds: number;
  startingStars: number;
  timeLimitDays: number;
  lockedPlotBounds?: PlotBounds;
  maxLifts?: number;
  targetScore: number;
}

export interface ActiveWeeklyChallenge {
  weekKey: string;
  template: WeeklyChallengeTemplate;
  startsAtUtc: number;
  endsAtUtc: number;
}

export interface CompetitiveScoreInputs {
  stars: number;
  population: number;
  efficiency: number;
  netCashflow: number;
  avgLiftWaitSec: number;
  dailyShoppers: number;
  dailyWorkers: number;
  hotelScore: number;
  mallScore: number;
  highestFloor: number;
  scenariosCompleted: number;
}

export const WEEKLY_TEMPLATES: ReadonlyArray<WeeklyChallengeTemplate> = [
  {
    id: "skyline_sprint",
    titleEn: "Skyline Sprint",
    titleZh: "天際線衝刺",
    subtitleEn: "Grow population, height, and efficiency in 7 days.",
    subtitleZh: "在 7 天內衝刺人口、樓高與大樓效率。",
    rulesEn: "Standard 10×10 plot · 7-day window · No sandbox.",
    rulesZh: "標準 10×10 基地 · 限時 7 天 · 禁止沙盒模式。",
    scoringEn: "Score = Efficiency × 25 + Population × 12 + Highest Floor × 80 + Positive Net Profit ÷ 10",
    scoringZh: "積分 = 效率×25 + 人口×12 + 最高樓層×80 + 正淨利÷10",
    startingFunds: 75000,
    startingStars: 3,
    timeLimitDays: 7,
    targetScore: 4200,
  },
  {
    id: "rush_hour_maestro",
    titleEn: "Rush-Hour Maestro",
    titleZh: "尖峰調度大師",
    subtitleEn: "Serve huge daily commuter flow with fast lifts (max 4 lifts).",
    subtitleZh: "最多 4 座電梯，打造高速低等候的通勤尖峰大樓。",
    rulesEn: "Max 4 lift shafts · Avg wait bonus below 14s · 7 days.",
    rulesZh: "上限 4 座電梯井 · 平均候梯 14 秒內加權 · 限時 7 天。",
    scoringEn: "Score = Daily Workers × 8 + Efficiency × 30 + Wait Speed Bonus",
    scoringZh: "積分 = 每日上班族×8 + 效率×30 + 低候梯獎勵",
    startingFunds: 85000,
    startingStars: 3,
    timeLimitDays: 7,
    maxLifts: 4,
    targetScore: 4500,
  },
  {
    id: "luxury_hotelier",
    titleEn: "Luxury Hotelier",
    titleZh: "頂級飯店大亨",
    subtitleEn: "Craft a five-star hospitality tower with spotless suites.",
    subtitleZh: "打造一塵不染、設施齊備的五星級飯店高塔。",
    rulesEn: "Hotel Sector ★ and cashflow focused · 8 days.",
    rulesZh: "聚焦飯店星級評分與每日淨利 · 限時 8 天。",
    scoringEn: "Score = Hotel Score × 35 + Efficiency × 20 + Positive Net Profit ÷ 8",
    scoringZh: "積分 = 飯店評分×35 + 效率×20 + 正淨利÷8",
    startingFunds: 95000,
    startingStars: 3,
    timeLimitDays: 8,
    targetScore: 4600,
  },
  {
    id: "retail_tycoon",
    titleEn: "Retail Tycoon",
    titleZh: "百貨零售霸主",
    subtitleEn: "Pack your podium with shoppers, dining, and live stages.",
    subtitleZh: "用商場、美食與演藝舞台引爆單日逛街人潮。",
    rulesEn: "Shopper volume & Mall Score weighted · 7 days.",
    rulesZh: "重視單日逛街人次與商場評分 · 限時 7 天。",
    scoringEn: "Score = Daily Shoppers × 5 + Mall Score × 30 + Efficiency × 15",
    scoringZh: "積分 = 單日訪客×5 + 商場評分×30 + 效率×15",
    startingFunds: 90000,
    startingStars: 4,
    timeLimitDays: 7,
    targetScore: 4800,
  },
  {
    id: "compact_architect",
    titleEn: "Compact Architect",
    titleZh: "極限小地建築師",
    subtitleEn: "Build tall and dense on a locked 8×8 downtown lot.",
    subtitleZh: "在不可擴展的 8×8 精巧基地上向高空發展。",
    rulesEn: "Locked 8×8 plot · No land expansion · 8 days.",
    rulesZh: "鎖定 8×8 基地 · 禁止擴地 · 限時 8 天。",
    scoringEn: "Score = Highest Floor × 140 + Efficiency × 30 + Population × 10",
    scoringZh: "積分 = 最高樓層×140 + 效率×30 + 人口×10",
    startingFunds: 110000,
    startingStars: 4,
    timeLimitDays: 8,
    lockedPlotBounds: { minCol: 1, maxCol: 8, minRow: 1, maxRow: 8 },
    targetScore: 4500,
  },
  {
    id: "zero_waste_mogul",
    titleEn: "Zero-Waste Mogul",
    titleZh: "零浪費營運巨擘",
    subtitleEn: "Maximize net daily profit while holding A/S-grade efficiency.",
    subtitleZh: "兼顧超高效率與強勁現金流的精實經營挑戰。",
    rulesEn: "Standard 10×10 plot · Efficiency multiplier above 80% · 7 days.",
    rulesZh: "標準 10×10 基地 · 效率 80% 以上享加乘 · 限時 7 天。",
    scoringEn: "Score = Positive Net Profit ÷ 4 + Efficiency × 35 + Stars × 300",
    scoringZh: "積分 = 正淨利÷4 + 效率×35 + 星級×300",
    startingFunds: 65000,
    startingStars: 2,
    timeLimitDays: 7,
    targetScore: 4400,
  },
];

/**
 * Computes ISO-8601 UTC week identifier (e.g. "2026-W51") and Monday-to-Monday bounds.
 */
export function getIsoWeekInfo(date: Date = new Date()): {
  weekKey: string;
  isoYear: number;
  isoWeek: number;
  startsAtUtc: number;
  endsAtUtc: number;
} {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7; // Mon=1 .. Sun=7
  // Monday of this ISO week
  const monday = new Date(utc.getTime() - (dayNum - 1) * 86_400_000);
  const nextMonday = new Date(monday.getTime() + 7 * 86_400_000);

  // Thursday of this ISO week determines ISO year and week number
  const thursday = new Date(monday.getTime() + 3 * 86_400_000);
  const isoYear = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const week1Monday = new Date(jan4.getTime() - (jan4Day - 1) * 86_400_000);
  const isoWeek = Math.round((monday.getTime() - week1Monday.getTime()) / (7 * 86_400_000)) + 1;

  const weekKey = `${isoYear}-W${String(isoWeek).padStart(2, "0")}`;
  return {
    weekKey,
    isoYear,
    isoWeek,
    startsAtUtc: monday.getTime(),
    endsAtUtc: nextMonday.getTime(),
  };
}

export function getWeeklyTemplateForWeekKey(weekKey: string): WeeklyChallengeTemplate | null {
  const match = /^(\d{4})-W(\d{2})$/.exec(weekKey);
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  if (!Number.isInteger(year) || !Number.isInteger(week) || week < 1 || week > 53) return null;
  const idx = Math.abs(year * 53 + week) % WEEKLY_TEMPLATES.length;
  return WEEKLY_TEMPLATES[idx];
}

export function getCurrentWeeklyChallenge(now: Date = new Date()): ActiveWeeklyChallenge {
  const info = getIsoWeekInfo(now);
  const template = getWeeklyTemplateForWeekKey(info.weekKey) ?? WEEKLY_TEMPLATES[0];
  return {
    weekKey: info.weekKey,
    template,
    startsAtUtc: info.startsAtUtc,
    endsAtUtc: info.endsAtUtc,
  };
}

export function getWeeklyPlotBounds(template: WeeklyChallengeTemplate): PlotBounds {
  return template.lockedPlotBounds ? { ...template.lockedPlotBounds } : { ...INITIAL_PLOT_BOUNDS };
}

export function computeWeeklyScore(
  templateId: WeeklyTemplateId,
  input: CompetitiveScoreInputs,
): number {
  const posProfit = Math.max(0, Math.min(250_000, input.netCashflow));
  const pop = Math.max(0, Math.min(1000, input.population));
  const eff = Math.max(0, Math.min(100, input.efficiency));
  const floor = Math.max(0, Math.min(50, input.highestFloor));
  const shoppers = Math.max(0, Math.min(5000, input.dailyShoppers));
  const workers = Math.max(0, Math.min(5000, input.dailyWorkers));
  const hotel = Math.max(0, Math.min(100, input.hotelScore));
  const mall = Math.max(0, Math.min(100, input.mallScore));
  const stars = Math.max(1, Math.min(5, input.stars));

  let raw = 0;
  switch (templateId) {
    case "skyline_sprint":
      raw = eff * 25 + pop * 12 + floor * 80 + posProfit / 10;
      break;
    case "rush_hour_maestro": {
      const waitBonus = Math.max(0, (20 - Math.min(20, input.avgLiftWaitSec)) * 75);
      raw = workers * 8 + eff * 30 + waitBonus;
      break;
    }
    case "luxury_hotelier":
      raw = hotel * 35 + eff * 20 + posProfit / 8;
      break;
    case "retail_tycoon":
      raw = shoppers * 5 + mall * 30 + eff * 15;
      break;
    case "compact_architect":
      raw = floor * 140 + eff * 30 + pop * 10;
      break;
    case "zero_waste_mogul": {
      const mult = eff >= 80 ? 1.2 : 1;
      raw = (posProfit / 4 + eff * 35 + stars * 300) * mult;
      break;
    }
  }
  return Math.max(0, Math.min(250_000, Math.round(raw)));
}

export function computeOverallCompetitiveScore(input: CompetitiveScoreInputs): number {
  const posProfit = Math.max(0, Math.min(250_000, input.netCashflow));
  const pop = Math.max(0, Math.min(1000, input.population));
  const eff = Math.max(0, Math.min(100, input.efficiency));
  const floor = Math.max(0, Math.min(50, input.highestFloor));
  const stars = Math.max(1, Math.min(5, input.stars));
  const scenarios = Math.max(0, Math.min(8, input.scenariosCompleted));

  return Math.max(
    0,
    Math.min(
      500_000,
      Math.round(
        stars * 700 +
          eff * 35 +
          pop * 14 +
          floor * 90 +
          posProfit / 6 +
          scenarios * 600,
      ),
    ),
  );
}

import { ROOM_DEFS } from "./constants";
import type {
  ActiveCampaign, ExpeditionSiteId, GameMetrics, LiftShaft, MarketingCampaignId,
  OwnedRelic, PaBroadcast, RelicId, RelicRarity, RoomInstance, RoomType, TechId,
} from "./types";

interface LocalizedDescription {
  nameEn: string;
  nameZh: string;
  descEn: string;
  descZh: string;
}

export interface TechDef extends LocalizedDescription {
  id: TechId;
  branch: "transit" | "hospitality" | "museum";
  costRp: number;
  costFunds: number;
  bonusEn: string;
  bonusZh: string;
}

export interface RelicDef extends LocalizedDescription {
  id: RelicId;
  rarity: RelicRarity;
  buzz: number;
  knowledge: number;
  accentColor: string;
}

export interface ExpeditionSiteDef extends LocalizedDescription {
  id: ExpeditionSiteId;
  costFunds: number;
  durationSec: number;
  pool: RelicId[];
}

export interface CampaignDef extends LocalizedDescription {
  id: MarketingCampaignId;
  costFunds: number;
  durationSec: number;
  targetTypes: RoomType[];
  footfallMult: number;
  revenueMult: number;
}

export interface RoomPrestigeInfo {
  stars: 1 | 2 | 3 | 4 | 5;
  score: number;
  buzz: number;
}

export const TECH_TREE: ReadonlyArray<TechDef> = [
  { id: "maglev_drives", branch: "transit", costRp: 20, costFunds: 4500, nameEn: "Maglev Drives", nameZh: "磁浮驅動", descEn: "Replace traction motors with magnetic drives.", descZh: "以磁浮驅動系統取代曳引馬達。", bonusEn: "Lift speed +25%", bonusZh: "電梯速度提升 25%" },
  { id: "smart_dispatch", branch: "transit", costRp: 25, costFunds: 5500, nameEn: "Smart Dispatch", nameZh: "智慧派梯", descEn: "Optimize boarding and cabin layout.", descZh: "改善登梯流程與車廂配置。", bonusEn: "Two extra seats per car", bonusZh: "每節車廂增加兩個座位" },
  { id: "acoustic_dampening", branch: "hospitality", costRp: 20, costFunds: 4000, nameEn: "Acoustic Dampening", nameZh: "隔音工程", descEn: "Insulate hotel rooms and homes from nearby venues.", descZh: "減少鄰近場所對客房與住宅的噪音干擾。", bonusEn: "Offsets noise penalties", bonusZh: "抵銷噪音造成的滿意度下降" },
  { id: "luxury_hospitality", branch: "hospitality", costRp: 35, costFunds: 8000, nameEn: "Luxury Hospitality", nameZh: "頂級款待", descEn: "Train staff in premium service and room care.", descZh: "訓練員工提供優質服務與客房保養。", bonusEn: "Hospitality revenue +20%, slower dirt buildup", bonusZh: "旅宿收入提升 20%，客房較慢惡化" },
  { id: "expedition_radar", branch: "museum", costRp: 25, costFunds: 6500, nameEn: "Expedition Radar", nameZh: "探險雷達", descEn: "Guide expedition teams straight to promising sites.", descZh: "引導探險隊直達有發掘潛力的地點。", bonusEn: "Expeditions progress 35% faster", bonusZh: "探險進度加快 35%" },
  { id: "architectural_prestige", branch: "museum", costRp: 40, costFunds: 9500, nameEn: "Architectural Prestige", nameZh: "建築聲望", descEn: "Reward well-planned clusters of complementary rooms.", descZh: "獎勵布局完善、相輔相成的房間組合。", bonusEn: "Positive synergy lifts revenue and satisfaction by 15%", bonusZh: "具有正向協同效益的房間收入與滿意度提升 15%" },
];

export const RELIC_CATALOG: Record<RelicId, RelicDef> = {
  t_rex_skull: { id: "t_rex_skull", rarity: "rare", buzz: 21, knowledge: 4, nameEn: "T. rex Skull", nameZh: "暴龍頭骨", descEn: "A formidable fossil with all its teeth accounted for.", descZh: "牙齒保存完整的威武化石。", accentColor: "#b45309" },
  golden_pharaoh: { id: "golden_pharaoh", rarity: "legendary", buzz: 35, knowledge: 6, nameEn: "Golden Pharaoh", nameZh: "黃金法老像", descEn: "A gilded ruler with an excellent view of the gallery.", descZh: "俯瞰展廳的鍍金法老雕像。", accentColor: "#eab308" },
  star_meteor: { id: "star_meteor", rarity: "common", buzz: 11, knowledge: 2, nameEn: "Star Meteor", nameZh: "星際隕石", descEn: "A fragment of the night sky.", descZh: "來自夜空深處的碎片。", accentColor: "#818cf8" },
  apollo_capsule: { id: "apollo_capsule", rarity: "legendary", buzz: 38, knowledge: 8, nameEn: "Apollo Capsule", nameZh: "阿波羅太空艙", descEn: "A cramped capsule that travelled farther than any lift.", descZh: "飛行距離遠超任何電梯的小型太空艙。", accentColor: "#f97316" },
  jade_dragon: { id: "jade_dragon", rarity: "rare", buzz: 23, knowledge: 4, nameEn: "Jade Dragon", nameZh: "翡翠龍", descEn: "A coiled dragon carved from a single jade stone.", descZh: "以整塊翡翠雕成的盤龍。", accentColor: "#059669" },
  cyber_prism: { id: "cyber_prism", rarity: "rare", buzz: 26, knowledge: 5, nameEn: "Cyber Prism", nameZh: "數位稜鏡", descEn: "An optical curiosity that refracts light into shifting patterns.", descZh: "能將光線折射成變幻圖案的光學珍品。", accentColor: "#06b6d4" },
  royal_crown: { id: "royal_crown", rarity: "legendary", buzz: 33, knowledge: 6, nameEn: "Royal Crown", nameZh: "皇家王冠", descEn: "A jewelled crown with a surprisingly heavy frame.", descZh: "鑲滿寶石、出乎意料沉重的王冠。", accentColor: "#a855f7" },
  ammonite_shell: { id: "ammonite_shell", rarity: "common", buzz: 8, knowledge: 2, nameEn: "Ammonite Shell", nameZh: "菊石化石", descEn: "A spiral shell preserved in stone.", descZh: "保存於岩石中的螺旋形外殼。", accentColor: "#a16207" },
};

export const EXPEDITION_SITES: ReadonlyArray<ExpeditionSiteDef> = [
  { id: "fossil_canyon", costFunds: 2800, durationSec: 24, nameEn: "Fossil Canyon", nameZh: "化石峽谷", descEn: "Excavate layers of prehistoric sediment.", descZh: "發掘史前沉積岩層。", pool: ["ammonite_shell","t_rex_skull"] },
  { id: "sunken_atlantis", costFunds: 4900, durationSec: 36, nameEn: "Sunken Atlantis", nameZh: "沉沒的亞特蘭提斯", descEn: "Dive for treasures hidden beneath the waves.", descZh: "潛入水下尋找失落的珍寶。", pool: ["ammonite_shell","golden_pharaoh","jade_dragon"] },
  { id: "orbital_wreckage", costFunds: 7400, durationSec: 50, nameEn: "Orbital Wreckage", nameZh: "軌道殘骸", descEn: "Survey an abandoned orbital debris field.", descZh: "勘查廢棄的軌道殘骸區。", pool: ["star_meteor","apollo_capsule","cyber_prism"] },
  { id: "dynasty_vault", costFunds: 8500, durationSec: 58, nameEn: "Dynasty Vault", nameZh: "王朝寶庫", descEn: "Explore a sealed royal treasury.", descZh: "探索封存已久的皇家寶庫。", pool: ["jade_dragon","royal_crown","golden_pharaoh"] },
];

export const MARKETING_CAMPAIGNS: ReadonlyArray<CampaignDef> = [
  { id: "office_drive", costFunds: 3000, durationSec: 42, nameEn: "Office Drive", nameZh: "商務招募季", descEn: "Bring in more workers and conference visitors.", descZh: "吸引更多上班族和會議訪客。", targetTypes: ["commercial","conference"], footfallMult: 1.5, revenueMult: 1.15 },
  { id: "mall_frenzy", costFunds: 4200, durationSec: 48, nameEn: "Mall Frenzy", nameZh: "商場購物節", descEn: "Invite shoppers to retail and dining venues.", descZh: "邀請顧客到商場購物及用餐。", targetTypes: ["mall","foodcourt"], footfallMult: 1.65, revenueMult: 1.25 },
  { id: "museum_gala", costFunds: 5200, durationSec: 52, nameEn: "Museum Gala", nameZh: "博物館之夜", descEn: "Draw visitors to the Sky Museum and its donation box.", descZh: "吸引遊客參觀空中博物館並踴躍捐款。", targetTypes: ["museum"], footfallMult: 1.9, revenueMult: 1.4 },
  { id: "luxury_promo", costFunds: 6800, durationSec: 55, nameEn: "Luxury Promotion", nameZh: "尊尚旅宿優惠", descEn: "Promote overnight stays and hotel dining.", descZh: "推廣飯店住宿和餐飲服務。", targetTypes: ["hotel","hotel_single","hotel_restaurant"], footfallMult: 1.55, revenueMult: 1.3 },
];

export function createEngagementState() {
  return {
    researchPoints: 25,
    unlockedTechs: [] as TechId[],
    relicInventory: [] as OwnedRelic[],
    activeExpedition: null,
    activeCampaign: null,
    paBroadcast: null,
    paElapsedSec: 0,
  };
}

export function getRoomUpgradeMultiplier(level?: number): number {
  if (level === 3) return 1.55;
  if (level === 2) return 1.25;
  return 1;
}

export function getRoomUpgradeCost(room: RoomInstance): { funds: number; rp: number; nextLevel: 2 | 3 } | null {
  const def = ROOM_DEFS[room.type];
  if (def.walkable || ["corridor", "lobby", "road", "car_ramp", "stairs", "door", "carpark"].includes(room.type) || room.upgradeLevel === 3) return null;
  return room.upgradeLevel === 2
    ? { funds: Math.round(def.cost * 0.95), rp: 35, nextLevel: 3 }
    : { funds: Math.round(def.cost * 0.55), rp: 15, nextLevel: 2 };
}

export function computeRoomPrestige(room: RoomInstance, _rooms: RoomInstance[], unlockedTechs: TechId[] = []): RoomPrestigeInfo {
  const buzz = room.type === "museum" && room.exhibitId ? RELIC_CATALOG[room.exhibitId].buzz : 0;
  const cleanliness = room.cleanliness === "infested" ? -20 : room.cleanliness === "dirty" ? -10 : 0;
  const synergy = room.synergyBonus ?? 0;
  const score = Math.max(0, Math.min(100, Math.round(
    room.satisfaction * 0.37 + (room.connected ? 10 : -10)
      + ((room.upgradeLevel ?? 1) - 1) * 20 + synergy * 0.45 + cleanliness + buzz * 0.65
      + (unlockedTechs.includes("architectural_prestige") && synergy > 0 ? 10 : 0),
  )));
  const stars = ([1, 2, 3, 4, 5] as const)[Math.min(4, Math.floor(score / 20))];
  return { stars, score, buzz };
}

type BroadcastLine = [PaBroadcast["category"], string, string];

export function pickTowerPaBroadcast(ctx: {
  rooms: RoomInstance[];
  lifts: LiftShaft[];
  metrics: GameMetrics;
  activeCampaign: ActiveCampaign | null;
  relicInventory: OwnedRelic[];
}, seqId: number): PaBroadcast {
  const lines: BroadcastLine[] = [];
  const fire = ctx.rooms.find((room) => room.onFire);
  if (fire) {
    return {
      id: seqId,
      category: "emergency",
      textEn: `Attention. Please keep clear of floor ${fire.floor} while the fire crew responds.`,
      textZh: `請注意，消防人員正在處理 ${fire.floor} 樓的火警，請暫時遠離該樓層。`,
    };
  }
  if (ctx.metrics.maxQueueLength >= 6 || ctx.lifts.some((lift) => lift.car.isFull)) {
    lines.push(["traffic", "Please form one queue. Side queues are still queues, even with a better view.", "請排成一列。旁邊的景色再好，也不能另外排隊。"]);
  }
  const exhibit = ctx.rooms.find((room) => room.type === "museum" && room.exhibitId);
  if (exhibit?.exhibitId) {
    const relic = RELIC_CATALOG[exhibit.exhibitId];
    lines.push(["museum", `Now on display: ${relic.nameEn}. Please leave the exhibit exactly as history left it.`, `現正展出：${relic.nameZh}。請讓展品維持歷史留給我們的模樣。`]);
  } else if (ctx.relicInventory.length) {
    lines.push(["museum", "The museum has new arrivals in storage. The crates decline to comment.", "博物館收到新藏品。木箱對此拒絕回應。"]);
  }
  const campaign = MARKETING_CAMPAIGNS.find((entry) => entry.id === ctx.activeCampaign?.id);
  if (campaign) {
    lines.push([campaign.id === "museum_gala" ? "museum" : "hospitality", `${campaign.nameEn} is underway. Our lobby plants have dressed for the occasion.`, `${campaign.nameZh}熱鬧登場。大堂的盆栽也特地盛裝出席。`]);
  }
  if (ctx.metrics.dirtyHotelCount || ctx.metrics.infestedHotelCount) {
    lines.push(["hospitality", "Housekeeping is on its way. Please refrain from naming anything found under the bed.", "房務人員正在路上。請勿替床底下發現的東西取名字。"]);
  }
  if (!lines.length) {
    lines.push(
      ["whimsy", "The lobby plants have requested a corner office. Management is reviewing the pot size.", "大堂的盆栽申請了一間轉角辦公室，管理處正在審查花盆尺寸。"],
      ["whimsy", "The stairs would like to remind you they have never been out of service.", "樓梯溫馨提醒各位，它們從來沒有停駛過。"],
      ["whimsy", "Please report unattended sandwiches to reception. They will be looked after.", "如發現無人看管的三文治，請交到接待處，我們會妥善照顧。"],
    );
  }
  const [category, textEn, textZh] = lines[Math.abs(seqId) % lines.length];
  return { id: seqId, category, textEn, textZh };
}

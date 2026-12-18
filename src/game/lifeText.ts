import type { Language } from "./types";

/** Name tables for persistent residents. EN and zh share an index so a person keeps one identity. */
export const FIRST_NAMES_EN = [
  "Ava", "Ben", "Chloe", "Daniel", "Emma", "Felix", "Grace", "Henry", "Iris", "Jack",
  "Kate", "Leo", "Mia", "Noah", "Olivia", "Peter", "Quinn", "Ruby", "Sam", "Tara",
  "Umar", "Vera", "Will", "Xena", "Yuki", "Zoe", "Aaron", "Bella", "Carl", "Dina",
  "Eric", "Fiona",
] as const;
export const FIRST_NAMES_ZH = [
  "雅文", "志明", "嘉欣", "家豪", "美玲", "俊傑", "詠琪", "浩然", "曉彤", "子軒",
  "凱琳", "樂天", "美儀", "諾言", "思敏", "柏霖", "晴朗", "如玉", "森林", "達琳",
  "宇航", "慧珊", "偉業", "欣怡", "雪兒", "卓瑩", "亞倫", "貝兒", "家樂", "迪雅",
  "立賢", "芷晴",
] as const;
export const LAST_NAMES_EN = [
  "Chan", "Wong", "Lee", "Cheung", "Lau", "Ng", "Smith", "Garcia", "Patel", "Kim",
  "Tanaka", "Silva", "Müller", "Rossi", "Nguyen", "Brown", "Ho", "Leung", "Tsang", "Yip",
] as const;
export const LAST_NAMES_ZH = [
  "陳", "黃", "李", "張", "劉", "吳", "史", "賈", "柏", "金",
  "田中", "席", "穆", "羅", "阮", "布", "何", "梁", "曾", "葉",
] as const;

export function formatLifeName(first: number, last: number, lang: Language): string {
  const f = Math.abs(first) % FIRST_NAMES_EN.length;
  const l = Math.abs(last) % LAST_NAMES_EN.length;
  return lang === "zh" ? `${LAST_NAMES_ZH[l]}${FIRST_NAMES_ZH[f]}` : `${FIRST_NAMES_EN[f]} ${LAST_NAMES_EN[l]}`;
}

type Pair = { en: string; zh: string };

export const LIFE_TEXT = {
  tabPeople: { en: "People", zh: "住客" },
  tabLeasing: { en: "Leasing", zh: "租約" },
  tabFinance: { en: "Economy & Loans", zh: "經濟與貸款" },
  tabStaff: { en: "Staff", zh: "員工" },
  residents: { en: "Named residents", zh: "具名住戶" },
  commuters: { en: "Commuters", zh: "通勤員工" },
  avgHappiness: { en: "Avg happiness", zh: "平均快樂度" },
  atRisk: { en: "At risk of moving out", zh: "有遷出風險" },
  reviews: { en: "Tenant reviews", zh: "租戶評價" },
  noReviews: { en: "No reviews yet. Tenants review the tower when they renew, praise or leave.", zh: "暫無評價。租戶在續約、稱讚或遷出時會留下評價。" },
  noResidents: { en: "Build connected Residential flats and offices to attract named tenants.", zh: "興建已連接的住宅及辦公室以吸引具名租戶。" },
  complaints: { en: "Complaints", zh: "投訴" },
  topComplaints: { en: "Top complaints", zh: "主要投訴" },
  home: { en: "Home", zh: "住所" },
  work: { en: "Work", zh: "工作" },
  commuter: { en: "Lives outside", zh: "住在塔外" },
  unemployed: { en: "Retired / at home", zh: "退休／在家" },
  family: { en: "Family", zh: "家庭" },
  partner: { en: "Partner", zh: "伴侶" },
  kids: { en: "Kids", zh: "子女" },
  single: { en: "Single", zh: "單身" },
  personality: { en: "Personality", zh: "性格" },
  routine: { en: "Routine", zh: "作息" },
  shopsOn: { en: "Shops on", zh: "購物日" },
  rentBurden: { en: "Rent burden", zh: "租金負擔" },
  commute: { en: "Commute", zh: "通勤" },
  happiness: { en: "Happiness", zh: "快樂度" },
  follow: { en: "Follow", zh: "跟隨" },
  stopFollow: { en: "Stop", zh: "停止" },
  following: { en: "Following", zh: "正在跟隨" },
  visitor: { en: "Visitor", zh: "訪客" },
  lateRushing: { en: "Running late — rushing to work!", zh: "快遲到了，正趕著上班！" },
  movingIn: { en: "Moving in — carrying furniture", zh: "正在搬入，搬運傢俬" },
  takeaway: { en: "Carrying takeaway", zh: "拿著外賣" },
  dateNight: { en: "Meeting their partner", zh: "與伴侶相約" },
  playing: { en: "Playing with friends", zh: "和朋友玩耍" },
  offers: { en: "Competing lease offers", zh: "競爭租約報價" },
  noOffers: { en: "No offers right now. Vacant offices, shops and food courts attract bids each morning.", zh: "暫無報價。空置的辦公室、商店與美食廣場每天早上會吸引出價。" },
  activeLeases: { en: "Signed leases", zh: "已簽租約" },
  noLeases: { en: "No negotiated leases yet.", zh: "尚未簽訂協商租約。" },
  premium: { en: "Premium", zh: "溢價" },
  perDay: { en: "/day", zh: "/日" },
  term: { en: "Term", zh: "租期" },
  days: { en: "days", zh: "日" },
  minTraffic: { en: "Min. foot traffic", zh: "最低人流" },
  requirement: { en: "Requirement", zh: "要求" },
  defaultRisk: { en: "Recession default risk", zh: "衰退違約風險" },
  deposit: { en: "Deposit", zh: "按金" },
  accept: { en: "Sign", zh: "簽約" },
  renew: { en: "Renew", zh: "續約" },
  decline: { en: "Let go", zh: "放棄" },
  renewalDue: { en: "Renewal offered", zh: "待續約" },
  strikes: { en: "Breaches", zh: "違約次數" },
  missed: { en: "Missed payments", zh: "欠款次數" },
  endsDay: { en: "Ends day", zh: "到期日" },
  expires: { en: "Offer expires day", zh: "報價截止日" },
  economy: { en: "Economy", zh: "經濟" },
  demand: { en: "Tenant demand", zh: "租務需求" },
  inflation: { en: "Price index", zh: "物價指數" },
  marketRate: { en: "Market loan rate", zh: "市場貸款利率" },
  phaseDaysLeft: { en: "Days until review", zh: "距離檢討日數" },
  loans: { en: "Construction loans", zh: "建築貸款" },
  noLoans: { en: "No outstanding loans.", zh: "沒有未償還貸款。" },
  borrow: { en: "Borrow", zh: "借款" },
  repay: { en: "Repay", zh: "還款" },
  refinance: { en: "Refinance", zh: "轉按" },
  creditLimit: { en: "Credit limit", zh: "信貸上限" },
  interestPerDay: { en: "Interest/day", zh: "每日利息" },
  rate: { en: "Rate", zh: "利率" },
  refiFee: { en: "fee", zh: "手續費" },
  staffTitle: { en: "Contract staff", zh: "合約員工" },
  shift: { en: "Shift pattern", zh: "輪班安排" },
  wagesPerDay: { en: "Wages/day", zh: "每日工資" },
  hire: { en: "Hire", zh: "聘請" },
  fire: { en: "Release", zh: "解僱" },
  hireFee: { en: "Recruiting fee", zh: "招聘費" },
  onDuty: { en: "On duty now", zh: "現正當值" },
  offDuty: { en: "Off duty", zh: "下班" },
  events: { en: "Recent tower life", zh: "近期大廈動態" },
  close: { en: "Close", zh: "關閉" },
  notEnough: { en: "Not enough funds.", zh: "資金不足。" },
  visitBlocked: { en: "Not available while visiting another tower.", zh: "參觀其他大廈期間不可使用。" },
  actionFailed: { en: "That action is no longer available.", zh: "此操作已不可用。" },
} satisfies Record<string, Pair>;

export type LifeTextKey = keyof typeof LIFE_TEXT;

export function lt(lang: Language, key: LifeTextKey): string {
  return LIFE_TEXT[key][lang === "zh" ? "zh" : "en"];
}

export function pick(lang: Language, pair: Pair): string {
  return lang === "zh" ? pair.zh : pair.en;
}

export const PERSONALITY_TEXT: Record<string, Pair> = {
  thrifty: { en: "Thrifty", zh: "節儉" },
  social: { en: "Social butterfly", zh: "社交達人" },
  quiet: { en: "Quiet bookworm", zh: "安靜書蟲" },
  ambitious: { en: "Ambitious", zh: "雄心勃勃" },
  family: { en: "Family-first", zh: "家庭至上" },
};

export const COMPLAINT_TEXT: Record<string, Pair> = {
  rent: { en: "Rent is unaffordable", zh: "租金負擔不起" },
  commute: { en: "Lift waits make me late", zh: "等電梯令我遲到" },
  noise: { en: "Too noisy at home", zh: "家中太嘈吵" },
  dirty: { en: "Hallways are filthy", zh: "走廊很骯髒" },
  safety: { en: "Doesn't feel safe", zh: "感覺不安全" },
  amenities: { en: "Nowhere to shop or play", zh: "沒有購物或遊樂地方" },
  breakdowns: { en: "Things keep breaking", zh: "設施經常故障" },
  praise: { en: "Love living here!", zh: "很喜歡住在這裡！" },
};

export const TENANT_TEXT: Record<string, Pair> = {
  bank: { en: "Harbour Bank branch", zh: "海港銀行分行" },
  tech: { en: "Cloud tech startup", zh: "雲端科技初創" },
  clinic: { en: "Family medical clinic", zh: "家庭醫務診所" },
  law: { en: "Law firm", zh: "律師事務所" },
  boutique: { en: "Fashion boutique", zh: "時裝精品店" },
  cafe: { en: "Noodle & coffee bar", zh: "麵食咖啡店" },
};

export const REQUIREMENT_TEXT: Record<string, Pair> = {
  none: { en: "None", zh: "無" },
  security: { en: "Security staff on duty", zh: "需保安駐守" },
  fast_lifts: { en: "Avg lift wait under 20s", zh: "平均候梯少於 20 秒" },
  clean: { en: "Cleaners & no dirty hotel rooms", zh: "需清潔員且無髒房" },
  technician: { en: "Technician on call, no breakdowns", zh: "需技術員且無故障" },
  quiet: { en: "No noise penalty", zh: "不可有噪音影響" },
  reception: { en: "Reception desk staffed", zh: "需接待員當值" },
};

export const PHASE_TEXT: Record<string, Pair> = {
  recession: { en: "Recession", zh: "經濟衰退" },
  stable: { en: "Stable", zh: "平穩" },
  boom: { en: "Boom", zh: "經濟繁榮" },
};

export const STAFF_TEXT: Record<string, Pair & { effectEn: string; effectZh: string }> = {
  cleaners: { en: "Cleaners", zh: "清潔員", effectEn: "Clean dirty/infested hotel rooms each hour; fewer filth complaints.", effectZh: "每小時清潔髒房及蟲患房；減少骯髒投訴。" },
  technicians: { en: "Technicians", zh: "技術員", effectEn: "Restore room & lift reliability and fix breakdowns.", effectZh: "恢復房間與電梯可靠度並維修故障。" },
  security: { en: "Security", zh: "保安", effectEn: "Residents feel safe; meets bank lease requirements.", effectZh: "住戶感到安全；符合銀行租約要求。" },
  reception: { en: "Reception", zh: "接待員", effectEn: "Hotel tips & concierge; meets clinic lease requirements.", effectZh: "酒店小費及禮賓服務；符合診所租約要求。" },
};

export const SHIFT_TEXT: Record<string, Pair> = {
  day: { en: "Day (07–19)", zh: "日更 (07–19)" },
  night: { en: "Night (19–07)", zh: "夜更 (19–07)" },
  round_the_clock: { en: "24h (+50% wages)", zh: "24 小時（工資 +50%）" },
};

export const WEEKDAY_TEXT: Pair[] = [
  { en: "Mon", zh: "週一" }, { en: "Tue", zh: "週二" }, { en: "Wed", zh: "週三" },
  { en: "Thu", zh: "週四" }, { en: "Fri", zh: "週五" }, { en: "Sat", zh: "週六" }, { en: "Sun", zh: "週日" },
];

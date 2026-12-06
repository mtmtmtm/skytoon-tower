import {
  formatMoney,
  formatYearQuarterLabel,
  getSeasonIcon,
  getSeasonLabel,
} from "./i18n";
import type { EfficiencyGrade, Language, Season } from "./types";

export const POSTCARD_WIDTH = 1200;
export const POSTCARD_HEIGHT = 675;
export const SHARE_SITE_TAG = "skytoon-tower.vercel.app";
export const SHARE_SITE_URL = "https://skytoon-tower.vercel.app";

export interface SocialPostcardOptions {
  snapshotDataUrl: string | null;
  towerName: string;
  language: Language;
  stars: number;
  towerRating: boolean;
  floorsBuilt: number;
  highestFloorLabel: string;
  plotCols: number;
  plotRows: number;
  population: number;
  efficiencyGrade: EfficiencyGrade;
  efficiencyScore: number;
  netCashflow: number;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  season: Season;
}

export interface SocialShareTextOptions {
  towerName: string;
  language: Language;
  stars: number;
  towerRating: boolean;
  floorsBuilt: number;
  plotCols: number;
  plotRows: number;
  population: number;
  efficiencyGrade: EfficiencyGrade;
  netCashflow: number;
}

const SEASON_SKY_BACKDROPS: Record<Season, [string, string, string]> = {
  spring: ["#63c5ff", "#bce9ff", "#ffe9f2"],
  summer: ["#2faeff", "#9be1ff", "#fef3c7"],
  autumn: ["#60a5fa", "#fed7aa", "#fef3c7"],
  winter: ["#4f86c6", "#c4ddf5", "#eef6ff"],
};

/**
 * Grabs the live Three.js WebGL `<canvas>` as a PNG data URL.
 * Returns null safely in SSR or when the canvas is unavailable / tainted.
 */
export function captureTowerCanvasDataUrl(): string | null {
  if (typeof window !== "undefined") {
    const capture = (
      window as unknown as { __skytoonCaptureFrame?: () => string | null }
    ).__skytoonCaptureFrame;
    if (typeof capture === "function") {
      const fast = capture();
      if (fast && fast.startsWith("data:image/")) return fast;
    }
  }
  if (typeof document === "undefined") return null;
  const canvases = Array.from(document.querySelectorAll("canvas"));
  if (canvases.length === 0) return null;

  // Prefer the largest visible canvas (the main 3D TowerScene WebGL canvas)
  const target = canvases.sort(
    (a, b) => b.width * b.height - a.width * a.height,
  )[0];
  if (!target || target.width === 0 || target.height === 0) return null;

  try {
    const dataUrl = target.toDataURL("image/jpeg", 0.92);
    return dataUrl.startsWith("data:image/") ? dataUrl : null;
  } catch {
    return null;
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawToonBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
  stroke = "#1e293b",
  lineWidth = 4,
  shadowOffsetY = 5,
): void {
  if (shadowOffsetY > 0) {
    ctx.save();
    drawRoundedRect(ctx, x, y + shadowOffsetY, w, h, r);
    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.restore();
}

function drawPuffyCloud(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
): void {
  ctx.save();
  ctx.fillStyle = "rgba(255, 255, 255, 0.68)";
  ctx.beginPath();
  ctx.arc(cx - 26 * scale, cy + 4 * scale, 18 * scale, 0, Math.PI * 2);
  ctx.arc(cx, cy - 6 * scale, 25 * scale, 0, Math.PI * 2);
  ctx.arc(cx + 28 * scale, cy + 3 * scale, 19 * scale, 0, Math.PI * 2);
  ctx.arc(cx + 4 * scale, cy + 10 * scale, 18 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (typeof Image === "undefined") {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

/**
 * Composes a 1200×675 social-media-ready cartoon postcard PNG combining:
 * - The full 3D building outlook snapshot framed with a seasonal sky gradient
 * - Bold SkyToon Tower emblem + custom Tower Name + Star / 👑 TOWER badge
 * - Executive stats bar (Floors & Complex Size, Population, Efficiency Grade, Daily Net Cashflow, Calendar & URL)
 */
export async function composeSocialPostcardDataUrl(
  opts: SocialPostcardOptions,
): Promise<string> {
  if (typeof document === "undefined") return "";

  const canvas = document.createElement("canvas");
  canvas.width = POSTCARD_WIDTH;
  canvas.height = POSTCARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const isZh = opts.language === "zh";
  const fontSans = isZh
    ? '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "Segoe UI", system-ui, sans-serif'
    : '"Fredoka", "Nunito", "Segoe UI", system-ui, sans-serif';

  // 1. Seasonal Sky Gradient Backdrop
  const [skyTop, skyMid, skyBot] =
    SEASON_SKY_BACKDROPS[opts.season] ?? SEASON_SKY_BACKDROPS.spring;
  const bgGrad = ctx.createLinearGradient(0, 0, 0, POSTCARD_HEIGHT);
  bgGrad.addColorStop(0, skyTop);
  bgGrad.addColorStop(0.58, skyMid);
  bgGrad.addColorStop(1, skyBot);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, POSTCARD_WIDTH, POSTCARD_HEIGHT);

  // Subtle cartoon halftone/sky sparkle clouds
  drawPuffyCloud(ctx, 118, 120, 1.35);
  drawPuffyCloud(ctx, 1085, 132, 1.45);
  drawPuffyCloud(ctx, 960, 210, 0.9);
  drawPuffyCloud(ctx, 210, 230, 0.85);

  // 2. Framed 3D Building Outlook Viewport
  const frameX = 28;
  const frameY = 82;
  const frameW = POSTCARD_WIDTH - 56;
  const frameH = 474;

  // Frame shadow + cream mat
  drawToonBox(ctx, frameX, frameY, frameW, frameH, 24, "#e0f2fe", "#1e293b", 4.5, 6);

  // Clip inner viewport
  ctx.save();
  drawRoundedRect(ctx, frameX + 4, frameY + 4, frameW - 8, frameH - 8, 20);
  ctx.clip();

  const innerGrad = ctx.createLinearGradient(0, frameY, 0, frameY + frameH);
  innerGrad.addColorStop(0, skyTop);
  innerGrad.addColorStop(0.75, skyMid);
  innerGrad.addColorStop(1, "#dbeafe");
  ctx.fillStyle = innerGrad;
  ctx.fillRect(frameX + 4, frameY + 4, frameW - 8, frameH - 8);

  const img = opts.snapshotDataUrl ? await loadImage(opts.snapshotDataUrl) : null;
  if (img && img.width > 0 && img.height > 0) {
    // Cover-fit when aspect ratio is close, otherwise contain-fit so the tower roof is never clipped!
    const innerW = frameW - 8;
    const innerH = frameH - 8;
    const imgRatio = img.width / img.height;
    const frameRatio = innerW / innerH;
    let drawW = innerW;
    let drawH = innerH;
    if (imgRatio > frameRatio * 0.72) {
      // Wide desktop capture: smart cover fill
      const scale = Math.max(innerW / img.width, innerH / img.height);
      drawW = img.width * scale;
      drawH = img.height * scale;
    } else {
      // Narrow/mobile capture: keep full building height cleanly framed
      const scale = Math.min(innerW / img.width, innerH / img.height);
      drawW = img.width * scale;
      drawH = img.height * scale;
    }
    const dx = frameX + 4 + (innerW - drawW) / 2;
    const dy = frameY + 4 + (innerH - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);
  } else {
    // Stylized cartoon tower fallback illustration
    ctx.fillStyle = "#fde68a";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 4;
    drawRoundedRect(ctx, POSTCARD_WIDTH / 2 - 110, frameY + 70, 220, 360, 18);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#38bdf8";
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 4; col++) {
        ctx.fillRect(
          POSTCARD_WIDTH / 2 - 84 + col * 46,
          frameY + 100 + row * 48,
          30,
          28,
        );
      }
    }
  }

  // Subtle warm top-left gloss highlight inside frame
  const sheen = ctx.createLinearGradient(frameX, frameY, frameX, frameY + 72);
  sheen.addColorStop(0, "rgba(255,255,255,0.22)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(frameX + 4, frameY + 4, frameW - 8, 72);
  ctx.restore();

  // Re-stroke frame border crisply over image
  ctx.save();
  drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 24);
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = "#1e293b";
  ctx.stroke();
  ctx.restore();

  // 3. Top Header Banner: SkyToon Tower Emblem + Customizable Tower Name + Star / 👑 TOWER Badge
  const brandGrad = ctx.createLinearGradient(28, 16, 28, 68);
  brandGrad.addColorStop(0, "#38bdf8");
  brandGrad.addColorStop(1, "#4f46e5");
  drawToonBox(ctx, 28, 16, 224, 52, 16, brandGrad, "#1e293b", 3.5, 4);

  // Cute mini building icon inside brand badge
  ctx.save();
  drawRoundedRect(ctx, 42, 26, 32, 32, 9);
  ctx.fillStyle = "#fde047";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#1e293b";
  ctx.stroke();
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(50, 33, 6, 6);
  ctx.fillRect(60, 33, 6, 6);
  ctx.fillRect(50, 43, 6, 6);
  ctx.fillRect(60, 43, 6, 6);
  ctx.restore();

  ctx.fillStyle = "#ffffff";
  ctx.font = `900 20px ${fontSans}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(isZh ? "天空卡通大樓" : "SkyToon Tower", 84, 43);

  // Customizable Tower Name Pill
  const safeName =
    opts.towerName.trim() || (isZh ? "我的天空卡通大樓" : "My SkyToon Tower");
  const rightBadgeWidth = opts.towerRating ? 304 : 186;
  const nameX = 266;
  const nameW = POSTCARD_WIDTH - 28 - rightBadgeWidth - nameX - 14;
  drawToonBox(ctx, nameX, 16, nameW, 52, 16, "#fffdf7", "#1e293b", 3.5, 4);

  ctx.fillStyle = "#0f172a";
  ctx.font = `900 23px ${fontSans}`;
  ctx.textAlign = "left";
  ctx.fillText(fitText(ctx, safeName, nameW - 36), nameX + 18, 43);

  // Star Rating & 👑 TOWER Prestige Badge
  const starsClamped = Math.max(1, Math.min(5, Math.round(opts.stars)));
  const starBoxW = 186;
  const starBoxX = opts.towerRating
    ? POSTCARD_WIDTH - 28 - rightBadgeWidth
    : POSTCARD_WIDTH - 28 - starBoxW;
  drawToonBox(ctx, starBoxX, 16, starBoxW, 52, 16, "#fef3c7", "#1e293b", 3.5, 4);

  const starText = `${"★".repeat(starsClamped)}${"☆".repeat(5 - starsClamped)}`;
  ctx.font = `900 26px ${fontSans}`;
  ctx.textAlign = "center";
  ctx.fillStyle = "#d97706";
  ctx.fillText(starText, starBoxX + starBoxW / 2, 43);

  if (opts.towerRating) {
    const crownX = starBoxX + starBoxW + 10;
    const crownW = 108;
    const goldGrad = ctx.createLinearGradient(crownX, 16, crownX + crownW, 68);
    goldGrad.addColorStop(0, "#fde047");
    goldGrad.addColorStop(0.5, "#fef08a");
    goldGrad.addColorStop(1, "#f59e0b");
    drawToonBox(ctx, crownX, 16, crownW, 52, 16, goldGrad, "#1e293b", 3.5, 4);
    ctx.fillStyle = "#451a03";
    ctx.font = `900 18px ${fontSans}`;
    ctx.textAlign = "center";
    ctx.fillText(isZh ? "👑 傳奇" : "👑 TOWER", crownX + crownW / 2, 43);
  }

  // 4. Bottom Executive Stats Bar
  const barX = 28;
  const barY = 570;
  const barW = POSTCARD_WIDTH - 56;
  const barH = 86;
  drawToonBox(ctx, barX, barY, barW, barH, 20, "#fffdf7", "#1e293b", 4, 5);

  const netPrefix = opts.netCashflow >= 0 ? "+" : "";
  const netStr = `${netPrefix}${formatMoney(opts.netCashflow)}${isZh ? "/日" : "/day"}`;
  const calendarStr = `${formatYearQuarterLabel(opts.language, opts.year, opts.quarter)} ${getSeasonIcon(opts.season)} ${getSeasonLabel(opts.language, opts.season)}`;

  const statItems = [
    {
      label: isZh ? "樓層與基地規模" : "FLOORS & COMPLEX",
      value: `${opts.floorsBuilt}F (${opts.highestFloorLabel}) · ${opts.plotCols}×${opts.plotRows}`,
      accent: "#0369a1",
      bg: "#e0f2fe",
    },
    {
      label: isZh ? "總人流規模" : "POPULATION",
      value: `${opts.population.toLocaleString("en-US")}`,
      accent: "#4338ca",
      bg: "#e0e7ff",
    },
    {
      label: isZh ? "運轉效率評級" : "EFFICIENCY",
      value: `${opts.efficiencyGrade} · ${Math.round(opts.efficiencyScore)}%`,
      accent: "#b45309",
      bg: "#fef3c7",
      gradePill: opts.efficiencyGrade,
    },
    {
      label: isZh ? "每日淨現金流" : "DAILY NET FLOW",
      value: netStr,
      accent: opts.netCashflow >= 0 ? "#047857" : "#be123c",
      bg: opts.netCashflow >= 0 ? "#d1fae5" : "#ffe4e6",
    },
    {
      label: isZh ? "營運季度與季節" : "CALENDAR",
      value: calendarStr,
      accent: "#6d28d9",
      bg: "#f3e8ff",
    },
  ];

  const urlTagW = 210;
  const statsAreaW = barW - urlTagW - 32;
  const colW = statsAreaW / statItems.length;

  statItems.forEach((item, idx) => {
    const cx = barX + 14 + idx * colW;
    const cy = barY + 12;
    const cw = colW - 10;
    const ch = barH - 24;

    ctx.save();
    drawRoundedRect(ctx, cx, cy, cw, ch, 12);
    ctx.fillStyle = item.bg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(30, 41, 59, 0.22)";
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#475569";
    ctx.font = `800 11px ${fontSans}`;
    ctx.textAlign = "left";
    ctx.fillText(fitText(ctx, item.label, cw - 16), cx + 10, cy + 17);

    if (item.gradePill) {
      // Chunky dark grade pill
      ctx.save();
      drawRoundedRect(ctx, cx + 10, cy + 30, 28, 24, 7);
      ctx.fillStyle = "#0f172a";
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = "#fde047";
      ctx.font = `900 16px ${fontSans}`;
      ctx.textAlign = "center";
      ctx.fillText(item.gradePill, cx + 24, cy + 43);

      ctx.fillStyle = item.accent;
      ctx.font = `900 19px ${fontSans}`;
      ctx.textAlign = "left";
      ctx.fillText(
        `${Math.round(opts.efficiencyScore)}%`,
        cx + 45,
        cy + 43,
      );
    } else {
      ctx.fillStyle = item.accent;
      ctx.font = `900 18px ${fontSans}`;
      ctx.textAlign = "left";
      ctx.fillText(fitText(ctx, item.value, cw - 18), cx + 10, cy + 43);
    }
  });

  // Right-hand URL Watermark Pill
  const tagX = barX + barW - urlTagW - 14;
  const tagY = barY + 16;
  const tagH = barH - 32;
  drawToonBox(ctx, tagX, tagY, urlTagW, tagH, 14, "#0f172a", "#1e293b", 2, 0);

  ctx.fillStyle = "#38bdf8";
  ctx.font = `800 11px ${fontSans}`;
  ctx.textAlign = "center";
  ctx.fillText(
    isZh ? "立即免費遊玩" : "PLAY FREE IN 3D",
    tagX + urlTagW / 2,
    tagY + 18,
  );
  ctx.fillStyle = "#fde047";
  ctx.font = `900 14px ${fontSans}`;
  ctx.fillText(SHARE_SITE_TAG, tagX + urlTagW / 2, tagY + 38);

  return canvas.toDataURL("image/png");
}

/**
 * Generates punchy EN / 繁體中文 social media caption text with tower stats & hashtags.
 */
export function buildSocialShareText(opts: SocialShareTextOptions): string {
  const isZh = opts.language === "zh";
  const name =
    opts.towerName.trim() || (isZh ? "我的天空卡通大樓" : "My SkyToon Tower");
  const starsStr = `${opts.stars}★${opts.towerRating ? (isZh ? " 👑 摩天傳奇" : " 👑 TOWER") : ""}`;
  const netPrefix = opts.netCashflow >= 0 ? "+" : "";
  const netText = `${netPrefix}${formatMoney(opts.netCashflow)}`;

  if (isZh) {
    return `🏙️ 來看看我在《天空卡通大樓》打造的「${name}」！（${starsStr}）\n📐 ${opts.floorsBuilt} 層樓 · ${opts.plotCols}×${opts.plotRows} 基地｜👥 ${opts.population} 人流｜⚡ 效率 ${opts.efficiencyGrade} 級｜💰 ${netText}/日\n👉 ${SHARE_SITE_URL} #SkyToonTower #SimTower`;
  }
  return `🏙️ Check out "${name}" in SkyToon Tower! (${starsStr})\n📐 ${opts.floorsBuilt} Floors · ${opts.plotCols}×${opts.plotRows} Complex | 👥 ${opts.population} Pop | ⚡ Grade ${opts.efficiencyGrade} | 💰 ${netText}/day\n👉 ${SHARE_SITE_URL} #SkyToonTower #SimTower`;
}

/**
 * Converts a PNG data URL into a Blob for Clipboard API / Web Share API.
 */
export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

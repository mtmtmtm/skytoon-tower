"use client";

import { useEffect, useRef } from "react";
import {
  ArrowUpDown,
  Building2,
  Camera,
  Crown,
  Keyboard,
  Layers,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { t } from "@/game/i18n";
import { useGameStore } from "@/store/useGameStore";

export function HelpModal() {
  const showHelp = useGameStore((s) => s.showHelp);
  const language = useGameStore((s) => s.language);
  const setShowHelp = useGameStore((s) => s.setShowHelp);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showHelp) return;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowHelp(false);
      }
      if (e.key === "Tab") {
        const buttons = dialogRef.current?.querySelectorAll<HTMLButtonElement>("button");
        if (!buttons?.length) return;
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, [showHelp, setShowHelp]);

  if (!showHelp) return null;

  const shortcuts = [
    { keyLabel: "M", desc: language === "zh" ? "大樓管理、交通與挑戰" : "Manage tenants, transport and challenges" },
    { keyLabel: t(language, "keyQE"), desc: t(language, "keyQEDesc") },
    { keyLabel: t(language, "keyC"), desc: t(language, "keyCDesc") },
    { keyLabel: t(language, "keySpace"), desc: t(language, "keySpaceDesc") },
    { keyLabel: t(language, "keyNumbers"), desc: t(language, "keyNumbersDesc") },
    { keyLabel: t(language, "keyH"), desc: t(language, "keyHDesc") },
    { keyLabel: t(language, "keyT"), desc: t(language, "keyTDesc") },
    { keyLabel: t(language, "keyR"), desc: t(language, "keyRDesc") },
    { keyLabel: t(language, "keyEsc"), desc: t(language, "keyEscDesc") },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4"
      onClick={() => setShowHelp(false)}
    >
      <div
        role="dialog"
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="help-title"
        className="toon-panel animate-studio-in bg-white/88 backdrop-blur-2xl border border-white/60 ring-1 ring-slate-900/10 rounded-3xl w-full max-w-2xl max-h-[86vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Subtle Frosted Gradient Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-amber-100/80 via-sky-50/80 to-indigo-100/80 border-b border-slate-900/8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/90 border border-slate-900/10 flex items-center justify-center shadow-sm">
              <Sparkles className="w-5 h-5 text-amber-500" />
            </div>
            <div>
              <h2 id="help-title" className="font-extrabold text-lg text-slate-900 leading-tight">
                {t(language, "helpTitle")}
              </h2>
              <p className="text-xs font-medium text-slate-600 mt-0.5">
                {t(language, "helpSubtitle")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowHelp(false)}
            aria-label={t(language, "close")}
            className="toon-btn rounded-xl p-1.5 bg-white/80 hover:bg-white border border-slate-900/10 text-slate-600 hover:text-slate-950 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 space-y-3.5 overflow-y-auto text-xs text-slate-800">
          <section className="bg-indigo-50/60 border border-indigo-500/18 rounded-2xl p-4 space-y-1.5">
            <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600" />
              {t(language, "helpFloorplateTitle")}
            </h3>
            <ul className="list-disc pl-5 space-y-1 font-medium text-slate-700 leading-relaxed">
              <li>{t(language, "helpFloorplate1")}</li>
              <li>{t(language, "helpFloorplate2")}</li>
              <li>{t(language, "helpFloorplate3")}</li>
              <li>{t(language, "helpFloorplate4")}</li>
            </ul>
          </section>

          {/* Camera Controls */}
          <section className="bg-sky-50/60 border border-sky-500/18 rounded-2xl p-4 space-y-1.5">
            <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
              <Camera className="w-4 h-4 text-sky-600" />
              {t(language, "helpCameraTitle")}
            </h3>
            <ul className="list-disc pl-5 space-y-1 font-medium text-slate-700 leading-relaxed">
              <li>{t(language, "helpCameraOrbit")}</li>
              <li>{t(language, "helpCameraPan")}</li>
              <li>{t(language, "helpCameraZoom")}</li>
              <li>{t(language, "helpCameraPresets")}</li>
            </ul>
          </section>

          {/* Building Ecosystem */}
          <section className="bg-amber-50/60 border border-amber-500/20 rounded-2xl p-4 space-y-1.5">
            <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-amber-600" />
              {t(language, "helpEcosystemTitle")}
            </h3>
            <ul className="list-disc pl-5 space-y-1 font-medium text-slate-700 leading-relaxed">
              <li>{t(language, "helpEcoCarpark")}</li>
              <li>{t(language, "helpEcoMall")}</li>
              <li>{t(language, "helpEcoOffice")}</li>
              <li>{t(language, "helpEcoCondo")}</li>
              <li>{t(language, "helpEcoTransit")}</li>
            </ul>
          </section>

          {/* Star-Unlocked Iconic Facilities */}
          <section className="bg-violet-50/60 border border-violet-500/18 rounded-2xl p-4 space-y-1.5">
            <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
              <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
              {t(language, "helpStarFacilitiesTitle")}
            </h3>
            <ul className="list-disc pl-5 space-y-1 font-medium text-slate-700 leading-relaxed">
              <li>{t(language, "helpEcoSecurity")}</li>
              <li>{t(language, "helpEcoHotel")}</li>
              <li>{t(language, "helpEcoCinema")}</li>
              <li>{t(language, "helpEcoHelipad")}</li>
            </ul>
          </section>

          {/* VIP Inspections, Commuter Inspector & Multi-Slot Saves */}
          <section className="bg-yellow-50/65 border border-amber-500/20 rounded-2xl p-4 space-y-1.5">
            <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
              <Crown className="w-4 h-4 text-amber-600" />
              {t(language, "helpVipSavesTitle")}
            </h3>
            <ul className="list-disc pl-5 space-y-1 font-medium text-slate-700 leading-relaxed">
              <li>{t(language, "helpVipTip1")}</li>
              <li>{t(language, "helpVipTip2")}</li>
              <li>{t(language, "helpVipTip3")}</li>
            </ul>
          </section>

          {/* Lift Dispatch & Traffic Tips */}
          <section className="bg-emerald-50/60 border border-emerald-500/18 rounded-2xl p-4 space-y-1.5">
            <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
              <ArrowUpDown className="w-4 h-4 text-emerald-600" />
              {t(language, "helpTrafficTitle")}
            </h3>
            <ul className="list-disc pl-5 space-y-1 font-medium text-slate-700 leading-relaxed">
              <li>{t(language, "helpTrafficTip1")}</li>
              <li>{t(language, "helpTrafficTip2")}</li>
              <li>{t(language, "helpTrafficTip3")}</li>
            </ul>
          </section>

          {/* Keyboard Shortcuts */}
          <section className="bg-white/75 border border-slate-900/8 rounded-2xl p-4 space-y-2.5">
            <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-indigo-600" />
              {t(language, "helpShortcutsTitle")}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {shortcuts.map((sc) => (
                <div
                  key={sc.keyLabel}
                  className="flex items-center gap-2.5 bg-slate-900/[0.03] border border-slate-900/8 rounded-xl px-2.5 py-2"
                >
                  <kbd className="px-2 py-0.5 rounded-lg bg-slate-900 text-white font-bold text-[10.5px] shrink-0 shadow-xs">
                    {sc.keyLabel}
                  </kbd>
                  <span className="font-semibold text-slate-700 leading-snug">{sc.desc}</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-900/8 bg-white/60 flex justify-end">
          <button
            type="button"
            onClick={() => setShowHelp(false)}
            className="toon-btn rounded-xl px-5 py-2 bg-gradient-to-b from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white font-bold text-sm shadow-sm shadow-indigo-500/25 cursor-pointer"
          >
            {t(language, "gotIt")}
          </button>
        </div>
      </div>
    </div>
  );
}

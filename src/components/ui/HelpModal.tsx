"use client";

import { useEffect, useRef } from "react";
import {
  ArrowUpDown,
  Building2,
  Camera,
  Crown,
  Keyboard,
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
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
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
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => setShowHelp(false)}
    >
      <div
        role="dialog"
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="help-title"
        className="toon-panel bg-[#fffdf7] rounded-3xl w-full max-w-2xl max-h-[86vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-amber-300 via-yellow-300 to-sky-300 border-b-2 border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-white border-2 border-slate-800 flex items-center justify-center shadow-[0_2px_0_#1e293b]">
              <Sparkles className="w-5 h-5 text-amber-500" />
            </div>
            <div>
              <h2 id="help-title" className="font-extrabold text-lg text-slate-950 leading-tight">
                {t(language, "helpTitle")}
              </h2>
              <p className="text-xs font-bold text-slate-800/80">
                {t(language, "helpSubtitle")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowHelp(false)}
            aria-label={t(language, "close")}
            className="toon-btn rounded-xl p-1.5 bg-white text-slate-900 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs text-slate-800">
          <section className="bg-indigo-50 border-2 border-slate-800 rounded-2xl p-3.5 space-y-1.5">
            <h3 className="font-extrabold text-sm text-slate-950">{t(language, "helpFloorplateTitle")}</h3>
            <ul className="list-disc pl-5 space-y-1 font-semibold text-slate-700 leading-snug">
              <li>{t(language, "helpFloorplate1")}</li>
              <li>{t(language, "helpFloorplate2")}</li>
              <li>{t(language, "helpFloorplate3")}</li>
              <li>{t(language, "helpFloorplate4")}</li>
            </ul>
          </section>
          {/* Camera Controls */}
          <section className="bg-sky-50 border-2 border-slate-800 rounded-2xl p-3.5 space-y-1.5">
            <h3 className="font-extrabold text-sm text-slate-950 flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-sky-600" />
              {t(language, "helpCameraTitle")}
            </h3>
            <ul className="list-disc pl-5 space-y-1 font-semibold text-slate-700 leading-snug">
              <li>{t(language, "helpCameraOrbit")}</li>
              <li>{t(language, "helpCameraPan")}</li>
              <li>{t(language, "helpCameraZoom")}</li>
              <li>{t(language, "helpCameraPresets")}</li>
            </ul>
          </section>

          {/* Building Ecosystem */}
          <section className="bg-amber-50 border-2 border-slate-800 rounded-2xl p-3.5 space-y-1.5">
            <h3 className="font-extrabold text-sm text-slate-950 flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-amber-600" />
              {t(language, "helpEcosystemTitle")}
            </h3>
            <ul className="list-disc pl-5 space-y-1 font-semibold text-slate-700 leading-snug">
              <li>{t(language, "helpEcoCarpark")}</li>
              <li>{t(language, "helpEcoMall")}</li>
              <li>{t(language, "helpEcoOffice")}</li>
              <li>{t(language, "helpEcoCondo")}</li>
              <li>{t(language, "helpEcoTransit")}</li>
            </ul>
          </section>

          {/* Star-Unlocked Iconic Facilities */}
          <section className="bg-violet-50 border-2 border-slate-800 rounded-2xl p-3.5 space-y-1.5">
            <h3 className="font-extrabold text-sm text-slate-950 flex items-center gap-1.5">
              <Star className="w-4 h-4 fill-amber-400 text-slate-800" />
              {t(language, "helpStarFacilitiesTitle")}
            </h3>
            <ul className="list-disc pl-5 space-y-1 font-semibold text-slate-700 leading-snug">
              <li>{t(language, "helpEcoSecurity")}</li>
              <li>{t(language, "helpEcoHotel")}</li>
              <li>{t(language, "helpEcoCinema")}</li>
              <li>{t(language, "helpEcoHelipad")}</li>
            </ul>
          </section>

          {/* VIP Inspections, Commuter Inspector & Multi-Slot Saves */}
          <section className="bg-yellow-50 border-2 border-slate-800 rounded-2xl p-3.5 space-y-1.5">
            <h3 className="font-extrabold text-sm text-slate-950 flex items-center gap-1.5">
              <Crown className="w-4 h-4 text-amber-600" />
              {t(language, "helpVipSavesTitle")}
            </h3>
            <ul className="list-disc pl-5 space-y-1 font-semibold text-slate-700 leading-snug">
              <li>{t(language, "helpVipTip1")}</li>
              <li>{t(language, "helpVipTip2")}</li>
              <li>{t(language, "helpVipTip3")}</li>
            </ul>
          </section>

          {/* Lift Dispatch & Traffic Tips */}
          <section className="bg-emerald-50 border-2 border-slate-800 rounded-2xl p-3.5 space-y-1.5">
            <h3 className="font-extrabold text-sm text-slate-950 flex items-center gap-1.5">
              <ArrowUpDown className="w-4 h-4 text-emerald-600" />
              {t(language, "helpTrafficTitle")}
            </h3>
            <ul className="list-disc pl-5 space-y-1 font-semibold text-slate-700 leading-snug">
              <li>{t(language, "helpTrafficTip1")}</li>
              <li>{t(language, "helpTrafficTip2")}</li>
              <li>{t(language, "helpTrafficTip3")}</li>
            </ul>
          </section>

          {/* Keyboard Shortcuts */}
          <section className="bg-white border-2 border-slate-800 rounded-2xl p-3.5 space-y-2">
            <h3 className="font-extrabold text-sm text-slate-950 flex items-center gap-1.5">
              <Keyboard className="w-4 h-4 text-indigo-600" />
              {t(language, "helpShortcutsTitle")}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {shortcuts.map((sc) => (
                <div
                  key={sc.keyLabel}
                  className="flex items-center gap-2 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5"
                >
                  <kbd className="px-2 py-0.5 rounded-lg bg-slate-800 text-white font-extrabold text-[11px] shrink-0">
                    {sc.keyLabel}
                  </kbd>
                  <span className="font-bold text-slate-700">{sc.desc}</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t-2 border-slate-800 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={() => setShowHelp(false)}
            className="toon-btn rounded-xl px-5 py-2 bg-amber-300 hover:bg-amber-400 text-slate-950 font-extrabold text-sm"
          >
            {t(language, "gotIt")}
          </button>
        </div>
      </div>
    </div>
  );
}

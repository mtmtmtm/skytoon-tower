"use client";

import { useState } from "react";
import { getAudioMix, setAudioLevel, type AudioChannel } from "@/game/audio";
import { t } from "@/game/i18n";
import { useGameStore } from "@/store/useGameStore";

const channels = ["master", "music", "ambience", "effects"] as const;

export function AudioMixer() {
  const language = useGameStore((s) => s.language);
  const masterVolume = useGameStore((s) => s.masterVolume);
  const setMasterVolume = useGameStore((s) => s.setMasterVolume);
  const ambientEnabled = useGameStore((s) => s.ambientEnabled);
  const toggleAmbient = useGameStore((s) => s.toggleAmbient);
  const [levels, setLevels] = useState(getAudioMix);
  const labels = {
    master: t(language, "masterVolumeLabel"),
    music: language === "zh" ? "背景音樂" : "Music",
    ambience: language === "zh" ? "環境聲" : "Ambience",
    effects: language === "zh" ? "遊戲音效" : "Effects",
  };

  function change(channel: AudioChannel | "master", value: number) {
    if (channel === "master") return setMasterVolume(value);
    setAudioLevel(channel, value);
    setLevels(getAudioMix());
    if (channel === "ambience" && value > 0 && !ambientEnabled) toggleAmbient();
  }

  return (
    <div className="space-y-1.5 text-slate-800">
      {channels.map((channel) => {
        const level = channel === "master" ? masterVolume : levels[channel];
        const percent = Math.round(level * 100);
        return (
          <label key={channel} className="flex flex-wrap items-center justify-between text-[11px] font-bold">
            <span>{labels[channel]}</span>
            <span className="font-extrabold tabular-nums">{percent}%</span>
            <input
              type="range"
              min={0}
              max={100}
              value={percent}
              aria-label={labels[channel]}
              onChange={(e) => change(channel, Number(e.target.value) / 100)}
              className="w-full h-5 accent-indigo-600 cursor-pointer touch-pan-y"
            />
          </label>
        );
      })}
      <button
        type="button"
        onClick={toggleAmbient}
        aria-pressed={ambientEnabled}
        className={`toon-btn w-full rounded-xl px-2.5 py-1.5 flex items-center justify-between text-[11px] font-extrabold ${
          ambientEnabled ? "bg-sky-200 text-slate-950" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
        }`}
      >
        {t(language, "ambientHumLabel")}
        <span className="px-1.5 py-0.5 rounded-md bg-slate-900 text-white text-[9px] font-black">
          {ambientEnabled ? "ON" : "OFF"}
        </span>
      </button>
    </div>
  );
}

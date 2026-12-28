import React, { useEffect, useState } from 'react';
import {
  Check,
  Map as MapIcon,
  Minus,
  Palette,
  Plus,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Wrench,
  X,
} from 'lucide-react';
import {
  computeEffectiveStats,
  DEFAULT_UPGRADES,
  getUpgradePointsUsed,
  MAP_OPTIONS,
  MAX_STAT_UPGRADE,
  MAX_UPGRADE_POINTS,
  TANK_LOADOUTS,
  TANK_PAINTS,
  type MapId,
  type TankLoadoutId,
  type TankPaintId,
  type TankUpgrades,
} from '../ironjaw/types';
import { getVehicleEntry, getVehicleIdForLoadout } from '../assets/vehicleCatalogue';

export type CustomizeTab = 'upgrade' | 'garage' | 'loadout';

interface CustomizeModalProps {
  open: boolean;
  initialTab?: CustomizeTab;
  playerName: string;
  loadoutId: TankLoadoutId;
  paintId: TankPaintId;
  mapId: MapId;
  upgrades: TankUpgrades;
  onNameChange: (name: string) => void;
  onLoadoutChange: (id: TankLoadoutId) => void;
  onPaintChange: (id: TankPaintId) => void;
  onMapChange: (id: MapId) => void;
  onUpgradesChange: (next: TankUpgrades) => void;
  onClose: () => void;
}

const STAT_META: Array<{
  key: keyof TankUpgrades;
  label: string;
  bonusText: string;
}> = [
  { key: 'armor', label: 'Armor', bonusText: '+6% HP / pt' },
  { key: 'speed', label: 'Speed', bonusText: '+4.5% SPD / pt' },
  { key: 'damage', label: 'Damage', bonusText: '+5% DMG / pt' },
  { key: 'reload', label: 'Reload', bonusText: '-4.5% time / pt' },
];

export const CustomizeModal: React.FC<CustomizeModalProps> = ({
  open,
  initialTab = 'upgrade',
  playerName,
  loadoutId,
  paintId,
  mapId,
  upgrades,
  onNameChange,
  onLoadoutChange,
  onPaintChange,
  onMapChange,
  onUpgradesChange,
  onClose,
}) => {
  const [tab, setTab] = useState<CustomizeTab>(initialTab);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  if (!open) return null;

  const activePaint = TANK_PAINTS.find((p) => p.id === paintId) || TANK_PAINTS[0];
  const activeLoadout = TANK_LOADOUTS.find((l) => l.id === loadoutId) || TANK_LOADOUTS[0];
  const effective = computeEffectiveStats(activeLoadout, upgrades);
  const usedPoints = getUpgradePointsUsed(upgrades);
  const remaining = MAX_UPGRADE_POINTS - usedPoints;

  const adjustStat = (key: keyof TankUpgrades, delta: -1 | 1) => {
    const cur = upgrades[key];
    if (delta === -1 && cur <= 0) return;
    if (delta === 1 && (cur >= MAX_STAT_UPGRADE || remaining <= 0)) return;
    onUpgradesChange({ ...upgrades, [key]: cur + delta });
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#090e14]/78 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-2xl max-h-full flex-col overflow-hidden rounded-xl border border-[#425466] bg-[#16202a] text-[#f1f5f9] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#344555] bg-[#121a22] px-4 sm:px-5 py-2 [@media(min-height:481px)]:py-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Wrench className="h-5 w-5 text-[#f5b82e] shrink-0" />
            <h2 className="font-display text-2xl font-extrabold uppercase tracking-wide truncate">
              Customize
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close customization menu"
            className="rounded-lg p-2 text-[#9fb0c2] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="grid grid-cols-3 border-b border-[#344555] bg-[#141d26] shrink-0">
          {(
            [
              { id: 'upgrade', label: 'Tank Upgrade', icon: SlidersHorizontal },
              { id: 'garage', label: 'Garage', icon: Palette },
              { id: 'loadout', label: 'Loadout', icon: Shield },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative flex items-center justify-center gap-1.5 py-2.5 text-xs font-extrabold uppercase tracking-wider cursor-pointer transition-colors ${
                  active ? 'text-[#f5b82e] bg-[#1d2a38]' : 'text-[#9cb0c4] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#f5b82e]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 [@media(min-height:481px)]:p-5 space-y-3.5 [@media(min-height:481px)]:space-y-4">
          {tab === 'upgrade' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#344555] bg-[#1d2834] px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-extrabold uppercase tracking-wider text-white">
                    Free Balanced Allocation · {activeLoadout.name}
                  </div>
                  <div className="text-[11px] text-[#9fb0c2]">
                    No coins or XP — split {MAX_UPGRADE_POINTS} fair points (max {MAX_STAT_UPGRADE} per stat)
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-md border px-2.5 py-1 text-xs font-black uppercase tabular-nums ${
                      remaining > 0
                        ? 'border-[#f5b82e] bg-[#302612] text-[#f5b82e]'
                        : 'border-emerald-400/50 bg-emerald-950/50 text-emerald-300'
                    }`}
                  >
                    {remaining} pts left
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpgradesChange({ ...DEFAULT_UPGRADES })}
                    title="Reset to balanced (2/2/2/2)"
                    className="inline-flex items-center gap-1 rounded-md border border-[#425466] bg-[#243240] px-2.5 py-1 text-[10px] font-bold uppercase text-[#dce6ef] hover:border-[#f5b82e] cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {STAT_META.map((stat) => {
                  const val = upgrades[stat.key];
                  const baseVal =
                    stat.key === 'armor'
                      ? `${activeLoadout.maxHp} HP`
                      : stat.key === 'speed'
                        ? `${Math.round(activeLoadout.speed * 3.1)}`
                        : stat.key === 'damage'
                          ? `${activeLoadout.damage}`
                          : `${activeLoadout.reloadSeconds.toFixed(2)}s`;
                  const effVal =
                    stat.key === 'armor'
                      ? `${effective.maxHp} HP`
                      : stat.key === 'speed'
                        ? `${Math.round(effective.speed * 3.1)}`
                        : stat.key === 'damage'
                          ? `${effective.damage}`
                          : `${effective.reloadSeconds.toFixed(2)}s`;

                  return (
                    <div
                      key={stat.key}
                      className="rounded-lg border border-[#344555] bg-[#1a242f] p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="font-display text-lg font-extrabold uppercase tracking-wide text-white leading-none">
                            {stat.label}
                          </div>
                          <div className="mt-0.5 text-[10px] font-semibold text-[#94a8bc]">
                            {stat.bonusText}
                          </div>
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="text-xs font-black text-[#f5b82e]">{effVal}</div>
                          <div className="text-[10px] text-[#7f93a6]">Base {baseVal}</div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={val <= 0}
                          onClick={() => adjustStat(stat.key, -1)}
                          aria-label={`Decrease ${stat.label}`}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#425466] bg-[#243240] text-white hover:border-[#f5b82e] disabled:opacity-35 cursor-pointer"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <div className="grid flex-1 grid-cols-4 gap-1.5">
                          {[0, 1, 2, 3].map((slot) => (
                            <div
                              key={slot}
                              className={`h-3 rounded-sm border ${
                                slot < val
                                  ? 'border-[#fbbf24] bg-[#f5b82e]'
                                  : 'border-[#3b4d5f] bg-[#111922]'
                              }`}
                            />
                          ))}
                        </div>
                        <button
                          type="button"
                          disabled={val >= MAX_STAT_UPGRADE || remaining <= 0}
                          onClick={() => adjustStat(stat.key, 1)}
                          aria-label={`Increase ${stat.label}`}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#f5b82e]/70 bg-[#2d2412] text-[#f5b82e] hover:bg-[#f5b82e] hover:text-[#111922] disabled:opacity-35 cursor-pointer"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {tab === 'garage' && (
            <>
              {/* Paint Colours */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#b0c0d0]">
                  <span className="flex items-center gap-1.5">
                    <Palette className="h-3.5 w-3.5 text-[#f5b82e]" />
                    Tank Paint
                  </span>
                  <span className="text-[#f5b82e]">{activePaint.name}</span>
                </div>
                <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                  {TANK_PAINTS.map((p) => {
                    const selected = p.id === paintId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onPaintChange(p.id)}
                        title={p.name}
                        aria-label={p.name}
                        className={`h-10 rounded-md border-2 transition-transform cursor-pointer ${
                          selected
                            ? 'scale-105 border-[#f5b82e] ring-2 ring-[#f5b82e]/45'
                            : 'border-white/20 hover:border-white/60'
                        }`}
                        style={{ backgroundColor: p.hullColor }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Battlefield Map */}
              <div className="space-y-2 pt-2">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#b0c0d0]">
                  <MapIcon className="h-3.5 w-3.5 text-[#f5b82e]" />
                  <span>Battlefield Map</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {MAP_OPTIONS.map((m) => {
                    const active = mapId === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onMapChange(m.id)}
                        className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#f5b82e] bg-[#2a2314] text-white'
                            : 'border-[#344555] bg-[#1a242f] text-[#d3dde7] hover:border-[#5a7187]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-lg font-extrabold uppercase leading-none">
                            {m.name}
                          </span>
                          {active && <Check className="h-4 w-4 text-[#f5b82e] shrink-0" />}
                        </div>
                        <div className="mt-1 text-[11px] font-medium text-[#9cb0c4]">{m.tagline}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {tab === 'loadout' && (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor="tr-customize-name"
                  className="block text-xs font-bold uppercase tracking-wider text-[#b0c0d0]"
                >
                  Commander Callsign
                </label>
                <input
                  id="tr-customize-name"
                  type="text"
                  maxLength={24}
                  value={playerName}
                  onChange={(e) => onNameChange(e.target.value)}
                  placeholder="Ranger"
                  className="w-full rounded-lg border border-[#425466] bg-[#111922] px-3.5 py-2.5 text-sm font-bold text-white placeholder:text-[#6f8295] focus:border-[#f5b82e] focus:outline-none"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#b0c0d0]">
                  <span className="flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5 text-[#f5b82e]" />
                    Tank Chassis
                  </span>
                  <span className="text-[#f5b82e]">{activeLoadout.role}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {TANK_LOADOUTS.map((l) => {
                    const active = l.id === loadoutId;
                    const st = computeEffectiveStats(l, upgrades);
                    const modelLabel = getVehicleEntry(getVehicleIdForLoadout(l.id))?.spec.displayName ?? l.name;
                    return (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => onLoadoutChange(l.id)}
                        className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                          active
                            ? 'border-[#f5b82e] bg-[#2a2314]'
                            : 'border-[#344555] bg-[#1a242f] hover:border-[#5a7187]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-lg font-extrabold tracking-wide text-white">
                            {l.name}
                          </span>
                          <span
                            className="h-3.5 w-3.5 rounded-sm border border-black/40 shrink-0"
                            style={{ backgroundColor: active ? activePaint.hullColor : l.hullColor }}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wide text-[#9cb0c4]">
                          <span>{l.role}</span>
                          <span className="rounded bg-[#0f1720] px-1.5 py-0.5 text-[9px] font-bold text-[#f5b82e]">
                            {modelLabel}
                          </span>
                        </div>
                        <div className="mt-2 grid grid-cols-3 gap-1 text-[11px] tabular-nums text-[#e2e8f0]">
                          <div>
                            <span className="block text-[9px] uppercase text-[#889bb0]">HP</span>
                            {st.maxHp}
                          </div>
                          <div>
                            <span className="block text-[9px] uppercase text-[#889bb0]">DMG</span>
                            {st.damage}
                          </div>
                          <div>
                            <span className="block text-[9px] uppercase text-[#889bb0]">SPD</span>
                            {Math.round(st.speed * 3.1)}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#9cb0c4]">
                  All 6 armored models (AVC Mk1, AVC Mk2, AV Mk1, AV Mk2, Tank Destroyer &amp; AA Mobile) are active in the lobby and battles.
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-[#344555] bg-[#121a22] px-4 sm:px-5 py-2 [@media(min-height:481px)]:py-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#f5b82e] px-6 py-2 font-display text-lg font-extrabold uppercase tracking-wider text-[#111922] hover:bg-[#fbbf24] transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

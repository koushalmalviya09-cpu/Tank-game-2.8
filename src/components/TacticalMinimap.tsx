import React, { useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import type { MapId, MatchMode, MinimapPoint, TeamId } from '../ironjaw/types';

interface TacticalMinimapProps {
  mapId: MapId;
  matchMode: MatchMode;
  selfTeam: TeamId | null;
  points: MinimapPoint[];
}

// Convert world coords on a ±half map into SVG 0..100 coordinates
const toMapPct = (val: number, half: number): number => (val / half * 0.5 + 0.5) * 100;
const toMapSize = (size: number, half: number): number => (size / (half * 2)) * 100;

// Exact Desert container positions matching map.ts containerSpecs
const DESERT_CONTAINERS: Array<[number, number, number, number]> = [
  [-26, -24, 14, 4.2],
  [26, 24, 14, 4.2],
  [-26, 26, 4.2, 14],
  [26, -26, 4.2, 14],
  [0, -48, 13, 4.0],
  [0, 48, 13, 4.0],
  [-50, 0, 4.0, 13],
  [50, 0, 4.0, 13],
  [-58, -42, 16, 4.2],
  [-58, -58, 16, 4.2],
  [-44, -68, 4.2, 14],
  [-56, 44, 16, 4.2],
  [-44, 64, 4.2, 15],
  [-64, 62, 14, 4.2],
  [56, 44, 16, 4.2],
  [66, 62, 4.2, 14],
  [56, -42, 16, 4.2],
  [44, -66, 4.2, 14],
];

const DESERT_PALMS: Array<[number, number]> = [
  [-106, -82], [-96, -98], [-64, -104], [66, -104], [98, -96], [108, -74],
  [-106, 82], [-96, 98], [-62, 106], [62, 106], [96, 96], [108, 76],
  [-74, -73], [74, 73], [-74, 73], [74, -73], [-106, -26], [106, 26],
];

// Exact Alpine Quonset barracks & containers matching map.ts
const ALPINE_QUONSETS: Array<[number, number, string]> = [
  [-38, -56, '#38bdf8'],
  [38, -76, '#38bdf8'],
  [38, 56, '#fb7185'],
  [-38, 76, '#fb7185'],
];

const ALPINE_CONTAINERS: Array<[number, number, number, number]> = [
  [-28, -28, 12, 4.2],
  [28, 28, 12, 4.2],
  [-76, -26, 4.2, 13],
  [76, 26, 4.2, 13],
  [-76, 28, 4.2, 12],
  [76, -28, 4.2, 12],
  [-16, -42, 11, 3.8],
  [16, 42, 11, 3.8],
  [18, -56, 3.8, 11],
  [-18, 56, 3.8, 11],
  [-88, -46, 10, 3.8],
  [88, 46, 10, 3.8],
];

const ALPINE_TREES: Array<[number, number]> = [
  [-102, -62], [-104, -36], [-92, -98], [-52, -104], [26, -104], [76, -104], [102, -74],
  [-102, 62], [-104, 36], [-92, 98], [-52, 104], [26, 104], [76, 104], [102, 74],
  [-82, -18], [82, -18], [-82, 18], [82, 18],
];

export const TacticalMinimap: React.FC<TacticalMinimapProps> = ({
  mapId,
  matchMode,
  selfTeam,
  points,
}) => {
  const [expanded, setExpanded] = useState(false);

  const bgClass =
    mapId === 'valley'
      ? 'bg-[#1a261c]/92 border-[#8aa386]/35'
      : mapId === 'alpine'
        ? 'bg-[#142532]/92 border-[#9ad8ef]/35'
        : 'bg-[#1a1612]/90 border-[#d6b384]/35';

  const allyFill = matchMode === 'team' && selfTeam === 'red' ? '#fb7185' : '#38bdf8';
  const enemyFill = matchMode === 'team' && selfTeam === 'red' ? '#38bdf8' : '#ef4444';

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setExpanded((v) => !v);
      }}
      aria-label={expanded ? 'Shrink minimap' : 'Expand minimap'}
      title={expanded ? 'Tap to shrink radar' : 'Tap to expand radar'}
      className={`pointer-events-auto relative rounded-lg border overflow-hidden shadow-[0_6px_18px_rgba(0,0,0,0.5)] transition-all duration-150 cursor-pointer ${bgClass} ${
        expanded
          ? 'w-36 h-36 [@media(min-height:481px)]:w-44 [@media(min-height:481px)]:h-44 sm:w-48 sm:h-48'
          : 'w-[68px] h-[68px] [@media(min-height:481px)]:w-[86px] [@media(min-height:481px)]:h-[86px] sm:w-[100px] sm:h-[100px]'
      }`}
    >
      <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" aria-hidden="true">
        {/* Subtle tactical quadrant grid */}
        <line x1="25" y1="0" x2="25" y2="100" stroke="#ffffff" strokeOpacity="0.06" strokeWidth="0.6" />
        <line x1="75" y1="0" x2="75" y2="100" stroke="#ffffff" strokeOpacity="0.06" strokeWidth="0.6" />
        <line x1="0" y1="25" x2="100" y2="25" stroke="#ffffff" strokeOpacity="0.06" strokeWidth="0.6" />
        <line x1="0" y1="75" x2="100" y2="75" stroke="#ffffff" strokeOpacity="0.06" strokeWidth="0.6" />

        {mapId === 'valley' ? (
          <>
            {/* Soft highland woodland patches */}
            <circle cx="16" cy="18" r="9" fill="#2d4c2f" opacity="0.55" />
            <circle cx="84" cy="18" r="9" fill="#2d4c2f" opacity="0.55" />
            <circle cx="16" cy="84" r="9" fill="#2d4c2f" opacity="0.55" />
            <circle cx="84" cy="84" r="9" fill="#2d4c2f" opacity="0.55" />
            {/* Outer Beltway Loop (±460 on ±600) */}
            <rect x="11.7" y="11.7" width="76.6" height="76.6" fill="none" stroke="#667563" strokeWidth="2.4" />
            {/* Cross Expressways & District Boulevards */}
            <line x1="50" y1="0" x2="50" y2="100" stroke="#7c877c" strokeWidth="3.2" />
            <line x1="0" y1="50" x2="100" y2="50" stroke="#7c877c" strokeWidth="3.2" />
            <line x1="28.3" y1="11.7" x2="28.3" y2="88.3" stroke="#5d6b5b" strokeWidth="1.6" />
            <line x1="71.7" y1="11.7" x2="71.7" y2="88.3" stroke="#5d6b5b" strokeWidth="1.6" />
            <line x1="11.7" y1="73.7" x2="88.3" y2="73.7" stroke="#5d6b5b" strokeWidth="1.6" />
            <line x1="11.7" y1="20.8" x2="88.3" y2="20.8" stroke="#5d6b5b" strokeWidth="1.2" />
            {/* Highland River (z=115) */}
            <rect x="0" y="57.9" width="100" height="3.4" fill="#2a86ab" />
            {/* 3 Tank Bridges */}
            <rect x="26.8" y="57.1" width="3.0" height="5.0" fill="#d9dedb" />
            <rect x="48.2" y="57.1" width="3.6" height="5.0" fill="#d9dedb" />
            <rect x="70.2" y="57.1" width="3.0" height="5.0" fill="#d9dedb" />
            {/* Central Citadel Plaza */}
            <circle cx="50" cy="50" r="5.6" fill="#525a58" stroke="#cbd5d1" strokeWidth="0.9" />
            {/* West Airfield Runway, Hangars & Helipad */}
            <rect x="23.5" y="24.6" width="3.8" height="23.3" fill="#3f464b" stroke="#9aa3a6" strokeWidth="0.6" />
            <rect x="18.8" y="28" width="3.2" height="6" fill="#64748b" />
            <rect x="18.8" y="37" width="3.2" height="6" fill="#64748b" />
            <circle cx="32" cy="40" r="2.3" fill="#464d52" stroke="#f59e0b" strokeWidth="0.65" />
            {/* East Refinery Compound & Silos */}
            <rect x="72.4" y="29" width="10.2" height="16" fill="#334155" opacity="0.55" rx="1" />
            <circle cx="75" cy="41.6" r="1.45" fill="#cbd5e1" />
            <circle cx="79.3" cy="41.6" r="1.45" fill="#cbd5e1" />
            <circle cx="75" cy="37" r="1.6" fill="#cbd5e1" />
            <circle cx="79.6" cy="37" r="1.45" fill="#cbd5e1" />
            <circle cx="75" cy="32.5" r="1.35" fill="#cbd5e1" />
            <circle cx="79.3" cy="32.5" r="1.65" fill="#cbd5e1" />
            {/* South Harbor Container Yards */}
            <rect x="27" y="76" width="14" height="7" fill="#9a6b3e" opacity="0.9" rx="0.6" />
            <rect x="59" y="76" width="14" height="7" fill="#4c6b8a" opacity="0.9" rx="0.6" />
          </>
        ) : mapId === 'alpine' ? (
          <>
            {/* Outer perimeter snow-pine dots */}
            {ALPINE_TREES.map(([tx, tz], i) => (
              <circle key={`at_${i}`} cx={toMapPct(tx, 120)} cy={toMapPct(tz, 120)} r="1.8" fill="#2c5c4c" opacity="0.85" />
            ))}
            {/* Plowed Snow Supply Roads */}
            <rect x={toMapPct(-9, 120)} y={toMapPct(-112, 120)} width={toMapSize(18, 120)} height={toMapSize(224, 120)} fill="#496173" />
            <rect x={toMapPct(-63.5, 120)} y={toMapPct(-90, 120)} width={toMapSize(15, 120)} height={toMapSize(180, 120)} fill="#496173" />
            <rect x={toMapPct(48.5, 120)} y={toMapPct(-90, 120)} width={toMapSize(15, 120)} height={toMapSize(180, 120)} fill="#496173" />
            <rect x={toMapPct(-88, 120)} y={toMapPct(-71, 120)} width={toMapSize(176, 120)} height={toMapSize(14, 120)} fill="#496173" />
            <rect x={toMapPct(-88, 120)} y={toMapPct(57, 120)} width={toMapSize(176, 120)} height={toMapSize(14, 120)} fill="#496173" />
            {/* Glacial Crevasse Ice River (z=0, width 24) */}
            <rect x="0" y="45" width="100" height="10" fill="#2a86ab" />
            <line x1="0" y1="45" x2="100" y2="45" stroke="#c8ecfb" strokeWidth="0.9" />
            <line x1="0" y1="55" x2="100" y2="55" stroke="#c8ecfb" strokeWidth="0.9" />
            {/* Exact 3 Steel Truss Bridges (x=-56 w=26, x=0 w=44, x=56 w=26) */}
            <rect x={toMapPct(-69, 120)} y="43" width={toMapSize(26, 120)} height="14" fill="#d97706" rx="0.5" />
            <rect x={toMapPct(-22, 120)} y="43" width={toMapSize(44, 120)} height="14" fill="#cbd5e1" rx="0.5" />
            <rect x={toMapPct(43, 120)} y="43" width={toMapSize(26, 120)} height="14" fill="#d97706" rx="0.5" />
            {/* Central Helipad Ring */}
            <circle cx="50" cy="50" r="5.8" fill="#334155" stroke="#f59e0b" strokeWidth="1" />
            {/* Twin Geodesic Polar Domes */}
            <circle cx={toMapPct(36, 120)} cy={toMapPct(-34, 120)} r="4.5" fill="#94a3b8" stroke="#38bdf8" strokeWidth="0.9" />
            <circle cx={toMapPct(-36, 120)} cy={toMapPct(34, 120)} r="4.5" fill="#94a3b8" stroke="#fbbf24" strokeWidth="0.9" />
            {/* North Blue & South Red Quonset Barracks */}
            {ALPINE_QUONSETS.map(([qx, qz, col], i) => (
              <rect
                key={`aq_${i}`}
                x={toMapPct(qx - 9, 120)}
                y={toMapPct(qz - 4.75, 120)}
                width={toMapSize(18, 120)}
                height={toMapSize(9.5, 120)}
                fill="#475569"
                stroke={col}
                strokeWidth="0.9"
                rx="0.5"
              />
            ))}
            {/* Arctic Containers */}
            {ALPINE_CONTAINERS.map(([cx, cz, sx, sz], i) => (
              <rect
                key={`ac_${i}`}
                x={toMapPct(cx - sx * 0.5, 120)}
                y={toMapPct(cz - sz * 0.5, 120)}
                width={toMapSize(sx, 120)}
                height={toMapSize(sz, 120)}
                fill="#9fb3c8"
                opacity="0.72"
              />
            ))}
          </>
        ) : (
          <>
            {/* Desert oasis palms around perimeter */}
            {DESERT_PALMS.map(([px, pz], i) => (
              <circle key={`dp_${i}`} cx={toMapPct(px, 120)} cy={toMapPct(pz, 120)} r="2.0" fill="#4f7d32" opacity="0.88" />
            ))}
            {/* Desert Outpost asphalt road network */}
            <rect x={toMapPct(-86, 120)} y={toMapPct(-86, 120)} width={toMapSize(172, 120)} height={toMapSize(172, 120)} fill="none" stroke="#5b5346" strokeWidth="5.2" />
            <rect x={toMapPct(-11, 120)} y="0" width={toMapSize(22, 120)} height="100" fill="#6b6254" />
            <rect x="0" y={toMapPct(-11, 120)} width="100" height={toMapSize(22, 120)} fill="#6b6254" />
            {/* Exact Desert Shipping Containers */}
            {DESERT_CONTAINERS.map(([cx, cz, sx, sz], i) => (
              <rect
                key={`dc_${i}`}
                x={toMapPct(cx - sx * 0.5, 120)}
                y={toMapPct(cz - sz * 0.5, 120)}
                width={toMapSize(sx, 120)}
                height={toMapSize(sz, 120)}
                fill="#a68a64"
                stroke="#2c241b"
                strokeWidth="0.45"
                opacity="0.92"
              />
            ))}
            {/* Central cross intersection marker */}
            <circle cx="50" cy="50" r="3.8" fill="none" stroke="#d6c29d" strokeWidth="0.6" strokeDasharray="1.8 1.4" opacity="0.65" />
          </>
        )}

        {/* Map boundary hairline */}
        <rect x="0.7" y="0.7" width="98.6" height="98.6" fill="none" stroke="#ffffff" strokeOpacity="0.16" strokeWidth="1" />

        {/* Dynamic crates & units (crates first, allies, enemies, self on top with aim cone) */}
        {points.map((pt, i) => {
          if (pt.kind === 'self' || pt.kind === 'ally' || pt.kind === 'enemy') return null;
          const mx = (pt.x * 0.5 + 0.5) * 100;
          const my = (pt.z * 0.5 + 0.5) * 100;
          if (pt.kind === 'repair') {
            return (
              <g key={`mc_r_${i}`} transform={`translate(${mx} ${my})`}>
                <rect x="-2.1" y="-2.1" width="4.2" height="4.2" fill="#16a34a" stroke="#0d1710" strokeWidth="0.5" rx="0.6" />
                <line x1="-1.2" y1="0" x2="1.2" y2="0" stroke="#dcfce7" strokeWidth="0.8" />
                <line x1="0" y1="-1.2" x2="0" y2="1.2" stroke="#dcfce7" strokeWidth="0.8" />
              </g>
            );
          }
          if (pt.kind === 'overcharge') {
            return (
              <polygon
                key={`mc_o_${i}`}
                points={`${mx},${my - 2.6} ${mx + 2.6},${my} ${mx},${my + 2.6} ${mx - 2.6},${my}`}
                fill="#f59e0b"
                stroke="#1c140a"
                strokeWidth="0.6"
              />
            );
          }
          return (
            <circle
              key={`mc_f_${i}`}
              cx={mx}
              cy={my}
              r="2.0"
              fill="#38bdf8"
              stroke="#0a1620"
              strokeWidth="0.6"
            />
          );
        })}

        {points.map((pt, i) => {
          if (pt.kind !== 'ally') return null;
          const mx = (pt.x * 0.5 + 0.5) * 100;
          const my = (pt.z * 0.5 + 0.5) * 100;
          return <circle key={`m_a_${i}`} cx={mx} cy={my} r="3.2" fill={allyFill} stroke="#0a121a" strokeWidth="1" />;
        })}

        {points.map((pt, i) => {
          if (pt.kind !== 'enemy') return null;
          const mx = (pt.x * 0.5 + 0.5) * 100;
          const my = (pt.z * 0.5 + 0.5) * 100;
          return <circle key={`m_e_${i}`} cx={mx} cy={my} r="3.5" fill={enemyFill} stroke="#141414" strokeWidth="1" />;
        })}

        {points.map((pt, i) => {
          if (pt.kind !== 'self') return null;
          const mx = (pt.x * 0.5 + 0.5) * 100;
          const my = (pt.z * 0.5 + 0.5) * 100;
          const deg = -((pt.yaw || 0) * 180) / Math.PI + 180;
          return (
            <g key={`m_self_${i}`} transform={`translate(${mx} ${my}) rotate(${deg})`}>
              {/* Translucent turret sight cone */}
              <polygon points="0,0 -11,-24 11,-24" fill="#fbbf24" fillOpacity="0.22" />
              <polygon points="0,-6.2 4.6,4.8 0,2.2 -4.6,4.8" fill="#fbbf24" stroke="#14181a" strokeWidth="1" />
            </g>
          );
        })}
      </svg>

      {/* Subtle North compass tick */}
      <span className="pointer-events-none absolute top-0.5 left-1/2 -translate-x-1/2 text-[8px] font-black tracking-wider text-[#f7f3ea]/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] leading-none">
        N
      </span>

      {/* Expand/shrink hint icon */}
      <span className="pointer-events-none absolute bottom-1 right-1 p-0.5 rounded bg-black/45 text-[#f7f3ea]/75">
        {expanded ? <Minimize2 className="w-2.5 h-2.5" /> : <Maximize2 className="w-2.5 h-2.5" />}
      </span>
    </button>
  );
};

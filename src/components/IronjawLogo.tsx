import React from 'react';

interface IronjawLogoProps {
  compact?: boolean;
  lobby?: boolean;
}

export const IronjawLogo: React.FC<IronjawLogoProps> = ({ compact = false, lobby = false }) => {
  return (
    <div className={`flex items-center select-none shrink-0 ${compact ? 'gap-2' : lobby ? 'gap-2 [@media(min-height:481px)]:gap-2.5' : 'gap-3.5'}`}>
      <div
        className={`relative shrink-0 overflow-hidden rounded-lg border-2 border-[#f5b82e]/80 bg-[#28aa96] shadow-[0_4px_14px_rgba(0,0,0,0.65)] ${
          compact
            ? 'w-8 h-8 [@media(min-height:481px)]:w-9 [@media(min-height:481px)]:h-9'
            : lobby
              ? 'w-8 h-8 [@media(min-height:481px)]:w-10 [@media(min-height:481px)]:h-10 sm:w-11 sm:h-11'
              : 'w-14 h-14 sm:w-16 sm:h-16'
        }`}
      >
        <img
          src="/assets/aistudio/logo-C_6f10e1e4.png"
          alt="Tank Rush! emblem"
          className="w-full h-full object-cover"
        />
      </div>
      <div className="leading-none whitespace-nowrap">
        <div
          className={`font-display font-black tracking-[0.04em] uppercase text-[#f8fafc] drop-shadow-[0_2px_8px_rgba(0,0,0,0.88)] ${
            compact
              ? 'text-lg [@media(min-height:481px)]:text-xl'
              : lobby
                ? 'text-xl [@media(min-height:481px)]:text-2xl sm:text-3xl'
                : 'text-4xl sm:text-6xl'
          }`}
        >
          TANK <span className="text-[#f5b82e]">RUSH!</span>
        </div>
        {lobby && (
          <div className="mt-0.5 hidden [@media(min-height:430px)]:block text-[9px] font-bold tracking-[0.18em] uppercase text-[#d8e1ea]/90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
            3D Armored Arena Combat
          </div>
        )}
        {!compact && !lobby && (
          <div className="mt-1 text-[10px] sm:text-xs font-semibold tracking-[0.24em] uppercase text-[#d8e1ea]/88 drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)]">
            3D Armored Arena Combat
          </div>
        )}
      </div>
    </div>
  );
};

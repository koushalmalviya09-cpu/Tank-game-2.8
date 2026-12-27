import React from 'react';
import { Activity, Bell, BellOff, Camera, Mic, Settings, SlidersHorizontal, Sun, Volume2, VolumeX, X } from 'lucide-react';
import type { CameraMode, GraphicsQuality, LightingPreset } from '../ironjaw/types';

interface SettingsModalProps {
  open: boolean;
  quality: GraphicsQuality;
  lighting: LightingPreset;
  cameraMode: CameraMode;
  muted: boolean;
  sfxVolume: number;
  invitePopupsEnabled: boolean;
  showFps: boolean;
  fps?: number;
  onQualityChange: (q: GraphicsQuality) => void;
  onLightingChange: (l: LightingPreset) => void;
  onCameraChange: (c: CameraMode) => void;
  onToggleMute: () => void;
  onSfxVolumeChange: (v: number) => void;
  onToggleInvitePopups: () => void;
  onToggleShowFps: () => void;
  onOpenVoiceTest?: () => void;
  onClose: () => void;
}

const QUALITY_OPTIONS: Array<{ id: GraphicsQuality; label: string; hint: string }> = [
  { id: 'low', label: 'Low', hint: 'No shadows, fewer props' },
  { id: 'medium', label: 'Medium', hint: 'Shadows, full textures' },
  { id: 'high', label: 'High', hint: 'Full effects & detail' },
];

const LIGHTING_OPTIONS: Array<{ id: LightingPreset; label: string; hint: string }> = [
  { id: 'golden', label: 'Golden', hint: 'Warm sunset' },
  { id: 'midday', label: 'Midday', hint: 'Bright sun' },
  { id: 'duststorm', label: 'Storm', hint: 'Heavy haze' },
];

const CAMERA_OPTIONS: Array<{ id: CameraMode; label: string; hint: string }> = [
  { id: 'chase', label: 'Chase', hint: '3D behind tank' },
  { id: 'tactical', label: '3/4 Cam', hint: 'Wide angle' },
  { id: 'overhead', label: 'Top', hint: 'Overhead view' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  quality,
  lighting,
  cameraMode,
  muted,
  sfxVolume,
  invitePopupsEnabled,
  showFps,
  fps,
  onQualityChange,
  onLightingChange,
  onCameraChange,
  onToggleMute,
  onSfxVolumeChange,
  onToggleInvitePopups,
  onToggleShowFps,
  onOpenVoiceTest,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090e14]/78 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-md max-h-full flex-col overflow-hidden rounded-xl border border-[#425466] bg-[#16202a] text-[#f1f5f9] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#344555] bg-[#121a22] px-4 sm:px-5 py-2 [@media(min-height:481px)]:py-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <Settings className="h-5 w-5 text-[#f5b82e]" />
            <h2 className="font-display text-2xl font-extrabold uppercase tracking-wide">
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-2 text-[#9fb0c2] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 [@media(min-height:481px)]:p-5 space-y-3 [@media(min-height:481px)]:space-y-4">
          {/* Graphics Quality: Low / Medium / High */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#b0c0d0]">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#f5b82e]" />
              Graphics Quality
            </div>
            <div className="grid grid-cols-3 gap-2">
              {QUALITY_OPTIONS.map((opt) => {
                const active = quality === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onQualityChange(opt.id)}
                    className={`rounded-lg border px-2 py-2.5 text-center transition-colors cursor-pointer ${
                      active
                        ? 'border-[#f5b82e] bg-[#2a2314] text-white'
                        : 'border-[#344555] bg-[#1a242f] text-[#d3dde7] hover:border-[#5a7187]'
                    }`}
                  >
                    <div className="font-display text-base font-extrabold uppercase tracking-wide leading-tight">
                      {opt.label}
                    </div>
                    <div className={`mt-0.5 text-[10px] leading-tight ${active ? 'text-[#f5b82e]' : 'text-[#8ea0b2]'}`}>
                      {opt.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Show FPS Toggle */}
          <div className="flex items-center justify-between rounded-lg border border-[#344555] bg-[#1a242f] px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              <Activity className={`h-4 w-4 ${showFps ? 'text-[#f5b82e]' : 'text-[#8ea0b2]'}`} />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-white">Show FPS</span>
                  {showFps && typeof fps === 'number' && (
                    <span className="rounded bg-[#121a22] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#f5b82e] tabular-nums">
                      {fps} FPS
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-[#8ea0b2]">
                  {showFps ? 'Live frame rate shown in settings' : 'Off by default'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleShowFps}
              className={`rounded-md border px-3 py-1.5 text-[11px] font-black uppercase tracking-wider cursor-pointer transition-colors ${
                showFps
                  ? 'border-[#f5b82e] bg-[#f5b82e] text-[#111922] hover:bg-[#fbbf24]'
                  : 'border-[#425466] bg-[#243240] text-[#b0c0d0] hover:text-white'
              }`}
            >
              {showFps ? 'On' : 'Off'}
            </button>
          </div>

          {/* Daylight / Lighting */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#b0c0d0]">
              <Sun className="h-3.5 w-3.5 text-[#f5b82e]" />
              Daylight
            </div>
            <div className="grid grid-cols-3 gap-2">
              {LIGHTING_OPTIONS.map((opt) => {
                const active = lighting === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onLightingChange(opt.id)}
                    className={`rounded-lg border px-2 py-2.5 text-center transition-colors cursor-pointer ${
                      active
                        ? 'border-[#f5b82e] bg-[#2a2314] text-white'
                        : 'border-[#344555] bg-[#1a242f] text-[#d3dde7] hover:border-[#5a7187]'
                    }`}
                  >
                    <div className="font-display text-base font-extrabold uppercase tracking-wide leading-tight">
                      {opt.label}
                    </div>
                    <div className={`mt-0.5 text-[10px] ${active ? 'text-[#f5b82e]' : 'text-[#8ea0b2]'}`}>
                      {opt.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Camera Mode */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#b0c0d0]">
                <Camera className="h-3.5 w-3.5 text-[#f5b82e]" />
                Camera View
              </div>
              <span className="hidden text-[10px] font-semibold text-[#8ea0b2] sm:inline">Key: C</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {CAMERA_OPTIONS.map((opt) => {
                const active = cameraMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onCameraChange(opt.id)}
                    className={`rounded-lg border px-2 py-2.5 text-center transition-colors cursor-pointer ${
                      active
                        ? 'border-[#f5b82e] bg-[#2a2314] text-white'
                        : 'border-[#344555] bg-[#1a242f] text-[#d3dde7] hover:border-[#5a7187]'
                    }`}
                  >
                    <div className="font-display text-base font-extrabold uppercase tracking-wide leading-tight">
                      {opt.label}
                    </div>
                    <div className={`mt-0.5 text-[10px] ${active ? 'text-[#f5b82e]' : 'text-[#8ea0b2]'}`}>
                      {opt.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Invite Popups Toggle */}
          <div className="flex items-center justify-between rounded-lg border border-[#344555] bg-[#1a242f] px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              {invitePopupsEnabled ? (
                <Bell className="h-4 w-4 text-[#f5b82e]" />
              ) : (
                <BellOff className="h-4 w-4 text-[#8ea0b2]" />
              )}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-white">Invite Popups</div>
                <div className="text-[10px] text-[#8ea0b2]">
                  {invitePopupsEnabled ? 'Show friend & team popups' : 'Muted (still in bell menu)'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleInvitePopups}
              className={`rounded-md border px-3 py-1.5 text-[11px] font-black uppercase tracking-wider cursor-pointer transition-colors ${
                invitePopupsEnabled
                  ? 'border-[#f5b82e] bg-[#f5b82e] text-[#111922] hover:bg-[#fbbf24]'
                  : 'border-[#425466] bg-[#243240] text-[#b0c0d0] hover:text-white'
              }`}
            >
              {invitePopupsEnabled ? 'On' : 'Off'}
            </button>
          </div>

          {/* Audio Toggle + Volume Slider */}
          <div className="space-y-2.5 rounded-lg border border-[#344555] bg-[#1a242f] px-3.5 py-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                {muted ? (
                  <VolumeX className="h-4 w-4 text-[#8ea0b2]" />
                ) : (
                  <Volume2 className="h-4 w-4 text-[#f5b82e]" />
                )}
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-white">Sound Effects</div>
                  <div className="text-[10px] text-[#8ea0b2]">
                    {muted ? 'Muted' : 'Engine, cannon & announcer audio on'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleMute}
                className={`rounded-md border px-3 py-1.5 text-[11px] font-black uppercase tracking-wider cursor-pointer transition-colors ${
                  muted
                    ? 'border-[#425466] bg-[#243240] text-[#b0c0d0] hover:text-white'
                    : 'border-[#f5b82e] bg-[#f5b82e] text-[#111922] hover:bg-[#fbbf24]'
                }`}
              >
                {muted ? 'Off' : 'On'}
              </button>
            </div>
            <div className={`flex items-center gap-2.5 pt-0.5 ${muted ? 'opacity-50' : ''}`}>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#9fb0c2] shrink-0">
                Volume
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(sfxVolume * 100)}
                onChange={(e) => onSfxVolumeChange(Number(e.target.value) / 100)}
                aria-label="Sound effects volume"
                className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-[#2c3b4a] accent-[#f5b82e]"
              />
              <span className="w-9 text-right font-mono text-[11px] font-bold text-[#f5b82e] tabular-nums">
                {Math.round(sfxVolume * 100)}%
              </span>
            </div>
          </div>

          {onOpenVoiceTest && (
            <div className="flex items-center justify-between rounded-lg border border-[#344555] bg-[#1a242f] px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <Mic className="h-4 w-4 text-[#f5b82e]" />
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-white">Voice Test</div>
                  <div className="text-[10px] text-[#8ea0b2]">Check mic level, relay status & test sound</div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenVoiceTest}
                className="rounded-md border border-[#f5b82e]/60 bg-[#2a2314] px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-[#f5b82e] hover:bg-[#382e18] cursor-pointer"
              >
                Open
              </button>
            </div>
          )}

          <p className="rounded-lg border border-[#344555]/80 bg-[#121a22] px-3 py-2 text-[10px] leading-snug text-[#9fb0c2]">
            Accounts inactive for <span className="font-bold text-[#e2e8f0]">60 days</span> are scheduled for automatic deletion (including profile, friends, requests, and invites). Accounts without a recorded <span className="font-mono text-[#e2e8f0]">lastActive</span> date start their 60-day timer on the first cleanup run.
          </p>
        </div>
      </div>
    </div>
  );
};

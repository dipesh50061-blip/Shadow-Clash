import React, { useCallback, useEffect, useRef, useState } from 'react';

interface VirtualJoystickProps {
  onMove: (x: number, z: number) => void;
}

const BASE_RADIUS = 56;
const KNOB_MAX_TRAVEL = 38;

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ onMove }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [engaged, setEngaged] = useState(false);

  const updateFromClientPos = useCallback(
    (clientX: number, clientY: number) => {
      const el = baseRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      const clampedDist = Math.min(dist, KNOB_MAX_TRAVEL);
      const angle = Math.atan2(dy, dx);

      const kx = dist > 0.001 ? Math.cos(angle) * clampedDist : 0;
      const ky = dist > 0.001 ? Math.sin(angle) * clampedDist : 0;
      setKnobOffset({ x: kx, y: ky });

      // Normalize to -1..1 (deadzone 0.12 for crisp idle stop)
      const normMag = clampedDist / KNOB_MAX_TRAVEL;
      if (normMag < 0.12) {
        onMove(0, 0);
      } else {
        const nx = (kx / KNOB_MAX_TRAVEL);
        const nz = -(ky / KNOB_MAX_TRAVEL); // Up on screen = +Z forward
        onMove(nx, nz);
      }
    },
    [onMove]
  );

  const releaseStick = useCallback(() => {
    activePointerId.current = null;
    setEngaged(false);
    setKnobOffset({ x: 0, y: 0 });
    onMove(0, 0);
  }, [onMove]);

  useEffect(() => {
    window.addEventListener('blur', releaseStick);
    return () => {
      window.removeEventListener('blur', releaseStick);
      onMove(0, 0);
    };
  }, [onMove, releaseStick]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (activePointerId.current !== null) return;
    activePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setEngaged(true);
    updateFromClientPos(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    updateFromClientPos(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    releaseStick();
  };

  return (
    <div className="pointer-events-auto flex flex-col items-center gap-1.5">
      <div
        ref={baseRef}
        role="slider"
        aria-label="Movement Joystick"
        aria-valuetext={engaged ? 'Moving' : 'Centered'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ width: BASE_RADIUS * 2, height: BASE_RADIUS * 2, touchAction: 'none' }}
        className={`relative flex items-center justify-center rounded-full border transition-colors ${
          engaged
            ? 'border-sky-400/70 bg-[#0b1322]/92'
            : 'border-white/15 bg-[#090d16]/85 hover:border-white/30'
        }`}
      >
        {/* Subtle cardinal direction ticks */}
        <span className="pointer-events-none absolute top-2 h-2 w-0.5 rounded-full bg-white/25" />
        <span className="pointer-events-none absolute bottom-2 h-2 w-0.5 rounded-full bg-white/25" />
        <span className="pointer-events-none absolute left-2 h-0.5 w-2 rounded-full bg-white/25" />
        <span className="pointer-events-none absolute right-2 h-0.5 w-2 rounded-full bg-white/25" />

        {/* Inner guide ring */}
        <div className="pointer-events-none h-16 w-16 rounded-full border border-white/10" />

        {/* Draggable Thumb Knob */}
        <div
          style={{
            transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
          }}
          className={`pointer-events-none absolute flex h-12 w-12 items-center justify-center rounded-full border shadow-lg transition-colors ${
            engaged
              ? 'border-sky-300 bg-sky-500 text-slate-950'
              : 'border-white/30 bg-slate-800 text-slate-200'
          }`}
        >
          <div className="h-3.5 w-3.5 rounded-full bg-current opacity-85" />
        </div>
      </div>

      <span className="text-[11px] font-medium text-slate-400">
        Move · Drag or WASD
      </span>
    </div>
  );
};

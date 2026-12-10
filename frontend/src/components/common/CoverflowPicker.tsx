import React, { useRef, useState } from 'react';
import type { PickerItem } from '../../services/periodItems.js';

/*
 * 3D coverflow carousel. The selected item sits in the middle, large and solid;
 * its neighbours are smaller, tilted, faded and tucked behind it. Tap a neighbour
 * or swipe to change the selection; items follow the finger while dragging and
 * glide into place on release. Left/right arrow keys work too.
 */

const SLOT = 70; // horizontal drag distance, in px, that moves the selection by one item
const CARD_W = 84;
const CARD_H = 66;

interface CoverflowPickerProps {
  items: PickerItem[];
  selectedIndex: number;
  onChange: (index: number) => void;
  ariaLabel: string;
}

/** Position, size, tilt and fade of an item that is `offset` slots away from the centre. */
function placement(offset: number) {
  const abs = Math.abs(offset);
  const dir = offset < 0 ? -1 : 1;
  const near = Math.min(abs, 1);
  const far = Math.max(0, Math.min(abs, 2) - 1);
  const x = dir * (near * 64 + far * 30);
  const scale = 1 - near * 0.24 - far * 0.12;
  const tilt = -dir * Math.min(abs, 1.5) * 34;
  const depth = -Math.min(abs, 2) * 50;
  const opacity = abs <= 1 ? 1 - abs * 0.42 : Math.max(0, 0.58 - (abs - 1) * 0.5);
  return { x, scale, tilt, depth, opacity, z: Math.round(100 - abs * 10) };
}

export const CoverflowPicker: React.FC<CoverflowPickerProps> = ({ items, selectedIndex, onChange, ariaLabel }) => {
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startX = useRef<number | null>(null);
  const moved = useRef(false);

  const last = items.length - 1;
  // Where the carousel is "looking", in item units; follows the finger while dragging
  const pos = Math.min(last + 0.25, Math.max(-0.25, selectedIndex - dragX / SLOT));
  const liveIndex = Math.min(last, Math.max(0, Math.round(pos)));

  const go = (index: number) => {
    const next = Math.min(last, Math.max(0, index));
    if (next !== selectedIndex) onChange(next);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    startX.current = e.clientX;
    moved.current = false;
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (startX.current === null) return;
    const dx = e.clientX - startX.current;
    if (!moved.current && Math.abs(dx) > 8) {
      moved.current = true;
      setDragging(true);
      // Only a real drag captures the pointer, so plain taps still reach the items
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (moved.current) setDragX(dx);
  };
  const endDrag = () => {
    if (startX.current === null) return;
    startX.current = null;
    if (moved.current) {
      let target = Math.round(selectedIndex - dragX / SLOT);
      // A short quick flick still moves one step
      if (target === selectedIndex && Math.abs(dragX) > 24) target += dragX < 0 ? 1 : -1;
      go(target);
    }
    setDragX(0);
    setDragging(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(selectedIndex - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(selectedIndex + 1); }
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      className={`cf-stage relative h-[96px] w-full overflow-hidden select-none outline-none focus-visible:ring-2 focus-visible:ring-text-primary rounded-3xl ${dragging ? 'cf-dragging' : ''}`}
      style={{ touchAction: 'pan-y', perspective: '600px' }}
    >
      {items.map((item, i) => {
        const offset = i - pos;
        if (Math.abs(offset) > 2.2) return null;
        const p = placement(offset);
        const isCenter = i === liveIndex;
        return (
          <button
            key={item.key}
            type="button"
            aria-label={item.label}
            aria-pressed={i === selectedIndex}
            tabIndex={-1}
            onClick={() => { if (!moved.current) go(i); }}
            className={`cf-item absolute left-1/2 top-1/2 flex flex-col items-center justify-center rounded-2xl border cursor-pointer ${
              isCenter
                ? 'bg-text-primary text-on-primary border-transparent shadow-[0_12px_24px_-10px_rgba(17,17,19,0.55)]'
                : 'bg-white text-text-primary border-border-subtle shadow-[0_8px_20px_-12px_rgba(17,17,19,0.25)]'
            }`}
            style={{
              width: CARD_W,
              height: CARD_H,
              marginLeft: -CARD_W / 2,
              marginTop: -CARD_H / 2,
              zIndex: p.z,
              opacity: p.opacity,
              transform: `translateX(${p.x}px) translateZ(${p.depth}px) rotateY(${p.tilt}deg) scale(${p.scale})`,
            }}
          >
            {item.top && <span className={`text-[9px] font-medium uppercase tracking-wider ${isCenter ? 'text-white/70' : 'text-text-secondary'}`}>{item.top}</span>}
            <span className={`font-semibold tracking-tight leading-none ${item.main.length > 4 ? 'text-[17px]' : 'text-[26px]'}`}>{item.main}</span>
            {item.bottom && <span className={`mt-0.5 text-[9px] ${isCenter ? 'text-white/70' : 'text-text-secondary'}`}>{item.bottom}</span>}
          </button>
        );
      })}
    </div>
  );
};

export default CoverflowPicker;

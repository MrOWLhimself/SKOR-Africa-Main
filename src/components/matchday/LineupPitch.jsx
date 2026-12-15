import React, { useRef, useState } from 'react';
import { moveBetweenSlots, placeStarters, slotPositions } from '@/lib/lineupPitch';

/**
 * Small pitch for the lineup builder. Drag a player onto another slot (mouse or finger),
 * or tap one player then another, to swap them. Dropping on the goalkeeper slot makes
 * that player the goalkeeper.
 * onChange([{ id, changes }]) applies position (and goalkeeper) changes to the draft.
 */
export default function LineupPitch({ starters, shape, shapes = [], onShape, keeper = true, canEdit = true, onChange }) {
  const placed = placeStarters(starters, shape, keeper);
  const [picked, setPicked] = useState(null);
  const [drag, setDrag] = useState(null);
  const ref = useRef(null);

  const find = (key) => [...placed.slots, ...placed.waiting].find((s) => s.key === key);
  const move = (fromKey, toKey) => {
    const swap = moveBetweenSlots(placed, fromKey, toKey);
    if (!swap.length) return;
    // Pin everyone to their current slot first so nobody else shuffles.
    const pinned = [...slotPositions(placed)].map(([id, pos]) => ({ id, changes: pos }));
    onChange?.([...pinned.filter((p) => !swap.some((s) => s.id === p.id)), ...swap]);
  };

  const tap = (key) => {
    if (!canEdit) return;
    if (!picked) { if (find(key)?.player) setPicked(key); return; }
    if (picked !== key) move(picked, key);
    setPicked(null);
  };

  const slotAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('[data-slot]')?.getAttribute('data-slot');
  const down = (e, key) => {
    if (!canEdit || !find(key)?.player) return;
    setDrag({ key, x: e.clientX, y: e.clientY, moved: false });
  };
  const moveDrag = (e) => {
    if (!drag) return;
    const moved = drag.moved || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8;
    setDrag({ ...drag, cx: e.clientX, cy: e.clientY, moved });
  };
  const up = (e) => {
    if (!drag) return;
    const target = drag.moved ? slotAt(e.clientX, e.clientY) : null;
    if (drag.moved) { if (target && target !== drag.key) move(drag.key, target); setPicked(null); }
    else tap(drag.key);
    setDrag(null);
  };

  const dragged = drag?.moved ? find(drag.key)?.player : null;

  return (
    <div className="space-y-3">
      {shapes.length > 1 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Outfield shape">
          <span className="text-xs font-bold text-muted-foreground">Shape</span>
          {shapes.map((s) => (
            <button key={s} type="button" disabled={!canEdit} aria-pressed={s === shape} onClick={() => onShape?.(s)}
              className={`min-h-11 rounded-xl border px-4 text-sm font-black ${s === shape ? 'border-primary bg-primary text-primary-foreground' : 'border-border'}`}>{s}</button>
          ))}
        </div>
      )}
      <div ref={ref} onPointerMove={moveDrag} onPointerUp={up} onPointerCancel={() => setDrag(null)}
        className="relative mx-auto aspect-[3/4] w-full max-w-sm select-none overflow-hidden rounded-2xl border border-emerald-500/30 bg-emerald-900/60" style={{ touchAction: drag ? 'none' : 'auto' }}>
        <div className="pointer-events-none absolute inset-3 rounded-lg border border-white/20" />
        <div className="pointer-events-none absolute inset-x-3 top-1/2 border-t border-white/20" />
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/20" />
        <div className="pointer-events-none absolute bottom-3 left-1/2 h-10 w-28 -translate-x-1/2 border border-b-0 border-white/20" />
        {placed.slots.map((s) => {
          const p = s.player;
          const active = picked === s.key || drag?.key === s.key;
          return (
            <button key={s.key} type="button" data-slot={s.key} disabled={!canEdit && !p}
              onPointerDown={(e) => down(e, s.key)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(s.key); } }}
              aria-label={p ? `${p.display_name}${s.gk ? ', goalkeeper' : ''}. ${picked ? 'Swap here' : 'Pick to move'}` : `Empty ${s.gk ? 'goalkeeper' : 'outfield'} slot`}
              style={{ left: `${s.x}%`, top: `${s.y}%`, touchAction: 'none' }}
              className={`absolute flex w-20 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 ${drag?.moved && drag.key === s.key ? 'opacity-30' : ''}`}>
              <span className={`grid h-12 w-12 place-items-center rounded-full border-2 font-heading text-lg ${p ? (s.gk ? 'border-amber-300 bg-amber-400 text-black' : 'border-white bg-white text-black') : 'border-dashed border-white/50 text-white/60'} ${active ? 'ring-4 ring-primary' : ''}`}>
                {p ? (p.jersey_number ?? '?') : (s.gk ? 'GK' : '+')}
              </span>
              <span className="max-w-full truncate rounded bg-black/60 px-1.5 text-[11px] font-semibold text-white">{p ? p.display_name.split(' ').slice(-1)[0] : (s.gk ? 'Goalkeeper' : 'Empty')}</span>
            </button>
          );
        })}
        {dragged && drag.cx != null && (
          <span className="pointer-events-none fixed z-50 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-primary bg-white font-heading text-lg text-black shadow-xl" style={{ left: drag.cx, top: drag.cy }}>
            {dragged.jersey_number ?? '?'}
          </span>
        )}
      </div>
      {placed.waiting.length > 0 && (
        <div onPointerMove={moveDrag} onPointerUp={up} className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
          <p className="mb-2 text-xs text-amber-200">{placed.slots.some((s) => s.gk && !s.player) ? 'No goalkeeper yet. Drag a player onto the goalkeeper spot, or tap them and then the spot.' : 'Not on the pitch. Pick fewer starters, or drag a player onto a spot to swap.'}</p>
          <div className="flex flex-wrap gap-2">{placed.waiting.map((s) => (
            <button key={s.key} type="button" data-slot={s.key} onPointerDown={(e) => down(e, s.key)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(s.key); } }} style={{ touchAction: 'none' }}
              className={`min-h-11 rounded-full border px-3 text-sm font-semibold ${picked === s.key ? 'border-primary ring-2 ring-primary' : 'border-border'}`}>#{s.player.jersey_number ?? '?'} {s.player.display_name}</button>
          ))}</div>
        </div>
      )}
      <p className="text-center text-xs text-muted-foreground">{canEdit ? 'Drag a player onto another spot, or tap two players to swap them. Drop a player on the goalkeeper spot to make them the goalkeeper.' : 'Lineup positions'}</p>
    </div>
  );
}

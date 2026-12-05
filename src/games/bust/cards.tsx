import { Emo } from '../../lib/Emo';
import type { Card, Special } from './engine';

/** Each number has its own colour, so doubles are easy to spot across the room. */
export const NUM_COLORS = ['#888', '#ff4d8d', '#ff9f1c', '#e0a800', '#06b98a', '#1fa8d8', '#3d5afe', '#7c5cff', '#b35cff', '#e0409a', '#ef476f'];
export const SPECIALS: Record<Special, { e: string; tag: string }> = {
  star: { e: '⭐', tag: '+5' },
  charm: { e: '🍀', tag: 'save' },
  fire: { e: '🔥', tag: '×2' },
};

export function CardFace({ c, w, style }: { c: Card; w: number; style?: any }) {
  const num = typeof c.v === 'number';
  const cls = 'bb-card' + (num ? ' num' : ' sp sp-' + c.v) + (c.x ? ' x-' + c.x : '');
  return (
    <div className={cls} style={{ width: w, height: Math.round(w * 1.38), borderRadius: Math.round(w * 0.14), ...style }}>
      {num ? (
        <span className="bb-n" style={{ color: NUM_COLORS[c.v as number], fontSize: Math.round(w * 0.74) }}>
          {c.v}
        </span>
      ) : (
        <Emo e={SPECIALS[c.v as Special].e} size={Math.round(w * 0.62)} />
      )}
      {!num && w >= 60 && <small className="bb-tag">{c.x === 'bonus' ? '+5' : SPECIALS[c.v as Special].tag}</small>}
      {c.x === 'bust' && (
        <span className="bb-x">
          <Emo e="💥" size={Math.max(30, Math.round(w * 0.55))} />
        </span>
      )}
    </div>
  );
}

import { Emo } from '../../lib/Emo';
import type { Act, Card, CardV, Mod } from './engine';

/** Each number has its own colour, so doubles are easy to spot across the room. */
export const NUM_COLORS = ['#8a8fa3', '#ff4d8d', '#ff9f1c', '#e0a800', '#06b98a', '#1fa8d8', '#3d5afe', '#7c5cff', '#b35cff', '#e0409a', '#ef476f', '#00a3a3', '#d4462a'];

export const ACT_INFO: Record<Act, { e: string; name: string; tag: string; what: string }> = {
  lock: { e: '🔒', name: 'Lock-In', tag: 'lock', what: 'banks a player’s points and ends their round' },
  dare: { e: '🎯', name: 'Triple Dare', tag: 'flip 3', what: 'makes a player flip three cards in a row' },
  clover: { e: '🍀', name: 'Lucky Clover', tag: 'save', what: 'saves you from one bust' },
};

export function modLabel(v: Mod): string {
  return v === 'x2' ? '×2' : '+' + v.slice(1);
}

/** Short name of any card, for headlines: '7', '+4', '×2', 'Lock-In'. */
export function cardName(v: CardV): string {
  if (typeof v === 'number') return String(v);
  if (v === 'lock' || v === 'dare' || v === 'clover') return ACT_INFO[v].name;
  return modLabel(v);
}

/** 'a 7', 'an 8', 'an 11', 'a Lock-In'. */
export function aCard(v: CardV): string {
  return (v === 8 || v === 11 ? 'an ' : 'a ') + cardName(v);
}

export function CardFace({ c, w, style, cls }: { c: Card; w: number; style?: any; cls?: string }) {
  const v = c.v;
  const num = typeof v === 'number';
  const mod = !num && v !== 'lock' && v !== 'dare' && v !== 'clover';
  const kind = num ? ' num' : mod ? ' mod' + (v === 'x2' ? ' mod-x2' : '') : ' sp sp-' + v;
  const className = 'bb-card' + kind + (c.x ? ' x-' + c.x : '') + (cls ? ' ' + cls : '');
  return (
    <div className={className} style={{ width: w, height: Math.round(w * 1.38), borderRadius: Math.round(w * 0.14), ...style }}>
      {num ? (
        <span className="bb-n" style={{ color: NUM_COLORS[v as number], fontSize: Math.round(w * (Number(v) >= 10 ? 0.6 : 0.74)) }}>
          {v}
        </span>
      ) : mod ? (
        <span className="bb-m" style={{ fontSize: Math.round(w * 0.5) }}>
          {modLabel(v as Mod)}
        </span>
      ) : (
        <Emo e={ACT_INFO[v as Act].e} size={Math.round(w * 0.62)} />
      )}
      {!num && !mod && w >= 60 && <small className="bb-tag">{ACT_INFO[v as Act].tag}</small>}
      {c.x === 'bust' && (
        <span className="bb-x">
          <Emo e="💥" size={Math.max(16, Math.round(w * 0.55))} />
        </span>
      )}
    </div>
  );
}

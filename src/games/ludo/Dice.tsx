const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

/** A dice face. While rolling it shows a random face each render, with a shake. */
export function Dice({ v, size, rolling, color }: { v: number; size: number; rolling?: boolean; color?: string }) {
  const face = rolling ? 1 + Math.floor(Math.random() * 6) : v;
  const pips = PIPS[face] || [];
  return (
    <div className={'ld-dice' + (rolling ? ' rolling' : '')} style={{ width: size, height: size, borderColor: color, padding: size * 0.12 }}>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={pips.indexOf(i) >= 0 ? 'pip' : ''} style={face === 6 && pips.indexOf(i) >= 0 ? { background: '#e0213a' } : undefined} />
      ))}
    </div>
  );
}

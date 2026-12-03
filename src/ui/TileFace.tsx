import { RANK_NUMERALS, RANK_TITLES, SUIT_NAMES, tile, type Player, type Suit, type TileId } from '../engine';

export const SUIT_COLORS: Record<Suit, string> = {
  fox: '#A2533C',
  fern: '#3D7051',
  grist: '#98752C',
  pearl: '#557A99',
};

const FACE = '#F7F0DF';

/** Original suit motifs, drawn in a 40×40 box. Kept simple so they read at small sizes. */
export function Motif({ suit, color = SUIT_COLORS[suit], face = FACE }: { suit: Suit; color?: string; face?: string }) {
  switch (suit) {
    case 'fox':
      return (
        <g>
          <path d="M5 5 L15 13 H25 L35 5 L33.5 19 Q31 28 20 36.5 Q9 28 6.5 19 Z" fill={color} />
          <path d="M9.5 10 L14 15 L10.5 18 Z M30.5 10 L26 15 L29.5 18 Z" fill={face} opacity="0.9" />
          <path d="M11.5 20.5 Q15.5 18.8 17.6 22.4 Q14.4 23.6 11.5 20.5 Z M28.5 20.5 Q24.5 18.8 22.4 22.4 Q25.6 23.6 28.5 20.5 Z" fill={face} />
          <path d="M13.5 26 Q20 29.5 26.5 26 Q24.5 32 20 34.5 Q15.5 32 13.5 26 Z" fill={face} opacity="0.9" />
          <path d="M17.6 29.4 H22.4 L20 32.2 Z" fill={color} />
        </g>
      );
    case 'fern':
      return (
        <g fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 37.5 C19 30 17.2 25 18 19 C19 12 26.5 8.5 30.5 12.8 C33.6 16.6 30.6 22 26.4 21 C23.2 20.2 23.2 15.8 26.4 15.8" strokeWidth="3.1" />
          <path d="M18.8 31.5 C13.5 31.5 9.5 28.5 8 24 C13 24 16.6 26.6 18.8 31.5 Z" fill={color} strokeWidth="1" />
          <path d="M19.6 35 C25 35 29 32.5 31 28.5 C26 28.2 22 30.5 19.6 35 Z" fill={color} strokeWidth="1" />
          <path d="M17.8 24.5 C13 23.6 10 20.2 9.4 16 C14 16.8 16.8 20 17.8 24.5 Z" fill={color} strokeWidth="1" />
        </g>
      );
    case 'grist':
      return (
        <g fill={color}>
          <path d="M20 38 V9" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
          {[13, 20, 27].map((y) => (
            <g key={y}>
              <ellipse cx="15.6" cy={y} rx="3.1" ry="5.8" transform={`rotate(-30 15.6 ${y})`} />
              <ellipse cx="24.4" cy={y} rx="3.1" ry="5.8" transform={`rotate(30 24.4 ${y})`} />
            </g>
          ))}
          <ellipse cx="20" cy="6.8" rx="2.9" ry="5.2" />
        </g>
      );
    case 'pearl':
      return (
        <g>
          <circle cx="20" cy="20.5" r="16.5" fill="none" stroke={color} strokeWidth="1.3" />
          <circle cx="20" cy="20.5" r="12" fill={color} />
          <path d="M12.6 17.5 A8.6 8.6 0 0 1 20.5 11.6" fill="none" stroke={face} strokeWidth="2.6" strokeLinecap="round" opacity="0.85" />
          <circle cx="24.6" cy="13.6" r="1.4" fill={face} opacity="0.7" />
        </g>
      );
  }
}

export function tileLabel(id: TileId, owner?: Player | null): string {
  const t = tile(id);
  const base = `${SUIT_NAMES[t.suit]} ${RANK_NUMERALS[t.rank]} (${RANK_TITLES[t.rank]})`;
  return owner ? `${base}, ${owner === 'ivory' ? 'Ivory' : 'Ebony'}` : base;
}

/**
 * A tile face. Allegiance is shown three ways so it never relies on suit colour:
 * a light or dark frame, and a hollow (Ivory) or solid (Ebony) corner pip.
 */
export function TileFace({ id, owner = null }: { id: TileId; owner?: Player | null }) {
  const t = tile(id);
  const color = SUIT_COLORS[t.suit];
  const frame = owner === 'ebony' ? '#343A33' : owner === 'ivory' ? '#FBF7EC' : '#CDB993';
  const inset = owner === 'ebony' ? 10 : 6.5;
  return (
    <svg viewBox="0 0 100 100" className="tile-face" aria-hidden="true" focusable="false">
      <rect x="1.5" y="1.5" width="97" height="97" rx="12" fill={frame} stroke={owner === 'ivory' ? '#8C7B5C' : '#4A3F2F'} strokeWidth="2" />
      <rect x={inset} y={inset} width={100 - inset * 2} height={100 - inset * 2} rx="8" fill={FACE} />
      {owner === 'ivory' && <rect x="9.5" y="9.5" width="81" height="81" rx="6" fill="none" stroke="#B9A985" strokeWidth="1" />}
      <g transform="translate(24 9) scale(1.3)">
        <Motif suit={t.suit} color={color} />
      </g>
      <text x="50" y="88" textAnchor="middle" className="tile-numeral" fill={color}>
        {RANK_NUMERALS[t.rank]}
      </text>
      {owner === 'ivory' && <circle cx="19" cy="19" r="4.2" fill="none" stroke="#63533D" strokeWidth="2" />}
      {owner === 'ebony' && <circle cx="21" cy="21" r="4.6" fill="#343A33" />}
    </svg>
  );
}

/** Small moon emblems for the two Accord types. */
export function MoonIcon({ type, size = 16 }: { type: 'itsasan' | 'portuman'; size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} aria-hidden="true" className="moon">
      <circle cx="10" cy="10" r="8.5" fill={type === 'itsasan' ? '#557A99' : '#A2533C'} stroke="#63533D" strokeWidth="1" />
      {type === 'itsasan' ? (
        <path d="M4 9.5 q1.5 -1.6 3 0 t3 0 t3 0 t3 0 M4 13 q1.5 -1.6 3 0 t3 0 t3 0 t3 0" fill="none" stroke="#EEE5CE" strokeWidth="1.3" strokeLinecap="round" />
      ) : (
        <path d="M4 15 L8.5 7.5 L10.5 10.5 L12 8.5 L16 15 Z" fill="#EEE5CE" opacity="0.9" />
      )}
    </svg>
  );
}

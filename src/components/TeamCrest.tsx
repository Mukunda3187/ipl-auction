interface TeamCrestProps {
  shortCode: string;
  color: string;
  accentColor?: string;
  size?: 'sm' | 'md' | 'lg';
}

function CrestMotif({ code, accent }: { code: string; accent: string }) {
  switch (code) {
    case 'CSK':
      // Royal Roaring Crown
      return (
        <path
          d="M11 22 L13 13 L17 17 L20 11 L23 17 L27 13 L29 22 Z"
          fill={accent}
          fillOpacity="0.92"
        />
      );
    case 'MI':
      // Hurricane Chakra Ring
      return (
        <g stroke={accent} strokeWidth="2" fill="none" opacity="0.95">
          <circle cx="20" cy="17" r="6.5" />
          <path d="M20 9 L20 12 M20 22 L20 25 M12 17 L15 17 M25 17 L28 17" strokeLinecap="round" />
        </g>
      );
    case 'RCB':
      // Twin Crossed Blades + Crown
      return (
        <g stroke={accent} strokeWidth="2" strokeLinecap="round" fill="none" opacity="0.95">
          <path d="M13 24 L27 11 M27 24 L13 11" />
          <path d="M16 11 L20 8 L24 11" />
        </g>
      );
    case 'KKR':
      // Knight Crest Chevron
      return (
        <path
          d="M20 9 L27 15 L24 24 L20 21 L16 24 L13 15 Z"
          fill={accent}
          fillOpacity="0.9"
        />
      );
    case 'SRH':
      // Rising Sunburst
      return (
        <g fill={accent} stroke={accent} strokeWidth="1.7" strokeLinecap="round" opacity="0.95">
          <path d="M12 22 A8 8 0 0 1 28 22 Z" stroke="none" />
          <path d="M20 9 V12 M13 12 L15 14 M27 12 L25 14" />
        </g>
      );
    case 'RR':
      // Jaipur Royal Tiara
      return (
        <g fill={accent} opacity="0.95">
          <path d="M12 23 L14 14 L20 18 L26 14 L28 23 Z" />
          <circle cx="20" cy="12" r="2" />
        </g>
      );
    case 'DC':
      // Twin Capital Pillars + Star
      return (
        <g fill={accent} opacity="0.95">
          <rect x="13" y="13" width="3.2" height="11" rx="1" />
          <rect x="18.4" y="10.5" width="3.2" height="13.5" rx="1" />
          <rect x="23.8" y="13" width="3.2" height="11" rx="1" />
        </g>
      );
    case 'PBKS':
      // Bold Crest Shield Bars
      return (
        <g stroke={accent} strokeWidth="2.2" strokeLinecap="round" opacity="0.95">
          <path d="M13 13 L20 10 L27 13" fill="none" />
          <path d="M15 18 H25 M16 22 H24" />
        </g>
      );
    case 'GT':
      // Lightning Bolt
      return (
        <path
          d="M21.5 9.5 L14 18.5 H19.5 L17.8 26.5 L26.2 16.5 H20.8 Z"
          fill={accent}
          fillOpacity="0.95"
        />
      );
    case 'LSG':
      // Twin Wings
      return (
        <g fill={accent} opacity="0.95">
          <path d="M19 19 L10 13 L13 21 Z" />
          <path d="M21 19 L30 13 L27 21 Z" />
          <circle cx="20" cy="18" r="2.2" />
        </g>
      );
    default:
      // Cricket Stumps Emblem
      return (
        <g stroke={accent} strokeWidth="2" strokeLinecap="round" opacity="0.9">
          <path d="M16 12 V23 M20 12 V23 M24 12 V23 M15 12 H25" />
        </g>
      );
  }
}

export function TeamCrest({ shortCode, color, accentColor = '#FFFFFF', size = 'md' }: TeamCrestProps) {
  const code = shortCode.toUpperCase().slice(0, 4);
  const dims =
    size === 'sm' ? 'h-8 w-8' :
    size === 'lg' ? 'h-12 w-12' :
    'h-10 w-10';
  const textSize =
    size === 'sm' ? 'text-[8.5px]' :
    size === 'lg' ? 'text-[11px]' :
    'text-[9.5px]';

  const isLightPrimary = code === 'CSK';
  const textColor = isLightPrimary ? '#131B2B' : '#FFFFFF';
  const motifColor = isLightPrimary ? '#1E3A8A' : accentColor;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center select-none ${dims}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 44" className="h-full w-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]">
        <defs>
          <linearGradient id={`shield-${code}-${color.replace('#', '')}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={color} />
            <stop offset="100%" stopColor="#0F172A" stopOpacity="0.88" />
          </linearGradient>
        </defs>
        <path
          d="M5 6 C12 3.5, 28 3.5, 35 6 L35 22 C35 32.5, 26 39, 20 42 C14 39, 5 32.5, 5 22 Z"
          fill={`url(#shield-${code}-${color.replace('#', '')})`}
          stroke={motifColor}
          strokeWidth="2"
          strokeOpacity="0.85"
        />
        <g transform="translate(0, -1)">
          <CrestMotif code={code} accent={motifColor} />
        </g>
      </svg>
      <span
        className={`absolute bottom-[4px] inset-x-0 text-center font-display font-extrabold tracking-wider leading-none ${textSize}`}
        style={{
          color: textColor,
          textShadow: isLightPrimary ? '0 1px 0 rgba(255,255,255,0.4)' : '0 1px 2px rgba(0,0,0,0.85)',
        }}
      >
        {code}
      </span>
    </div>
  );
}

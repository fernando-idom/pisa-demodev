import { cn } from '../lib/utils';

export interface PisaHexMarkProps {
  size?: number;
  onDark?: boolean;
  className?: string;
}

export function PisaHexMark({ size = 28, onDark = false, className }: PisaHexMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <polygon
        points="18,3 25,7 25,15 18,19 11,15 11,7"
        fill={onDark ? '#3D6FD1' : 'var(--pisa-azul)'}
        stroke={onDark ? '#93C5FD' : undefined}
        strokeWidth={onDark ? '1.1' : undefined}
      />
      <polygon points="10,16 17,20 17,28 10,32 3,28 3,20" fill="var(--pisa-rojo)" />
      <polygon points="26,16 33,20 33,28 26,32 19,28 19,20" fill="var(--pisa-naranja)" />
    </svg>
  );
}

export function PisaHexCluster({ className }: { className?: string }) {
  return (
    <svg
      width="250"
      height="184"
      viewBox="0 0 250 184"
      fill="none"
      aria-hidden="true"
      className={cn('pointer-events-none select-none shrink-0', className)}
    >
      <polygon points="163,16 187,30 187,58 163,72 139,58 139,30" fill="#163570" />
      <polygon points="136,64 160,78 160,106 136,120 112,106 112,78" fill="#163570" />
      <polygon points="190,64 214,78 214,106 190,120 166,106 166,78" fill="#103D8F" />
      <polygon points="109,112 133,126 133,154 109,168 85,154 85,126" fill="#103D8F" />
      <polygon points="163,112 187,126 187,154 163,168 139,154 139,126" fill="#D52B1E" />
      <polygon points="217,112 241,126 241,154 217,168 193,154 193,126" fill="#F28C00" />
    </svg>
  );
}

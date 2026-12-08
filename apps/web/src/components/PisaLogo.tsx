import pisaLogoUrl from '../assets/pisa-logo.png';
import { cn } from '../lib/utils';

export interface PisaLogoProps {
  height?: number;
  onDark?: boolean;
  className?: string;
}

/** Logotipo oficial de PiSA Farmacéutica; en superficie oscura se invierte a blanco sólido. */
export function PisaLogo({ height = 36, onDark = false, className }: PisaLogoProps) {
  const width = Math.round((height * 908) / 668);
  return (
    <img
      src={pisaLogoUrl}
      alt="PiSA Farmacéutica"
      width={width}
      height={height}
      style={{ height }}
      className={cn(
        'w-auto shrink-0 select-none object-contain',
        onDark && 'brightness-0 invert',
        className,
      )}
    />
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
      <polygon points="163,16 187,30 187,58 163,72 139,58 139,30" fill="#004785" />
      <polygon points="136,64 160,78 160,106 136,120 112,106 112,78" fill="#004F94" />
      <polygon points="190,64 214,78 214,106 190,120 166,106 166,78" fill="#00559D" />
      <polygon points="109,112 133,126 133,154 109,168 85,154 85,126" fill="#00559D" />
      <polygon points="163,112 187,126 187,154 163,168 139,154 139,126" fill="#0073CC" />
      <polygon points="217,112 241,126 241,154 217,168 193,154 193,126" fill="#2EAFFF" fillOpacity="0.45" />
    </svg>
  );
}

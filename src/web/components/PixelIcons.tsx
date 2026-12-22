import type { FC } from 'react';

interface PixelIconProps {
  size?: 24 | 48;
  className?: string;
  label?: string;
}

const BaseSvg: FC<PixelIconProps & { children: React.ReactNode }> = ({
  size = 24,
  className,
  label,
  children,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    shapeRendering="crispEdges"
    className={className}
    role={label ? 'img' : undefined}
    aria-label={label}
    aria-hidden={label ? undefined : true}
  >
    {children}
  </svg>
);

export const IconStamp: FC<PixelIconProps> = (props) => (
  <BaseSvg {...props}>
    <rect x="8" y="3" width="8" height="2" fill="currentColor" />
    <rect x="7" y="5" width="10" height="4" fill="currentColor" />
    <rect x="9" y="9" width="6" height="4" fill="currentColor" />
    <rect x="5" y="13" width="14" height="4" fill="currentColor" />
    <rect x="4" y="17" width="16" height="2" fill="currentColor" />
    <rect x="5" y="19" width="14" height="2" fill="#E8C96F" />
  </BaseSvg>
);

export const IconCheck: FC<PixelIconProps> = (props) => (
  <BaseSvg {...props}>
    <rect x="18" y="5" width="3" height="3" fill="currentColor" />
    <rect x="15" y="8" width="3" height="3" fill="currentColor" />
    <rect x="12" y="11" width="3" height="3" fill="currentColor" />
    <rect x="9" y="14" width="3" height="3" fill="currentColor" />
    <rect x="6" y="11" width="3" height="3" fill="currentColor" />
    <rect x="3" y="8" width="3" height="3" fill="currentColor" />
  </BaseSvg>
);

export const IconCross: FC<PixelIconProps> = (props) => (
  <BaseSvg {...props}>
    <rect x="4" y="4" width="3" height="3" fill="currentColor" />
    <rect x="7" y="7" width="3" height="3" fill="currentColor" />
    <rect x="10" y="10" width="4" height="4" fill="currentColor" />
    <rect x="14" y="7" width="3" height="3" fill="currentColor" />
    <rect x="17" y="4" width="3" height="3" fill="currentColor" />
    <rect x="7" y="14" width="3" height="3" fill="currentColor" />
    <rect x="4" y="17" width="3" height="3" fill="currentColor" />
    <rect x="14" y="14" width="3" height="3" fill="currentColor" />
    <rect x="17" y="17" width="3" height="3" fill="currentColor" />
  </BaseSvg>
);

export const IconBell: FC<PixelIconProps> = (props) => (
  <BaseSvg {...props}>
    <rect x="10" y="3" width="4" height="2" fill="#E8C96F" />
    <rect x="8" y="6" width="8" height="2" fill="currentColor" />
    <rect x="6" y="8" width="12" height="4" fill="currentColor" />
    <rect x="4" y="12" width="16" height="4" fill="currentColor" />
    <rect x="3" y="16" width="18" height="3" fill="#B98C42" />
    <rect x="9" y="19" width="6" height="2" fill="#E8C96F" />
  </BaseSvg>
);

export const IconBellOff: FC<PixelIconProps> = (props) => (
  <BaseSvg {...props}>
    <rect x="10" y="3" width="4" height="2" fill="currentColor" />
    <rect x="6" y="8" width="12" height="8" fill="currentColor" opacity="0.45" />
    <rect x="3" y="16" width="18" height="3" fill="currentColor" opacity="0.45" />
    <rect x="4" y="4" width="3" height="3" fill="#B9383E" />
    <rect x="7" y="7" width="3" height="3" fill="#B9383E" />
    <rect x="10" y="10" width="4" height="4" fill="#B9383E" />
    <rect x="14" y="14" width="3" height="3" fill="#B9383E" />
    <rect x="17" y="17" width="3" height="3" fill="#B9383E" />
  </BaseSvg>
);

export const IconLedger: FC<PixelIconProps> = (props) => (
  <BaseSvg {...props}>
    <rect x="4" y="3" width="16" height="18" fill="currentColor" />
    <rect x="6" y="5" width="12" height="14" fill="#F3EBDC" />
    <rect x="8" y="7" width="8" height="2" fill="#1E1624" />
    <rect x="8" y="11" width="8" height="2" fill="#785246" />
    <rect x="8" y="15" width="5" height="2" fill="#2F7D57" />
  </BaseSvg>
);

export const IconPlug: FC<PixelIconProps> = (props) => (
  <BaseSvg {...props}>
    <rect x="7" y="3" width="3" height="5" fill="#E8C96F" />
    <rect x="14" y="3" width="3" height="5" fill="#E8C96F" />
    <rect x="5" y="8" width="14" height="6" fill="currentColor" />
    <rect x="8" y="14" width="8" height="3" fill="currentColor" />
    <rect x="11" y="17" width="2" height="4" fill="#E8C96F" />
  </BaseSvg>
);

export const IconShield: FC<PixelIconProps> = (props) => (
  <BaseSvg {...props}>
    <rect x="4" y="3" width="16" height="2" fill="currentColor" />
    <rect x="4" y="5" width="16" height="8" fill="currentColor" />
    <rect x="6" y="13" width="12" height="4" fill="currentColor" />
    <rect x="8" y="17" width="8" height="2" fill="currentColor" />
    <rect x="10" y="19" width="4" height="2" fill="currentColor" />
    <rect x="10" y="8" width="4" height="5" fill="#FBF7EE" />
    <rect x="13" y="7" width="3" height="2" fill="#FBF7EE" />
  </BaseSvg>
);

export const IconEnvelope: FC<PixelIconProps> = (props) => (
  <BaseSvg {...props}>
    <rect x="2" y="5" width="20" height="14" fill="#F3EBDC" />
    <rect x="2" y="5" width="20" height="2" fill="#1E1624" />
    <rect x="2" y="17" width="20" height="2" fill="#1E1624" />
    <rect x="2" y="5" width="2" height="14" fill="#1E1624" />
    <rect x="20" y="5" width="2" height="14" fill="#1E1624" />
    <rect x="4" y="7" width="3" height="2" fill="#CFC2A8" />
    <rect x="7" y="9" width="3" height="2" fill="#CFC2A8" />
    <rect x="10" y="11" width="4" height="3" fill="#B9383E" />
    <rect x="14" y="9" width="3" height="2" fill="#CFC2A8" />
    <rect x="17" y="7" width="3" height="2" fill="#CFC2A8" />
  </BaseSvg>
);

export const IconClock: FC<PixelIconProps> = (props) => (
  <BaseSvg {...props}>
    <rect x="7" y="2" width="10" height="2" fill="currentColor" />
    <rect x="7" y="20" width="10" height="2" fill="currentColor" />
    <rect x="2" y="7" width="2" height="10" fill="currentColor" />
    <rect x="20" y="7" width="2" height="10" fill="currentColor" />
    <rect x="4" y="4" width="3" height="3" fill="currentColor" />
    <rect x="17" y="4" width="3" height="3" fill="currentColor" />
    <rect x="4" y="17" width="3" height="3" fill="currentColor" />
    <rect x="17" y="17" width="3" height="3" fill="currentColor" />
    <rect x="11" y="6" width="2" height="7" fill="currentColor" />
    <rect x="11" y="11" width="6" height="2" fill="currentColor" />
  </BaseSvg>
);

export const IconCopy: FC<PixelIconProps> = (props) => (
  <BaseSvg {...props}>
    <rect x="8" y="3" width="12" height="13" fill="currentColor" />
    <rect x="10" y="5" width="8" height="9" fill="#F3EBDC" />
    <rect x="4" y="8" width="12" height="13" fill="currentColor" />
    <rect x="6" y="10" width="8" height="9" fill="#FBF7EE" />
  </BaseSvg>
);

export const IconMotion: FC<PixelIconProps> = (props) => (
  <BaseSvg {...props}>
    <rect x="4" y="7" width="12" height="2" fill="currentColor" />
    <rect x="14" y="5" width="2" height="2" fill="currentColor" />
    <rect x="14" y="9" width="2" height="2" fill="currentColor" />
    <rect x="8" y="15" width="12" height="2" fill="currentColor" />
    <rect x="8" y="13" width="2" height="2" fill="currentColor" />
    <rect x="8" y="17" width="2" height="2" fill="currentColor" />
  </BaseSvg>
);

export const IconEdit: FC<PixelIconProps> = (props) => (
  <BaseSvg {...props}>
    <rect x="16" y="3" width="4" height="4" fill="#E8C96F" />
    <rect x="13" y="6" width="4" height="4" fill="currentColor" />
    <rect x="10" y="9" width="4" height="4" fill="currentColor" />
    <rect x="7" y="12" width="4" height="4" fill="currentColor" />
    <rect x="4" y="15" width="4" height="4" fill="currentColor" />
    <rect x="3" y="19" width="3" height="2" fill="#E8C96F" />
  </BaseSvg>
);

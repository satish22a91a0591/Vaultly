import React from 'react';
import { getInitials } from '../utils/vaultId';

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  darkSurface?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'w-7 h-7 text-[11px]',
  md: 'w-9 h-9 text-xs',
  lg: 'w-11 h-11 text-sm',
  xl: 'w-16 h-16 text-lg',
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  src,
  size = 'md',
  darkSurface = false,
}) => {
  const sizeClass = SIZE_CLASSES[size];

  if (src) {
    return (
      <img
        src={src}
        alt={name || 'User avatar'}
        className={`${sizeClass} rounded-full object-cover shrink-0 border ${
          darkSurface ? 'border-white/20' : 'border-[#e5e9f2]'
        }`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} rounded-full shrink-0 grid place-items-center font-extrabold tracking-tight select-none ${
        darkSurface
          ? 'bg-[#2c3a5e] text-white border border-white/15'
          : 'bg-[#eef2ff] text-[#4149c8] border border-[#dce3ff]'
      }`}
    >
      {getInitials(name)}
    </span>
  );
};

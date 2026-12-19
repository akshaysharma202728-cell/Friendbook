import React, { useState } from 'react';
import { getAvatarGradient, getInitials, isSafeUrl } from '../../lib/media';

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-28 h-28 sm:w-32 sm:h-32 text-3xl',
};

export function Avatar({ name, src, size = 'md', online, className = '' }: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const validSrc = !imgError && isSafeUrl(src) ? src! : null;

  return (
    <div className={`relative shrink-0 rounded-full select-none ${SIZE_CLASSES[size]} ${className}`}>
      {validSrc ? (
        <img
          src={validSrc}
          alt={name || 'User avatar'}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover rounded-full bg-slate-200 dark:bg-slate-700"
        />
      ) : (
        <div
          className={`w-full h-full rounded-full bg-gradient-to-br ${getAvatarGradient(name || 'User')} text-white font-semibold flex items-center justify-center`}
          aria-label={name || 'User'}
        >
          {getInitials(name)}
        </div>
      )}
      {online && (
        <span
          aria-label="Online"
          title="Online"
          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#242526]"
        />
      )}
    </div>
  );
}

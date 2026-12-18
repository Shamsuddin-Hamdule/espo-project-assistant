import React, { useState } from 'react';

interface AvatarProps {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg';
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const Avatar: React.FC<AvatarProps> = ({ name, src, size = 'sm' }) => {
  const [failed, setFailed] = useState(false);

  const sizeClasses =
    size === 'lg'
      ? 'w-10 h-10 text-sm'
      : size === 'md'
      ? 'w-8 h-8 text-xs'
      : 'w-6 h-6 text-[11px]';

  if (!src || failed) {
    return (
      <span
        className={`${sizeClasses} inline-flex items-center justify-center rounded-md bg-slate-200 text-slate-700 font-semibold shrink-0 select-none`}
        aria-hidden="true"
      >
        {getInitials(name)}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClasses} rounded-md object-cover shrink-0 border border-slate-200 bg-slate-100`}
    />
  );
};

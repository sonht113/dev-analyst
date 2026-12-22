import type { ButtonHTMLAttributes } from 'react';
import { cx } from '@/shared/lib';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'quiet' | 'danger';
  size?: 'small' | 'medium';
  busy?: boolean;
}

export function Button({
  variant = 'default',
  size = 'medium',
  busy = false,
  type = 'button',
  className,
  disabled,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cx(variant !== 'default' && variant, size === 'small' && 'small', className)}
    >
      {children}
    </button>
  );
}

import type { ReactNode, ButtonHTMLAttributes } from 'react';
import '../../styles/components.css';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
type Size    = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?:    Size;
  icon?:    ReactNode;
  iconEnd?: ReactNode;
}

const SIZE_MAP: Record<Size, string> = {
  sm: 'btn-sm', md: '', lg: 'btn-lg',
};

export default function Button({
  variant = 'secondary', size = 'md',
  icon, iconEnd, children, className = '', ...props
}: ButtonProps) {
  const cls = [
    'btn',
    `btn-${variant}`,
    SIZE_MAP[size],
    className,
  ].filter(Boolean).join(' ');

  return (
    <button className={cls} {...props}>
      {icon}
      {children}
      {iconEnd}
    </button>
  );
}

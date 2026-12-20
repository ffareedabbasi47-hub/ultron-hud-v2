import React, { useRef, useState } from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';

interface MagneticButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: 'primary' | 'glass' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
}

export const MagneticButton: React.FC<MagneticButtonProps> = ({
  variant = 'glass',
  size = 'md',
  className = '',
  children,
  onMouseMove,
  onMouseLeave,
  ...props
}) => {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [spot, setSpot] = useState({ x: 50, y: 50, active: false });

  const handleMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = btnRef.current?.getBoundingClientRect();
    if (rect) {
      setSpot({
        x: ((e.clientX - rect.left) / rect.width) * 100,
        y: ((e.clientY - rect.top) / rect.height) * 100,
        active: true,
      });
    }
    onMouseMove?.(e);
  };

  const handleLeave = (e: React.MouseEvent<HTMLButtonElement>) => {
    setSpot((s) => ({ ...s, active: false }));
    onMouseLeave?.(e);
  };

  const sizeStyles = {
    sm: 'px-3 py-1.5 text-[11px] rounded-full gap-1.5',
    md: 'px-4 py-2 text-[12px] rounded-xl gap-2',
    lg: 'px-5 py-2.5 text-[13px] rounded-xl gap-2',
  }[size];

  const variantStyles = {
    primary:
      'text-[#090B0E] font-semibold border border-[rgba(var(--ultron-accent-rgb),0.75)] bg-gradient-to-b from-[rgba(var(--ultron-accent-rgb),0.98)] to-[rgba(var(--ultron-accent-rgb),0.82)] shadow-[0_0_24px_rgba(var(--ultron-accent-rgb),0.32),inset_0_1px_0_rgba(255,255,255,0.45)] hover:shadow-[0_0_32px_rgba(var(--ultron-accent-rgb),0.48),inset_0_1px_0_rgba(255,255,255,0.6)]',
    glass:
      'text-[#F4F6F9] font-medium border border-white/12 bg-white/[0.045] hover:bg-white/[0.08] hover:border-white/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]',
    danger:
      'text-[#FF8585] font-semibold border border-[rgba(var(--ultron-coral-rgb),0.4)] bg-[rgba(var(--ultron-coral-rgb),0.12)] hover:bg-[rgba(var(--ultron-coral-rgb),0.22)] hover:border-[rgba(var(--ultron-coral-rgb),0.68)] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]',
    ghost:
      'text-[#B6C0CC] font-medium border border-transparent hover:text-[#F4F6F9] hover:bg-white/[0.06]',
  }[variant];

  const innerGap = size === 'sm' ? 'gap-1.5' : 'gap-2';
  return (
    <motion.button
      ref={btnRef}
      whileTap={{ scale: 0.96 }}
      whileHover={{ y: -0.5 }}
      transition={{ type: 'spring', stiffness: 460, damping: 28 }}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`relative overflow-hidden inline-flex items-center justify-center whitespace-nowrap cursor-pointer transition-[border-color,background-color,box-shadow,color] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(var(--ultron-accent-rgb),0.6)] disabled:opacity-45 disabled:pointer-events-none ${sizeStyles} ${variantStyles} ${className}`}
      {...props}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          opacity: spot.active ? 1 : 0,
          background: `radial-gradient(95px circle at ${spot.x}% ${spot.y}%, rgba(255,255,255,${variant === 'primary' ? '0.28' : '0.14'}), transparent 72%)`,
        }}
      />
      <span className={`relative z-10 inline-flex items-center ${innerGap}`}>{children}</span>
    </motion.button>
  );
};

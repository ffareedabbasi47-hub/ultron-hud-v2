import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Palette, Check } from 'lucide-react';
import type { ThemePreset } from '../types/ultron';
import { getThemePalette, THEME_LIST } from '../lib/themes';
import { sfx } from '../lib/sfx';

interface ThemePickerProps {
  theme: ThemePreset;
  onChange: (theme: ThemePreset) => void;
}

export const ThemePicker: React.FC<ThemePickerProps> = ({ theme, onChange }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = getThemePalette(theme);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => {
          sfx.tick();
          setOpen((o) => !o);
        }}
        title="Switch ULTRON color theme"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/12 bg-white/[0.035] hover:bg-white/[0.08] font-mono text-[10px] text-[#CBD5E1] cursor-pointer transition-colors"
      >
        <span
          className="w-2.5 h-2.5 rounded-full"
          style={{
            background: `linear-gradient(135deg, ${current.primaryHex}, ${current.secondaryHex})`,
            boxShadow: `0 0 10px ${current.primaryHex}`,
          }}
        />
        <span className="hidden md:inline">{current.shortLabel}</span>
        <Palette className="w-3 h-3 text-[#7F8B99]" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
            className="glass-pill absolute right-0 top-[calc(100%+8px)] w-[228px] rounded-2xl p-2 z-50 space-y-1"
          >
            <p className="px-2.5 pt-1 pb-1.5 font-mono text-[9.5px] tracking-[0.16em] text-[#7F8B99] uppercase">
              Color Themes
            </p>
            {THEME_LIST.map((t) => {
              const active = t.id === theme;
              return (
                <button
                  key={t.id}
                  onClick={() => {
                    sfx.tick();
                    onChange(t.id);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left cursor-pointer transition-colors ${
                    active ? 'bg-white/[0.08] border border-white/15' : 'border border-transparent hover:bg-white/[0.05]'
                  }`}
                >
                  <span
                    className="w-6 h-6 rounded-full shrink-0 border border-white/20"
                    style={{
                      background: `radial-gradient(circle at 32% 30%, ${t.secondaryHex}, ${t.primaryHex})`,
                      boxShadow: active ? `0 0 14px ${t.primaryHex}` : 'none',
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-medium text-[#F4F6F9] leading-tight">{t.name}</p>
                    <p className="text-[10px] text-[#7F8B99] truncate">{t.desc}</p>
                  </div>
                  {active && <Check className="w-3.5 h-3.5 shrink-0" style={{ color: t.primaryHex }} />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

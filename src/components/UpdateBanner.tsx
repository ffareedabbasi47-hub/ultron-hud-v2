import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Download, RefreshCw, Sparkles, X } from 'lucide-react';

export interface UpdateState {
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'up-to-date' | 'error';
  currentVersion: string;
  latestVersion: string;
  releaseUrl?: string;
  percent: number;
  receivedMB: number;
  totalMB: number;
  message: string;
}

interface UpdateBannerProps {
  update: UpdateState | null;
  dismissed: boolean;
  onDismiss: () => void;
  onInstall: () => void;
}

export const UpdateBanner: React.FC<UpdateBannerProps> = ({
  update,
  dismissed,
  onDismiss,
  onInstall,
}) => {
  const show = Boolean(
    update &&
      !dismissed &&
      (update.status === 'downloading' || update.status === 'ready' || update.status === 'available')
  );

  return (
    <AnimatePresence>
      {show && update && (
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 18, scale: 0.96 }}
          transition={{ duration: 0.22 }}
          className="fixed bottom-16 right-5 z-50 w-[320px] rounded-2xl border border-[rgba(var(--ultron-accent-rgb),0.55)] bg-[#0A0E16]/95 backdrop-blur-2xl p-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.72)]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-[rgba(var(--ultron-accent-rgb),0.18)] border border-[rgba(var(--ultron-accent-rgb),0.4)] text-[rgb(var(--ultron-accent-rgb))] shrink-0">
                {update.status === 'downloading' ? (
                  <Download className="w-4 h-4 animate-pulse" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[12.5px] font-semibold text-[#F4F6F9] truncate">
                  {update.status === 'ready'
                    ? `ULTRON v${update.latestVersion} Ready!`
                    : `Update v${update.latestVersion} Found`}
                </p>
                <p className="text-[10px] font-mono text-[#94A3B8] truncate">
                  {update.status === 'downloading'
                    ? `${update.receivedMB} / ${update.totalMB || '?'} MB (${update.percent}%)`
                    : update.status === 'ready'
                    ? 'Auto-installs in place — no uninstall!'
                    : update.message}
                </p>
              </div>
            </div>
            <button
              onClick={onDismiss}
              aria-label="Dismiss update"
              className="text-[#64748B] hover:text-[#E2E8F0] cursor-pointer p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {update.status === 'downloading' && (
            <div className="mt-3 h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-[rgb(var(--ultron-accent-rgb))] transition-all duration-200"
                style={{ width: `${Math.max(4, update.percent)}%` }}
              />
            </div>
          )}

          {update.status === 'ready' && (
            <button
              onClick={onInstall}
              className="mt-3 w-full py-1.5 rounded-full text-[11.5px] font-semibold bg-[rgb(var(--ultron-accent-rgb))] text-white flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-110"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Restart &amp; Update Now</span>
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

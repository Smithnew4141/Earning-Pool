import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Coins,
  Crown,
  Globe,
  Play,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';

interface HowToPlayModalProps {
  open: boolean;
  onClose: () => void;
  onEnterDemoPlayground: () => void;
  onGoToDeposit: () => void;
}

const STEPS = [
  {
    icon: Globe,
    title: 'Choose Your Currency & Stake',
    badge: 'Step 1 of 5',
    description:
      'Pick your preferred local currency (USD, EUR, GBP, INR, BRL, BDT, RUB, or USDT) and select a table slab from 10 to 100 in your Profile or Table Selector.',
    tip: 'Your balance stays cleanly displayed in your chosen local currency at all times.',
  },
  {
    icon: Users,
    title: '6 Players Join Each Round',
    badge: 'Step 2 of 5',
    description:
      'Every table has 6 symmetrical seats. Watch active players take seats around the oval board — as soon as Seat 6 fills, the table locks automatically.',
    tip: 'Before making your first deposit, you can practice freely on the Demo Playground with active simulated players.',
  },
  {
    icon: ShieldCheck,
    title: 'Fair Countdown & Draw',
    badge: 'Step 3 of 5',
    description:
      'When all 6 seats are occupied, the 20-second countdown ring starts in the center of the board. At 0 seconds, a provably fair random draw selects 1 winning seat.',
    tip: 'Every live draw records a verifiable cryptographic proof on the Winners Board.',
  },
  {
    icon: Crown,
    title: 'Instant Pot Payout',
    badge: 'Step 4 of 5',
    description:
      'The winning player receives 95% of the total pot directly into their withdrawable balance. A fresh round opens automatically so the action keeps moving.',
    tip: 'Turn on Auto-Rejoin in Profile if you want to enter the next round automatically.',
  },
  {
    icon: Coins,
    title: 'Deposit to Unlock Live Play',
    badge: 'Step 5 of 5',
    description:
      'Demo rounds use practice credits only. To join the real-money playground and withdraw winnings via Mobile Banking, Bank Account, or Crypto Wallet, make your first deposit from Wallet.',
    tip: 'Explore the Demo Playground now to see live tables filled with players!',
  },
] as const;

export function HowToPlayModal({
  open,
  onClose,
  onEnterDemoPlayground,
  onGoToDeposit,
}: HowToPlayModalProps) {
  const [stepIdx, setStepIdx] = useState(0);

  if (!open) return null;

  const current = STEPS[stepIdx];
  const Icon = current.icon;
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === STEPS.length - 1;

  const handleClose = () => {
    setStepIdx(0);
    onClose();
  };

  return (
    <div
      className="ep-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto bg-black/80 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-to-play-title"
    >
      <div className="ep-modal-panel relative w-full max-w-lg max-h-full flex flex-col rounded-2xl sm:rounded-3xl bg-[#0F1014] border border-[#C5912C]/55 shadow-[0_24px_70px_rgba(0,0,0,0.88)] overflow-hidden">
        <div className="ep-modal-header shrink-0 flex items-center justify-between px-4 sm:px-5 pt-4 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-amber-500/15 border border-[#C5912C]/50 flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 text-[#FDE047]" />
            </div>
            <div className="min-w-0">
              <h2 id="how-to-play-title" className="text-sm sm:text-base font-extrabold text-[#FFF7DC] truncate">
                How to Play <span className="notranslate" translate="no">Earning Pool</span>
              </h2>
              <p className="text-[11px] text-slate-400">{current.badge}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close guide"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="ep-modal-body flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5">
          {/* Progress dots */}
          <div className="flex items-center justify-center gap-2">
            {STEPS.map((s, idx) => (
              <button
                key={s.title}
                type="button"
                onClick={() => setStepIdx(idx)}
                aria-label={`Go to step ${idx + 1}`}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === stepIdx ? 'w-7 bg-[#FDE047]' : idx < stepIdx ? 'w-2.5 bg-emerald-400' : 'w-2.5 bg-slate-700'
                }`}
              />
            ))}
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-[#0F3325] to-[#0B0F12] border border-[#C5912C]/35 p-5 space-y-3 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#07060A]/70 border border-[#C5912C]/50 flex items-center justify-center">
              <Icon className="w-7 h-7 text-[#FDE047]" />
            </div>
            <h3 className="text-lg font-extrabold text-white">{current.title}</h3>
            <p className="text-sm text-slate-200 leading-relaxed">{current.description}</p>
            <div className="text-xs text-emerald-300 bg-emerald-950/50 border border-emerald-500/30 rounded-xl px-3.5 py-2">
              {current.tip}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            {isFirst ? (
              <button
                type="button"
                onClick={() => {
                  setStepIdx(0);
                  onEnterDemoPlayground();
                }}
                className="min-h-[42px] px-4 rounded-xl text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
              >
                Skip to Demo
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="min-h-[42px] px-4 rounded-xl bg-[#16171E] border border-slate-700 text-xs font-bold text-slate-200 hover:bg-[#1E202B] flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}

            {isLast ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setStepIdx(0);
                    onGoToDeposit();
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  Deposit Now
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStepIdx(0);
                    onEnterDemoPlayground();
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 text-xs font-extrabold flex items-center gap-1.5 hover:brightness-105 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-slate-950" />
                  <span>Open Demo Playground</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(STEPS.length - 1, i + 1))}
                className="min-h-[42px] px-5 rounded-xl bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 text-xs font-extrabold flex items-center gap-1.5 hover:brightness-105 cursor-pointer"
              >
                <span>Next</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

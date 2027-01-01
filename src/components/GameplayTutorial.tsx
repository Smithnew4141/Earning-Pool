import { ArrowRight, Check, X } from 'lucide-react';

export type TutorialStepId = 'welcome' | 'slab' | 'join' | 'spin' | 'lock' | 'draw';

interface GameplayCoachStripProps {
  step: TutorialStepId;
  stepNumber: number;
  totalSteps: number;
  completed: boolean;
  title: string;
  instruction: string;
  nextLabel?: string;
  onNext: () => void;
  onSkip: () => void;
  hiddenTemporarily?: boolean;
}

export function GameplayCoachStrip({
  step,
  stepNumber,
  totalSteps,
  completed,
  title,
  instruction,
  nextLabel,
  onNext,
  onSkip,
  hiddenTemporarily = false,
}: GameplayCoachStripProps) {
  if (hiddenTemporarily) return null;

  const isWelcome = step === 'welcome';
  const isFinal = step === 'draw';
  const showNext = isWelcome || completed;

  return (
    <div
      className="ep-tut-bar fixed top-[max(0.4rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[65] w-[min(calc(100vw-6.4rem),460px)] pointer-events-none"
      role="status"
      aria-live="polite"
    >
      <div
        className={`pointer-events-auto flex items-center gap-2 sm:gap-2.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-2xl border backdrop-blur-md shadow-[0_10px_30px_rgba(0,0,0,0.72)] transition-colors duration-200 ${
          completed && !isWelcome
            ? 'bg-[#071D15]/94 border-emerald-400/80'
            : 'bg-[#0F0E15]/92 border-[#EAB308]/75'
        }`}
      >
        {/* Step counter pill or Done check */}
        <div
          className={`shrink-0 w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-[10px] sm:text-xs font-black border ${
            completed && !isWelcome
              ? 'bg-emerald-500 border-emerald-200 text-slate-950'
              : 'bg-[#FDE047]/20 border-[#FDE047]/70 text-[#FDE047]'
          }`}
          aria-hidden="true"
        >
          {completed && !isWelcome ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : stepNumber}
        </div>

        {/* Title & live action prompt */}
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] sm:text-xs font-extrabold text-[#FFF7DC] truncate">
              {title}
            </span>
            {!isWelcome && (
              <span className="shrink-0 text-[9px] font-bold text-slate-400 tabular-nums">
                {stepNumber}/{totalSteps}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[10px] sm:text-[11px] text-slate-200 leading-snug line-clamp-2">
            {instruction}
          </p>
        </div>

        {/* Next / Finish button appears immediately on Welcome, or after completing each real task */}
        {showNext && (
          <button
            type="button"
            onClick={onNext}
            className="shrink-0 min-h-[28px] sm:min-h-[32px] px-2.5 sm:px-3.5 rounded-xl bg-gradient-to-b from-[#FDE047] to-[#CA8A04] hover:brightness-105 active:scale-95 text-slate-950 text-[10.5px] sm:text-xs font-black flex items-center gap-1 shadow-md cursor-pointer transition-all whitespace-nowrap"
          >
            <span>{nextLabel || (isFinal ? 'Finish' : 'Next')}</span>
            {!isFinal && <ArrowRight className="w-3 h-3 stroke-[3]" />}
          </button>
        )}

        {/* Tiny Skip button */}
        <button
          type="button"
          onClick={onSkip}
          title="Skip guide"
          aria-label="Skip guide"
          className="shrink-0 w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

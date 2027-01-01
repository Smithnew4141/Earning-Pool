import { useMemo, useState } from 'react';
import { ArrowLeft, Award, ChevronRight, Crown, Flame, Medal, Trophy, X } from 'lucide-react';
import { formatMinor } from '../lib/config';
import type { CurrencyCode, DrawRecord } from '../types/platform';

interface WinnersViewProps {
  currency: CurrencyCode;
  draws: DrawRecord[];
  myEffectiveUid: string;
  onBackToProfile: () => void;
  onPlayNow: () => void;
}

export function WinnersView({
  currency,
  draws,
  myEffectiveUid,
  onBackToProfile,
  onPlayNow,
}: WinnersViewProps) {
  const [boardTab, setBoardTab] = useState<'leaders' | 'recent'>('leaders');
  const [verifiedDraw, setVerifiedDraw] = useState<DrawRecord | null>(null);

  const currencyDraws = useMemo(
    () =>
      draws
        .filter((d) => d.currency === currency)
        .sort((a, b) => b.settledAt.localeCompare(a.settledAt)),
    [draws, currency]
  );

  const recentDraws = useMemo(() => currencyDraws.slice(0, 20), [currencyDraws]);

  const topWinners = useMemo(() => {
    const map = new Map<
      string,
      {
        uid: string;
        name: string;
        totalWonMinor: number;
        wins: number;
        biggestPotMinor: number;
        lastWonAt: string;
      }
    >();
    for (const d of currencyDraws) {
      const existing = map.get(d.winnerUid);
      if (existing) {
        existing.totalWonMinor += d.winnerPayoutMinor;
        existing.wins += 1;
        existing.biggestPotMinor = Math.max(existing.biggestPotMinor, d.winnerPayoutMinor);
        if (d.settledAt > existing.lastWonAt) {
          existing.lastWonAt = d.settledAt;
          existing.name = d.winnerName;
        }
      } else {
        map.set(d.winnerUid, {
          uid: d.winnerUid,
          name: d.winnerName,
          totalWonMinor: d.winnerPayoutMinor,
          wins: 1,
          biggestPotMinor: d.winnerPayoutMinor,
          lastWonAt: d.settledAt,
        });
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.totalWonMinor - a.totalWonMinor)
      .slice(0, 15);
  }, [currencyDraws]);

  return (
    <div className="space-y-2 sm:space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToProfile}
          className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#F5D377] hover:text-[#FEF08A] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Profile</span>
        </button>
        <button
          type="button"
          onClick={onPlayNow}
          className="min-h-[34px] px-3 py-1 rounded-xl bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 text-[11px] font-black cursor-pointer hover:brightness-105"
        >
          Open Game Board
        </button>
      </div>

      <section className="rounded-2xl overflow-hidden border border-[#C5912C]/45 bg-[#0F1014] shadow-xl">
        <div className="px-3 py-2.5 sm:px-4 sm:py-3 bg-gradient-to-r from-[#0E3F2C] via-[#12261E] to-[#171410] border-b border-[#C5912C]/35 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-b from-[#FDE047] to-[#CA8A04] flex items-center justify-center shadow-md shrink-0">
              <Trophy className="w-4 h-4 text-slate-950" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#FFF7DC] leading-tight">Winner Board</h2>
              <p className="text-[10px] text-[#E5C15E] font-medium">{currency} verified round payouts</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#090A0D] border border-[#C5912C]/40 text-[11px] font-mono tabular-nums font-bold text-[#F5D377]">
            <Flame className="w-3 h-3 text-amber-400" />
            {currencyDraws.length}
          </span>
        </div>

        <div className="p-1.5 bg-[#0B0C0F] border-b border-slate-800/80 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setBoardTab('leaders')}
            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              boardTab === 'leaders'
                ? 'bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            Top Winners
          </button>
          <button
            type="button"
            onClick={() => setBoardTab('recent')}
            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              boardTab === 'recent'
                ? 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-slate-950'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            Recent Rounds
          </button>
        </div>

        {boardTab === 'leaders' ? (
          topWinners.length === 0 ? (
            <div className="px-4 py-8 text-center space-y-1.5">
              <Crown className="w-7 h-7 text-[#EAB308]/50 mx-auto" />
              <p className="text-xs sm:text-sm font-semibold text-white">No {currency} winners yet</p>
              <p className="text-[11px] text-slate-400">Open the board from Play to compete in 6-seat pools.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80 max-h-[calc(100dvh-210px)] overflow-y-auto">
              {topWinners.map((w, idx) => {
                const isTop1 = idx === 0;
                const isTop2 = idx === 1;
                const isTop3 = idx === 2;
                const isCurrentUser = w.uid === myEffectiveUid;
                return (
                  <div
                    key={w.uid}
                    className={`px-3 py-2 flex items-center justify-between gap-2.5 ${
                      isTop1 ? 'bg-[#EAB308]/10' : isTop2 ? 'bg-slate-400/5' : isTop3 ? 'bg-amber-700/10' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center font-black text-[10px] shrink-0 ${
                          isTop1
                            ? 'bg-gradient-to-b from-[#FEF08A] to-[#CA8A04] text-slate-950'
                            : isTop2
                            ? 'bg-gradient-to-b from-slate-100 to-slate-400 text-slate-950'
                            : isTop3
                            ? 'bg-gradient-to-b from-amber-300 to-amber-700 text-slate-950'
                            : 'bg-[#191B22] border border-[#C5912C]/40 text-[#F5D377]'
                        }`}
                      >
                        {isTop1 ? (
                          <Crown className="w-3.5 h-3.5 fill-slate-950" />
                        ) : isTop2 || isTop3 ? (
                          <Medal className="w-3.5 h-3.5" />
                        ) : (
                          `#${idx + 1}`
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-xs sm:text-sm font-bold text-white truncate">{w.name}</span>
                          {isCurrentUser && <span className="text-[10px] font-bold text-emerald-300">(You)</span>}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono tabular-nums flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-0.5">
                            <Award className="w-2.5 h-2.5 text-[#EAB308]" />
                            {w.wins} {w.wins === 1 ? 'win' : 'wins'}
                          </span>
                          <span>·</span>
                          <span>Best {formatMinor(w.biggestPotMinor, currency, false)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs sm:text-sm font-extrabold font-mono tabular-nums text-emerald-400 leading-tight">
                        +{formatMinor(w.totalWonMinor, currency, false)}
                      </div>
                      <div className="text-[9px] font-semibold text-[#E5C15E]/80">Total Won</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : recentDraws.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-400">
            No completed {currency} rounds yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80 max-h-[calc(100dvh-210px)] overflow-y-auto">
            {recentDraws.map((d) => (
              <button
                key={d.drawId}
                type="button"
                onClick={() => setVerifiedDraw(d)}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2.5 text-left hover:bg-white/5 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-full bg-[#0C3F2B] border border-emerald-400/50 flex items-center justify-center text-[11px] font-extrabold text-emerald-200 shrink-0">
                    {d.slabNumber}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-white truncate">{d.winnerName}</div>
                    <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                      {new Date(d.settledAt).toLocaleTimeString()} · Proof {d.proofDigest.slice(0, 8)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-xs sm:text-sm font-extrabold font-mono tabular-nums text-emerald-400">
                    +{formatMinor(d.winnerPayoutMinor, d.currency, false)}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-[#E5C15E]" />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {verifiedDraw && (
        <div
          className="ep-modal-backdrop fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-6 overflow-y-auto"
          onClick={() => setVerifiedDraw(null)}
        >
          <div
            className="ep-modal-panel w-full sm:max-w-xl max-h-full overflow-y-auto bg-[#111216] border border-[#C5912C]/60 rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3 sm:space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Crown className="w-5 h-5 text-[#FACC15]" />
                <h3 className="text-base font-extrabold text-white">Verified Round Proof</h3>
              </div>
              <button
                type="button"
                onClick={() => setVerifiedDraw(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close proof"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs font-mono">
              <div className="bg-[#090A0D] border border-[#C5912C]/40 rounded-2xl p-3 break-all">
                <div className="text-[#F5D377] font-sans mb-1">Winner & Payout</div>
                <div className="text-emerald-400 font-bold">
                  {verifiedDraw.winnerName} · {formatMinor(verifiedDraw.winnerPayoutMinor, verifiedDraw.currency)} (Rake {formatMinor(verifiedDraw.houseRakeMinor, verifiedDraw.currency)})
                </div>
              </div>
              <div className="bg-[#090A0D] border border-slate-800 rounded-2xl p-3 break-all">
                <div className="text-slate-400 font-sans mb-1">Commit Hash (SHA-256)</div>
                <span className="text-slate-200">{verifiedDraw.commitHash}</span>
              </div>
              <div className="bg-[#090A0D] border border-slate-800 rounded-2xl p-3 break-all">
                <div className="text-slate-400 font-sans mb-1">Revealed Server Seed</div>
                <span className="text-emerald-300">{verifiedDraw.serverSeed}</span>
              </div>
              <div className="bg-[#090A0D] border border-slate-800 rounded-2xl p-3 break-all">
                <div className="text-slate-400 font-sans mb-1">HMAC-SHA256 Proof Digest</div>
                <span className="text-[#FDE08D]">{verifiedDraw.proofDigest}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

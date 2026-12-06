import { useEffect, useMemo, useState } from 'react';
import { Check, Lock, Play, Search, ShieldCheck, Sparkles, UserMinus, UserPlus } from 'lucide-react';
import { REAL_PLAYER_POOL } from '../shared/data.ts';
import {
  computeRetentionCost,
  formatLakhs,
  formatLakhsCompact,
  MAX_CAPPED_RETENTIONS,
  MAX_RETENTIONS_PER_TEAM,
  MAX_UNCAPPED_RETENTIONS,
  type AuctionRoomState,
  type ClientMessage,
  type Player,
  type Team,
} from '../shared/types.ts';
import { PlayerAvatar } from './PlayerAvatar.tsx';
import { TeamCrest } from './TeamCrest.tsx';

interface RetentionDraftPanelProps {
  state: AuctionRoomState;
  clientId: string;
  onSend: (msg: ClientMessage) => void;
  onLeave: () => void;
}

export function RetentionDraftPanel({
  state,
  clientId,
  onSend,
  onLeave,
}: RetentionDraftPanelProps) {
  const me = state.participants.find((p) => p.clientId === clientId);
  const isHost = Boolean(me?.isHost);

  const manageableTeams = useMemo<Team[]>(() => {
    if (state.config.mode === 'local' && isHost) {
      return state.teams.filter((t) => t.controlType === 'human');
    }
    return state.teams.filter(
      (t) => t.controlType === 'human' && (t.ownerClientId === clientId || (isHost && !t.ownerClientId)),
    );
  }, [state.teams, state.config.mode, isHost, clientId]);

  const [activeTeamId, setActiveTeamId] = useState<string>(() => manageableTeams[0]?.id ?? state.teams[0]?.id ?? '');
  const [search, setSearch] = useState('');
  const [showAllPool, setShowAllPool] = useState(false);

  const activeTeam =
    manageableTeams.find((t) => t.id === activeTeamId) ??
    manageableTeams[0] ??
    state.teams.find((t) => t.id === activeTeamId) ??
    state.teams[0];

  const canEditActiveTeam = Boolean(
    activeTeam && manageableTeams.some((t) => t.id === activeTeam.id),
  );

  const [selectedIdsByTeam, setSelectedIdsByTeam] = useState<Record<string, string[]>>(() => {
    const initial: Record<string, string[]> = {};
    for (const t of state.teams) {
      initial[t.id] = t.squad.map((s) => s.player.id);
    }
    return initial;
  });

  // Sync confirmed server squad into local draft state whenever server updates
  useEffect(() => {
    setSelectedIdsByTeam((prev) => {
      const next = { ...prev };
      for (const t of state.teams) {
        if (t.retentionsConfirmed || t.squad.length > 0) {
          next[t.id] = t.squad.map((s) => s.player.id);
        } else if (!next[t.id]) {
          next[t.id] = [];
        }
      }
      return next;
    });
  }, [state.teams]);

  const retainedElsewhereIds = useMemo(() => {
    const ids = new Set<string>();
    for (const t of state.teams) {
      if (activeTeam && t.id === activeTeam.id) continue;
      for (const s of t.squad) ids.add(s.player.id);
      const draftIds = selectedIdsByTeam[t.id];
      if (draftIds && t.controlType === 'human') {
        for (const id of draftIds) ids.add(id);
      }
    }
    return ids;
  }, [state.teams, activeTeam, selectedIdsByTeam]);

  const selectedIds = activeTeam ? selectedIdsByTeam[activeTeam.id] ?? [] : [];
  const selectedPlayers = useMemo(
    () =>
      selectedIds
        .map((id) => REAL_PLAYER_POOL.find((p) => p.id === id))
        .filter((p): p is Player => Boolean(p)),
    [selectedIds],
  );

  const costSummary = useMemo(() => computeRetentionCost(selectedPlayers), [selectedPlayers]);
  const rtmRemaining = Math.max(0, MAX_RETENTIONS_PER_TEAM - selectedPlayers.length);
  const projectedPurse = activeTeam
    ? Math.max(0, activeTeam.startingPurse - costSummary.totalCost)
    : 0;

  const candidatePlayers = useMemo(() => {
    const teamCode = activeTeam?.shortCode.toUpperCase() ?? '';
    const q = search.trim().toLowerCase();

    const pool = REAL_PLAYER_POOL.filter((p) => {
      if (retainedElsewhereIds.has(p.id)) return false;
      if (!showAllPool && !q) {
        return (p.previousTeam ?? '').toUpperCase() === teamCode;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q) ||
        p.nationality.toLowerCase().includes(q) ||
        (p.previousTeam ?? '').toLowerCase().includes(q)
      );
    });

    return pool.sort((a, b) => {
      const aHome = (a.previousTeam ?? '').toUpperCase() === teamCode ? 1 : 0;
      const bHome = (b.previousTeam ?? '').toUpperCase() === teamCode ? 1 : 0;
      if (aHome !== bHome) return bHome - aHome;
      return b.rating - a.rating;
    });
  }, [activeTeam?.shortCode, retainedElsewhereIds, search, showAllPool]);

  const togglePlayerRetention = (player: Player) => {
    if (!activeTeam || !canEditActiveTeam) return;
    setSelectedIdsByTeam((prev) => {
      const current = prev[activeTeam.id] ?? [];
      if (current.includes(player.id)) {
        return { ...prev, [activeTeam.id]: current.filter((id) => id !== player.id) };
      }
      if (current.length >= MAX_RETENTIONS_PER_TEAM) return prev;
      const nextPlayers = [...selectedPlayers, player];
      const validation = computeRetentionCost(nextPlayers);
      if (!validation.valid) return prev;
      return { ...prev, [activeTeam.id]: [...current, player.id] };
    });
  };

  const handleSaveTeamRetentions = (idsOverride?: string[]) => {
    if (!activeTeam || !canEditActiveTeam) return;
    const finalIds = idsOverride ?? selectedIds;
    if (idsOverride) {
      setSelectedIdsByTeam((prev) => ({ ...prev, [activeTeam.id]: idsOverride }));
    }
    onSend({
      type: 'retention:submit',
      teamId: activeTeam.id,
      playerIds: finalIds,
    });
  };

  const allHumanTeamsConfirmed = state.teams
    .filter((t) => t.controlType === 'human' && (Boolean(t.ownerClientId) || state.config.mode === 'local'))
    .every((t) => t.retentionsConfirmed);

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 rounded-2xl border border-[#5B91A3]/45 bg-[#2F4A63] p-6 shadow-xl">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Mega Auction Pre-Draft · Retentions & RTM Cards · Room {state.roomCode}
          </div>
          <h1 className="font-display text-3xl font-extrabold text-[#CFEAE0]">
            Franchise Retention Draft
          </h1>
          <p className="text-xs sm:text-sm text-[#CFEAE0]/80 max-w-2xl">
            Retain up to {MAX_RETENTIONS_PER_TEAM} players (max {MAX_CAPPED_RETENTIONS} capped at ₹18/14/11/18/14 Cr · max {MAX_UNCAPPED_RETENTIONS} uncapped at ₹4 Cr). Unused slots automatically become <strong>Right to Match (RTM)</strong> cards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onLeave}
            className="rounded-xl border border-[#CFEAE0]/25 bg-[#131B2B]/70 px-4 py-2.5 text-xs font-semibold text-[#CFEAE0]/85 hover:bg-[#131B2B]"
          >
            Leave Room
          </button>
          {isHost && (
            <button
              type="button"
              onClick={() => onSend({ type: 'retention:launch_auction' })}
              className="inline-flex items-center gap-2 rounded-xl bg-[#5B91A3] px-5 py-2.5 text-sm font-extrabold text-[#131B2B] hover:bg-[#70A7B9] shadow-md"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              Lock Retentions & Enter 3D Auction Hall
            </button>
          )}
        </div>
      </div>

      {/* Franchise Selector Tabs */}
      {manageableTeams.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#5B91A3]/35 bg-[#2F4A63] p-3">
          <span className="text-xs font-bold uppercase tracking-wider text-[#CFEAE0]/75 px-2">
            Manage Franchise:
          </span>
          {manageableTeams.map((team) => {
            const active = activeTeam?.id === team.id;
            return (
              <button
                key={team.id}
                type="button"
                onClick={() => setActiveTeamId(team.id)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                  active
                    ? 'border-[#CFEAE0] bg-[#131B2B] text-[#CFEAE0]'
                    : 'border-[#5B91A3]/35 bg-[#131B2B]/65 text-[#CFEAE0]/80 hover:text-[#CFEAE0]'
                }`}
              >
                <TeamCrest shortCode={team.shortCode} color={team.color} size="sm" />
                <span>{team.shortCode}</span>
                {team.retentionsConfirmed && (
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Retention Builder */}
        <div className="lg:col-span-8 space-y-5">
          {activeTeam && (
            <div className="rounded-2xl border border-[#5B91A3]/35 bg-[#2F4A63] p-5 space-y-4 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#CFEAE0]/15 pb-4">
                <div className="flex items-center gap-3">
                  <TeamCrest shortCode={activeTeam.shortCode} color={activeTeam.color} size="lg" />
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#CFEAE0]">{activeTeam.name}</h2>
                    <div className="text-xs text-[#CFEAE0]/75">
                      {activeTeam.controlType === 'bot' ? 'AI Managed Franchise' : activeTeam.ownerName || 'Human Manager'}
                      {activeTeam.retentionsConfirmed ? ' · Retentions Locked' : ' · Selecting Retentions'}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 rounded-xl border border-[#5B91A3]/35 bg-[#131B2B] px-4 py-2.5 text-xs">
                  <div>
                    <div className="text-[#CFEAE0]/60">Deducted</div>
                    <div className="font-mono-num font-bold text-amber-300">
                      {formatLakhsCompact(costSummary.totalCost)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#CFEAE0]/60">Auction Purse</div>
                    <div className="font-mono-num font-bold text-[#5B91A3]">
                      {formatLakhsCompact(projectedPurse)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#CFEAE0]/60">RTM Cards</div>
                    <div className="font-mono-num font-bold text-emerald-300">
                      {rtmRemaining} / {MAX_RETENTIONS_PER_TEAM}
                    </div>
                  </div>
                </div>
              </div>

              {/* Selected Retention Slots */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#CFEAE0]">
                    Selected Retentions ({selectedPlayers.length}/{MAX_RETENTIONS_PER_TEAM}) · Capped {costSummary.cappedCount}/{MAX_CAPPED_RETENTIONS} · Uncapped {costSummary.uncappedCount}/{MAX_UNCAPPED_RETENTIONS}
                  </span>
                  {canEditActiveTeam && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSaveTeamRetentions([])}
                        className="rounded-lg border border-[#5B91A3]/45 bg-[#131B2B] px-3 py-1.5 text-xs font-semibold text-[#CFEAE0] hover:bg-[#1B293D]"
                      >
                        Confirm 0 Retentions (6 RTM)
                      </button>
                      <button
                        type="button"
                        disabled={!costSummary.valid}
                        onClick={() => handleSaveTeamRetentions()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#5B91A3] px-3.5 py-1.5 text-xs font-extrabold text-[#131B2B] hover:bg-[#70A7B9] disabled:opacity-45"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Save Retentions
                      </button>
                    </div>
                  )}
                </div>

                {selectedPlayers.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#5B91A3]/40 bg-[#131B2B]/65 p-4 text-center text-xs text-[#CFEAE0]/70">
                    No players selected yet — retain franchise core stars below or enter the auction with a full purse and 6 RTM cards.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {selectedPlayers.map((p, idx) => {
                      const cost = costSummary.breakdown[idx]?.cost ?? 0;
                      return (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/45 bg-[#131B2B] p-3 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerAvatar player={p} size="sm" />
                            <div className="min-w-0">
                              <div className="truncate font-bold text-[#CFEAE0]">{p.name}</div>
                              <div className="text-[11px] text-[#CFEAE0]/70">
                                {p.isCapped === false ? 'Uncapped' : 'Capped'} · {p.role}
                              </div>
                              <div className="font-mono-num text-[11px] font-bold text-amber-300">
                                -{formatLakhs(cost)}
                              </div>
                            </div>
                          </div>
                          {canEditActiveTeam && (
                            <button
                              type="button"
                              onClick={() => togglePlayerRetention(p)}
                              aria-label={`Remove ${p.name} from retentions`}
                              className="rounded-lg border border-rose-400/40 bg-rose-950/50 p-1.5 text-rose-200 hover:bg-rose-950/80 shrink-0"
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Candidate Pool */}
              {canEditActiveTeam && (
                <div className="space-y-3 border-t border-[#CFEAE0]/15 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#CFEAE0]">
                        {showAllPool || search.trim()
                          ? 'All Eligible Cricketers'
                          : `${activeTeam.shortCode} Former & Core Pool`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAllPool((v) => !v)}
                        className="rounded-lg border border-[#5B91A3]/45 bg-[#131B2B] px-2.5 py-1 text-[11px] font-semibold text-[#CFEAE0]/85 hover:text-[#CFEAE0]"
                      >
                        {showAllPool ? `Show ${activeTeam.shortCode} Pool Only` : 'Browse All 300+ Players'}
                      </button>
                    </div>

                    <div className="relative w-full sm:w-64">
                      <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#CFEAE0]/50" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search name, role, team..."
                        className="w-full rounded-xl border border-[#5B91A3]/45 bg-[#131B2B] py-2 pl-9 pr-3 text-xs text-[#CFEAE0] placeholder:text-[#CFEAE0]/45 focus:border-[#CFEAE0] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
                    {candidatePlayers.slice(0, 60).map((p) => {
                      const isSelected = selectedIds.includes(p.id);
                      const hypotheticalValid =
                        isSelected ||
                        computeRetentionCost([...selectedPlayers, p]).valid;
                      const prevMatch =
                        (p.previousTeam ?? '').toUpperCase() === activeTeam.shortCode.toUpperCase();

                      return (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between gap-2.5 rounded-xl border p-2.5 text-xs ${
                            isSelected
                              ? 'border-emerald-400/60 bg-emerald-950/30'
                              : 'border-[#5B91A3]/25 bg-[#131B2B]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerAvatar player={p} size="sm" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="truncate font-bold text-[#CFEAE0]">{p.name}</span>
                                {prevMatch && (
                                  <span className="rounded bg-[#5B91A3]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#CFEAE0] shrink-0">
                                    {activeTeam.shortCode}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#CFEAE0]/70 truncate">
                                {p.role} · {p.isCapped === false ? 'Uncapped (₹4 Cr)' : 'Capped'} · {p.isOverseas ? 'OS' : 'IND'}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={!isSelected && !hypotheticalValid}
                            onClick={() => togglePlayerRetention(p)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold shrink-0 ${
                              isSelected
                                ? 'border border-rose-400/50 bg-rose-950/50 text-rose-200 hover:bg-rose-950/80'
                                : hypotheticalValid
                                  ? 'bg-[#5B91A3] text-[#131B2B] hover:bg-[#70A7B9]'
                                  : 'border border-[#5B91A3]/25 bg-[#2F4A63]/40 text-[#CFEAE0]/45 cursor-not-allowed'
                            }`}
                          >
                            {isSelected ? (
                              <>
                                <UserMinus className="h-3 w-3" />
                                Drop
                              </>
                            ) : (
                              <>
                                <UserPlus className="h-3 w-3" />
                                Retain
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Franchise Retention Ledger */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-[#5B91A3]/35 bg-[#2F4A63] p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#CFEAE0]">
                All Franchises Retention Ledger
              </h2>
              <Lock className="h-4 w-4 text-[#5B91A3]" aria-hidden="true" />
            </div>

            {!allHumanTeamsConfirmed && isHost && (
              <div className="rounded-xl border border-amber-300/40 bg-[#131B2B] px-3 py-2 text-[11px] text-amber-200">
                Waiting on human managers to click Save Retentions, or launch directly to keep confirmed picks.
              </div>
            )}

            <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
              {state.teams.map((t) => (
                <div
                  key={t.id}
                  onClick={() => setActiveTeamId(t.id)}
                  className={`cursor-pointer rounded-xl border p-3 text-xs space-y-2 transition-colors ${
                    activeTeam?.id === t.id
                      ? 'border-[#CFEAE0] bg-[#131B2B]'
                      : 'border-[#5B91A3]/30 bg-[#131B2B]/80 hover:bg-[#131B2B]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamCrest shortCode={t.shortCode} color={t.color} size="sm" />
                      <div className="min-w-0">
                        <div className="truncate font-bold text-[#CFEAE0]">{t.name}</div>
                        <div className="text-[11px] text-[#CFEAE0]/70">
                          {t.controlType === 'bot' ? 'AI Auto-Retained' : t.retentionsConfirmed ? 'Confirmed' : 'Drafting...'}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono-num shrink-0">
                      <div className="font-bold text-[#5B91A3]">{formatLakhsCompact(t.purse)}</div>
                      <div className="text-[10px] text-emerald-300">
                        {t.retainedCount} Ret · {t.rtmCards} RTM
                      </div>
                    </div>
                  </div>
                  {t.squad.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1 border-t border-[#5B91A3]/20">
                      {t.squad.map((s) => (
                        <span
                          key={s.player.id}
                          className="rounded border border-[#5B91A3]/30 bg-[#2F4A63]/60 px-1.5 py-0.5 text-[10px] text-[#CFEAE0]"
                        >
                          {s.player.name} ({formatLakhs(s.soldPrice)})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

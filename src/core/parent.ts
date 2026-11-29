// Small calculations for the Parent Corner, kept apart so they can be tested.
import type { Activity, GawinNatinCard, StageId } from '../content/types';
import { addDays } from './dates';
import { masteryLabel } from './mastery';
import type { MasteryLabel } from './mastery';
import type { Progress, Settings } from './save';
import type { DayUsage } from './session';

const STAGE_ORDER: Record<StageId, number> = { A: 0, B: 1 };
const MASTERY_RANK: Record<MasteryLabel, number> = { new: 0, starting: 1, growing: 2, can: 3 };

/** Cards this child may be given now: right level and stage, faith cards only when switched on. */
export function cardsForChild(cards: GawinNatinCard[], settings: Settings): GawinNatinCard[] {
  return cards.filter(
    (c) =>
      c.level <= settings.level &&
      (c.level < settings.level || STAGE_ORDER[c.stage] <= STAGE_ORDER[settings.stage]) &&
      (settings.faith || !c.faith),
  );
}

/** The day a card was last done together, or null. Cards are saved like items, by their id. */
export function cardLastDone(card: GawinNatinCard, progress: Progress): string | null {
  const p = progress.items[card.id];
  return p && p.seen > 0 ? p.last : null;
}

/**
 * Off-screen practice to suggest: cards for skills not yet "Kaya na",
 * the least practised skills first, then cards not done for the longest time.
 */
export function suggestCards(
  cards: GawinNatinCard[], progress: Progress, settings: Settings, max = 4,
): GawinNatinCard[] {
  const weakest = (card: GawinNatinCard) =>
    Math.min(...card.competencies.map((id) => MASTERY_RANK[masteryLabel(progress.competencies[id])]));
  return cardsForChild(cards, settings)
    .map((card, index) => ({ card, index, rank: weakest(card), last: cardLastDone(card, progress) ?? '' }))
    .filter((x) => x.rank < MASTERY_RANK.can)
    .sort((a, b) => a.rank - b.rank || a.last.localeCompare(b.last) || a.index - b.index)
    .slice(0, max)
    .map((x) => x.card);
}

/** Minutes played on each of the last `days` days, oldest first, ending today. */
export function recentPlay(usage: Record<string, DayUsage>, today: string, days = 7): { day: string; minutes: number }[] {
  const out: { day: string; minutes: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = addDays(today, -i);
    out.push({ day, minutes: Math.floor((usage[day]?.seconds ?? 0) / 60) });
  }
  return out;
}

/** Games that only show or do things together, with no question to answer. */
const UNSCORED_ENGINES = ['tap-and-hear', 'sing-and-move', 'gawin-natin'];

/**
 * How many of the skills asked about in Stage A games show "Umuunlad" or
 * "Kaya na". Only a hint for the parent; the app never switches stage itself.
 */
export function stageAReadiness(activities: Activity[], progress: Progress, level: number): { ready: number; total: number } {
  const ids = new Set(
    activities
      .filter((a) => a.level === level && a.stage === 'A' && !UNSCORED_ENGINES.includes(a.engine))
      .flatMap((a) => a.competencies),
  );
  let ready = 0;
  for (const id of ids) if (MASTERY_RANK[masteryLabel(progress.competencies[id])] >= MASTERY_RANK.growing) ready++;
  return { ready, total: ids.size };
}

/** Show the "maybe ready for Stage B" hint when three quarters of the Stage A skills are growing. */
export function suggestStageB(readiness: { ready: number; total: number }): boolean {
  return readiness.total > 0 && readiness.ready / readiness.total >= 0.75;
}

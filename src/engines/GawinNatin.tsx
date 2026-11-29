// Engine 15: Gawin natin ("Let's do it together"). One activity card for a
// grown-up and the child to do together, away from the screen.
// Butil asks the child to call a grown-up, then the card is read aloud.
// The grown-up taps the check mark when they have done it, or the arrow for
// another card. Nothing is scored, nothing can go wrong, and play time does
// not count while the card is open (see `offScreen` in registry.ts).
import { useEffect, useMemo, useRef, useState } from 'react';
import { getCard, getItem } from '../content';
import type { GawinActivity, GawinNatinCard, StageId } from '../content/types';
import { Picture } from '../components/Picture';
import { hasClip, playClip, sfx, stopSpeech } from '../core/audio';
import { t } from '../core/i18n';
import { Arrow, Check, Speaker } from '../draw/Drawn';
import { useAlive } from './Card';
import type { EngineProps } from './types';

const STAGE_ORDER: Record<StageId, number> = { A: 0, B: 1 };

/**
 * The cards this child may see, in today's order: cards not done for the
 * longest time come first. Cards meant for an older stage are left out.
 */
export function cardsForPlay(activity: GawinActivity, stage: StageId, order: string[]): GawinNatinCard[] {
  const allowed = activity.cards.filter((id) => STAGE_ORDER[getCard(id).stage] <= STAGE_ORDER[stage]);
  const first = order.filter((id) => allowed.includes(id));
  const rest = allowed.filter((id) => !first.includes(id));
  return [...first, ...rest].map(getCard);
}

export function GawinNatin({ activity, lang, stage, itemOrder, speak, report, finish }: EngineProps<GawinActivity>) {
  const cards = useMemo(() => cardsForPlay(activity, stage, itemOrder), [activity, stage, itemOrder]);
  const [index, setIndex] = useState(0);
  const alive = useAlive();
  const finished = useRef(false);
  const card = cards.length > 0 ? cards[index % cards.length] : null;

  // Butil's instruction once, then the card is read aloud. A new card is read when it appears.
  useEffect(() => {
    if (!card) {
      finish();
      return;
    }
    let cancelled = false;
    (async () => {
      if (index === 0) await speak(activity.instruction, { pose: 'wave', pictureIfSilent: 'draw:engine:gawin-natin' });
      if (cancelled || !alive.current) return;
      await playClip(lang, card.text);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  if (!card) return null;
  const tile = getItem(card.tile);
  const tileName = t(lang, tile.text);

  const another = () => {
    stopSpeech();
    sfx.tap();
    setIndex((n) => n + 1);
  };

  const done = () => {
    if (finished.current) return;
    finished.current = true;
    stopSpeech();
    // Doing it together counts as having tried these, never as a score.
    report({ competencies: card.competencies, itemId: card.id, firstTry: true, scored: false });
    finish();
  };

  return (
    <div className="engine gawin" data-testid="gawin" data-card={card.id}>
      <div className="gawin-card">
        <span className="gawin-picture"><Picture image={tile.image} label={tileName} /></span>
        <div className="gawin-words">
          <p className="gawin-text" data-testid="gawin-text">{t(lang, card.text)}</p>
          {hasClip(lang, card.text) && (
            <button
              type="button" className="round-button gawin-listen" aria-label={t(lang, 'gawin.listen')}
              data-testid="gawin-listen"
              onClick={() => void playClip(lang, card.text)}
            >
              <Speaker />
            </button>
          )}
        </div>
      </div>
      <div className="gawin-actions">
        {cards.length > 1 && (
          <button type="button" className="gawin-button" data-testid="gawin-another" onClick={another}>
            <span className="gawin-icon"><Arrow /></span>
            <span>{t(lang, 'gawin.another')}</span>
          </button>
        )}
        <button type="button" className="gawin-button gawin-done" data-testid="gawin-done" onClick={done}>
          <span className="gawin-icon"><Check /></span>
          <span>{t(lang, 'gawin.done')}</span>
        </button>
      </div>
    </div>
  );
}

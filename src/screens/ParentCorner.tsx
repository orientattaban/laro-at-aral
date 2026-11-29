// Parent Corner. Reached only through the parent gate.
// This is the one part of the app that needs reading; it is for grown-ups.
import { useEffect, useRef, useState } from 'react';
import { content, getCompetency, getItem, getStage, languageReady } from '../content';
import type { Activity, AreaId, GawinNatinCard, Lang, Sourced, StageId } from '../content/types';
import { Picture } from '../components/Picture';
import { missingClips } from '../core/audio';
import { dayKey } from '../core/dates';
import { t } from '../core/i18n';
import { masteryLabel } from '../core/mastery';
import type { MasteryLabel } from '../core/mastery';
import { cardLastDone, cardsForChild, recentPlay, stageAReadiness, suggestCards, suggestStageB } from '../core/parent';
import type { SaveData, Settings } from '../core/save';
import { emptyProgress } from '../core/save';
import { eligibleActivities } from '../core/scheduler';
import { allowAnotherSession, clampMinutes, newDayUsage, timeState } from '../core/session';
import { makeExport, parseImport } from '../core/storage';
import { store, useSave } from '../core/store';

declare const __APP_VERSION__: string;
declare const __ANDROID_BUILD__: boolean;

type Tab = 'settings' | 'progress' | 'sources' | 'data';
const TABS: Tab[] = ['settings', 'progress', 'sources', 'data'];
const AREAS: AreaId[] = ['language', 'social-emotional', 'cognitive', 'physical', 'character', 'creative'];
const MASTERY_DOTS: Record<MasteryLabel, number> = { new: 0, starting: 1, growing: 2, can: 3 };

export function sessionLimitSeconds(settings: Settings): number {
  const stage = getStage(settings.level, settings.stage);
  const minutes = settings.sessionMinutes ?? stage?.sessionMinutes ?? 10;
  return minutes * 60;
}

function update(change: Partial<Settings>) {
  store.set((d) => ({ ...d, settings: { ...d.settings, ...change } }), true);
}

function activityLabel(activity: Activity, lang: Lang): string {
  const topics = activity.competencies
    .map((id) => getCompetency(id))
    .filter((c) => c !== undefined)
    .map((c) => t(lang, c.title));
  return `${t(lang, `engine.${activity.engine}`)}: ${topics.join(', ')}`;
}

function SettingsTab({ lang }: { lang: Lang }) {
  const settings = useSave((d) => d.settings);
  const today = dayKey();
  const usage = useSave((d) => d.usage[today]) ?? newDayUsage();
  const [allowed, setAllowed] = useState(false);
  const stage = getStage(settings.level, settings.stage);
  const sessionMinutes = settings.sessionMinutes ?? stage?.sessionMinutes ?? 10;
  const state = timeState(usage, sessionLimitSeconds(settings), settings.dailyCapMinutes * 60);
  const iloReady = languageReady('ilo');
  const progress = useSave((d) => d.progress);
  const readiness = stageAReadiness(content.activities, progress, settings.level);

  return (
    <div className="parent-section">
      <label className="field">
        <span>{t(lang, 'parent.name.label')}</span>
        <input
          type="text" maxLength={40} autoComplete="off" value={settings.childName}
          data-testid="child-name"
          onChange={(e) => update({ childName: e.target.value })}
        />
        <small>{t(lang, 'parent.name.help')}</small>
      </label>

      <fieldset className="field">
        <legend>{t(lang, 'parent.level')}</legend>
        <div className="choice-row">
          {content.levels.map((level) => (
            <label key={level.id} className={`choice${level.built ? '' : ' disabled'}`}>
              <input
                type="radio" name="level" disabled={!level.built}
                checked={settings.level === level.id}
                onChange={() => update({ level: level.id })}
              />
              <span>{level.id}. {t(lang, level.name)}{level.built ? '' : ` (${t(lang, 'parent.level.not-built')})`}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>{t(lang, 'parent.stage')}</legend>
        <div className="choice-column">
          {(['A', 'B'] as StageId[]).map((id) => (
            <label key={id} className="choice">
              <input
                type="radio" name="stage" checked={settings.stage === id}
                data-testid={`stage-${id}`}
                onChange={() => update({ stage: id, sessionMinutes: null })}
              />
              <span>{t(lang, `stage.${id}`)}</span>
            </label>
          ))}
        </div>
        {settings.stage === 'A' && suggestStageB(readiness) && (
          <p className="note stage-hint" data-testid="stage-hint">{t(lang, 'parent.stage.ready', readiness)}</p>
        )}
      </fieldset>

      <fieldset className="field">
        <legend>{t(lang, 'parent.language')}</legend>
        <div className="choice-row">
          {(['fil', 'en', 'ilo'] as Lang[]).map((id) => {
            const disabled = id === 'ilo' && !iloReady;
            return (
              <label key={id} className={`choice${disabled ? ' disabled' : ''}`}>
                <input
                  type="radio" name="language" disabled={disabled}
                  checked={settings.language === id}
                  data-testid={`lang-${id}`}
                  onChange={() => update({ language: id })}
                />
                <span>{disabled ? t(lang, 'lang.ilo.empty') : t(lang, `lang.${id}`)}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="field-pair">
        <label className="field">
          <span>{t(lang, 'parent.session')}</span>
          <input
            type="number" inputMode="numeric" min={1} max={30} value={sessionMinutes}
            data-testid="session-minutes"
            onChange={(e) => update({ sessionMinutes: clampMinutes(Number(e.target.value), 1, 30) })}
          />
        </label>
        <label className="field">
          <span>{t(lang, 'parent.daily')}</span>
          <input
            type="number" inputMode="numeric" min={5} max={60} value={settings.dailyCapMinutes}
            data-testid="daily-minutes"
            onChange={(e) => update({ dailyCapMinutes: clampMinutes(Number(e.target.value), 5, 60) })}
          />
        </label>
      </div>
      <p className="note">{t(lang, 'parent.time.why')}</p>

      <div className="field">
        <p data-testid="played-today">{t(lang, 'parent.today', { min: Math.floor(usage.seconds / 60) })}</p>
        {state !== 'ok' && (
          <button
            type="button" className="parent-action" data-testid="allow-more"
            onClick={() => {
              store.set((d) => ({
                ...d,
                usage: {
                  ...d.usage,
                  [today]: allowAnotherSession(
                    d.usage[today] ?? newDayUsage(), sessionLimitSeconds(d.settings), d.settings.dailyCapMinutes * 60,
                  ),
                },
              }), true);
              setAllowed(true);
            }}
          >
            {t(lang, 'parent.allow-more')}
          </button>
        )}
        {allowed && <p className="note" role="status">{t(lang, 'parent.allow-more.done')}</p>}
      </div>

      <label className="toggle">
        <input type="checkbox" checked={settings.faith} data-testid="faith" onChange={(e) => update({ faith: e.target.checked })} />
        <span>{t(lang, 'parent.faith')}: {t(lang, settings.faith ? 'parent.on' : 'parent.off')}</span>
      </label>
      <label className="toggle">
        <input type="checkbox" checked={settings.captions} data-testid="captions" onChange={(e) => update({ captions: e.target.checked })} />
        <span>{t(lang, 'parent.captions')}: {t(lang, settings.captions ? 'parent.on' : 'parent.off')}</span>
      </label>
    </div>
  );
}

/** A day like "2026-11-29" as "Sab, Nob 29" or "Sat, Nov 29", using the phone's own calendar names. */
export function formatDay(key: string, lang: Lang): string {
  const [y, m, d] = key.split('-').map(Number);
  try {
    return new Date(y, m - 1, d).toLocaleDateString(lang === 'en' ? 'en-PH' : 'fil-PH', {
      weekday: 'short', month: 'short', day: 'numeric',
    });
  } catch {
    return key;
  }
}

function PracticeCard({ card, lang, last }: { card: GawinNatinCard; lang: Lang; last: string | null }) {
  const tile = getItem(card.tile);
  return (
    <li className="practice-card" data-testid="practice-card" data-card={card.id}>
      <span className="practice-picture"><Picture image={tile.image} label={t(lang, tile.text)} /></span>
      <span className="practice-words">
        <span>{t(lang, card.text)}</span>
        <small>{last ? t(lang, 'parent.practice.last', { date: formatDay(last, lang) }) : t(lang, 'parent.practice.never')}</small>
      </span>
    </li>
  );
}

function ProgressTab({ lang }: { lang: Lang }) {
  const progress = useSave((d) => d.progress);
  const settings = useSave((d) => d.settings);
  const usage = useSave((d) => d.usage);
  const competencies = content.competencies.filter((c) => c.level <= settings.level);
  const suggested = suggestCards(content.cards, progress, settings);
  const allCards = cardsForChild(content.cards, settings);
  const week = recentPlay(usage, dayKey());
  const barMax = Math.max(settings.dailyCapMinutes, ...week.map((w) => w.minutes), 1);

  return (
    <div className="parent-section">
      <p className="note">{t(lang, 'parent.progress.help')}</p>
      {AREAS.map((area) => {
        const list = competencies.filter((c) => c.area === area);
        if (list.length === 0) return null;
        return (
          <div key={area} className="progress-area">
            <h3>{t(lang, `area.${area}`)}</h3>
            <ul className="progress-list">
              {list.map((c) => {
                const label = masteryLabel(progress.competencies[c.id]);
                return (
                  <li key={c.id} data-testid="competency" data-competency={c.id} data-mastery={label}>
                    <span className="progress-name">{t(lang, c.title)}</span>
                    <span className="progress-dots" aria-hidden="true">
                      {[1, 2, 3].map((n) => <i key={n} className={n <= MASTERY_DOTS[label] ? 'on' : ''} />)}
                    </span>
                    <span className="progress-label">{t(lang, `mastery.${label}`)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      <h3>{t(lang, 'parent.practice')}</h3>
      <p className="note">{t(lang, 'parent.practice.help')}</p>
      <ul className="practice-list" data-testid="practice">
        {suggested.map((card) => (
          <PracticeCard key={card.id} card={card} lang={lang} last={cardLastDone(card, progress)} />
        ))}
      </ul>
      <details className="parent-more">
        <summary>{t(lang, 'parent.practice.all', { count: allCards.length })}</summary>
        <ul className="practice-list">
          {allCards.map((card) => (
            <PracticeCard key={card.id} card={card} lang={lang} last={cardLastDone(card, progress)} />
          ))}
        </ul>
      </details>

      <h3>{t(lang, 'parent.week')}</h3>
      <ul className="week-list" data-testid="week">
        {week.map(({ day, minutes }) => (
          <li key={day} data-day={day} data-minutes={minutes}>
            <span className="week-day">{formatDay(day, lang)}</span>
            <span className="week-bar" aria-hidden="true">
              <i style={{ width: `${Math.round((minutes / barMax) * 100)}%` }} />
            </span>
            <span className="week-minutes">{t(lang, 'parent.week.minutes', { min: minutes })}</span>
          </li>
        ))}
      </ul>
      <p className="note">{t(lang, 'parent.week.help')}</p>
    </div>
  );
}

function StatusMark({ status, lang }: { status: string; lang: Lang }) {
  const verified = status === 'verified';
  return (
    <span className={`status ${verified ? 'status-ok' : 'status-review'}`}>
      <b aria-hidden="true">{verified ? '✓' : '?'}</b> {t(lang, verified ? 'sources.verified' : 'sources.review')}
    </span>
  );
}

function SourceRow({ title, thing, lang, testId }: { title: string; thing: Sourced; lang: Lang; testId: string }) {
  const doc = content.sources[thing.source.doc];
  return (
    <li data-testid={testId} data-status={thing.status}>
      <div className="source-title">{title}</div>
      <div className="source-ref">
        {doc?.publisher}
        {thing.source.page !== null ? `, ${t(lang, 'sources.page')} ${thing.source.page}` : ''}
        : {thing.source.ref}
      </div>
      <StatusMark status={thing.status} lang={lang} />
    </li>
  );
}

function SourcesTab({ lang }: { lang: Lang }) {
  const settings = useSave((d) => d.settings);
  const activities = eligibleActivities(content.activities, { ...settings, stage: 'B', faith: true });
  // Every stage and the faith cards too, so the parent can see what exists before switching it on.
  const cards = content.cards.filter((c) => c.level <= settings.level);
  const competencies = content.competencies.filter((c) => c.level <= settings.level);
  return (
    <div className="parent-section">
      <p className="note">{t(lang, 'sources.help')}</p>
      <h3>{t(lang, 'sources.documents')}</h3>
      <ul className="source-docs">
        {Object.entries(content.sources).map(([id, doc]) => (
          <li key={id}><b>{doc.title}</b><br />{doc.publisher}</li>
        ))}
      </ul>
      <h3>{t(lang, 'sources.lessons')}</h3>
      <ul className="source-list">
        {activities.map((activity) => (
          <SourceRow key={activity.id} title={activityLabel(activity, lang)} thing={activity} lang={lang} testId="source-row" />
        ))}
      </ul>
      <h3>{t(lang, 'sources.cards')}</h3>
      <ul className="source-list">
        {cards.map((card) => (
          <SourceRow key={card.id} title={t(lang, card.text)} thing={card} lang={lang} testId="source-card" />
        ))}
      </ul>
      <h3>{t(lang, 'sources.competencies')}</h3>
      <ul className="source-list">
        {competencies.map((c) => (
          <SourceRow key={c.id} title={`${t(lang, c.title)} (${t(lang, `area.${c.area}`)})`} thing={c} lang={lang} testId="source-competency" />
        ))}
      </ul>
      <details className="parent-more">
        <summary>{t(lang, 'sources.items', { count: content.items.length })}</summary>
        <ul className="source-list">
          {content.items.map((item) => (
            <SourceRow key={item.id} title={t(lang, item.text)} thing={item} lang={lang} testId="source-item" />
          ))}
        </ul>
      </details>
    </div>
  );
}

function DataTab({ lang }: { lang: Lang }) {
  const [message, setMessage] = useState('');
  const [confirming, setConfirming] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const missing = missingClips().length;
  const [offlineReady, setOfflineReady] = useState<boolean | null>(null);

  // Has the app finished storing all its files on this device?
  useEffect(() => {
    // Inside the Android app every file is already on the phone.
    if (__ANDROID_BUILD__) {
      setOfflineReady(true);
      return;
    }
    if (!('serviceWorker' in navigator)) {
      setOfflineReady(false);
      return;
    }
    let cancelled = false;
    void navigator.serviceWorker.getRegistration().then((registration) => {
      if (!cancelled) setOfflineReady(!!registration?.active);
    });
    return () => { cancelled = true; };
  }, []);

  const exportFile = () => {
    const text = makeExport(store.get(), __APP_VERSION__);
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `laro-at-aral-progreso-${dayKey()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    const data: SaveData | null = parseImport(await file.text(), content.dailyCapMinutes);
    if (!data) {
      setMessage(t(lang, 'parent.import.fail'));
      return;
    }
    await store.replace(data);
    setMessage(t(lang, 'parent.import.ok'));
  };

  const reset = async () => {
    // Erases progress and play-time records. Settings (name, language, limits) are kept.
    store.set((d) => ({ ...d, progress: emptyProgress(), usage: {} }), true);
    setConfirming(false);
    setMessage(t(lang, 'parent.reset.done'));
  };

  return (
    <div className="parent-section">
      <button type="button" className="parent-action" data-testid="export" onClick={exportFile}>
        {t(lang, 'parent.export')}
      </button>
      <button type="button" className="parent-action" data-testid="import" onClick={() => fileInput.current?.click()}>
        {t(lang, 'parent.import')}
      </button>
      <input
        ref={fileInput} type="file" accept="application/json,.json" hidden data-testid="import-file"
        onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ''; }}
      />
      {!confirming ? (
        <button type="button" className="parent-action danger" data-testid="reset" onClick={() => setConfirming(true)}>
          {t(lang, 'parent.reset')}
        </button>
      ) : (
        <div className="confirm" role="alertdialog" aria-label={t(lang, 'parent.reset.confirm')}>
          <p>{t(lang, 'parent.reset.confirm')}</p>
          <button type="button" className="parent-action danger" data-testid="reset-yes" onClick={() => void reset()}>
            {t(lang, 'parent.reset.yes')}
          </button>
          <button type="button" className="parent-action" onClick={() => setConfirming(false)}>
            {t(lang, 'parent.reset.no')}
          </button>
        </div>
      )}
      <p className="note" role="status" data-testid="data-message">{message}</p>
      <p className="note">{t(lang, 'parent.version')}: {__APP_VERSION__}</p>
      {offlineReady !== null && (
        <p className="note" data-testid="offline-status" data-ready={offlineReady}>
          {t(lang, offlineReady ? 'parent.offline.ready' : 'parent.offline.not-yet')}
        </p>
      )}
      {missing > 0 && <p className="note">{t(lang, 'parent.missing-audio', { count: missing })}</p>}
    </div>
  );
}

export function ParentCorner({ onBack }: { onBack: () => void }) {
  const lang = useSave((d) => d.settings.language);
  const [tab, setTab] = useState<Tab>('settings');

  return (
    <div className="screen parent" data-testid="parent">
      <header className="parent-header">
        <h1>{t(lang, 'parent.title')}</h1>
        <button type="button" className="parent-action" data-testid="parent-back" onClick={onBack}>
          {t(lang, 'parent.back')}
        </button>
      </header>
      <nav className="parent-tabs">
        {TABS.map((id) => (
          <button
            key={id} type="button" className={tab === id ? 'active' : ''}
            aria-pressed={tab === id} data-testid={`tab-${id}`}
            onClick={() => setTab(id)}
          >
            {t(lang, `parent.tab.${id}`)}
          </button>
        ))}
      </nav>
      <div className="parent-body">
        {tab === 'settings' && <SettingsTab lang={lang} />}
        {tab === 'progress' && <ProgressTab lang={lang} />}
        {tab === 'sources' && <SourcesTab lang={lang} />}
        {tab === 'data' && <DataTab lang={lang} />}
      </div>
    </div>
  );
}

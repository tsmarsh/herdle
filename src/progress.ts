import { scoreChapter, type Scorecard } from './score.js';
import { chapters, lessons } from './story.js';

export const progressKey = 'herdle-journey';

function validChapter(index: number) {
    return Number.isInteger(index) && index >= 0 && index < chapters.length;
}

export function encodeJourney(current: number, finished: Set<number>, scores: Map<number, Scorecard>) {
    // Save a single actual run per chapter. The grade and targets come from the game.
    const best = Object.fromEntries([...scores].map(([chapter, { elapsedTicks, clicks, dogsUsed }]) =>
        [chapter, { elapsedTicks, clicks, dogsUsed }]));
    return JSON.stringify({ current, chapters: [...finished], best });
}

type SavedRun = Pick<Scorecard, 'elapsedTicks' | 'clicks' | 'dogsUsed'>;

function progress(current: number, completed: number[], saved?: Record<number, SavedRun>) {
    const finished = new Set(completed.filter(validChapter));
    const next = chapters.findIndex((_, i) => !finished.has(i));
    const best = new Map<number, Scorecard>();
    for (const chapter of finished) {
        const run = saved?.[chapter];
        if (!run || run.dogsUsed > lessons[chapter].team) continue;
        if ([run.elapsedTicks, run.clicks, run.dogsUsed].every(n => Number.isSafeInteger(n) && n > 0)) {
            best.set(chapter, scoreChapter(chapter, run));
        }
    }
    return { current: validChapter(current) ? current : Math.max(0, next), finished, best };
}

export function restoreJourney(read: (key: string) => string | null) {
    function item(key: string) {
        try { return JSON.parse(read(key) ?? 'null'); }
        catch { return null; }
    }
    const saved = item(progressKey);
    if (Array.isArray(saved?.chapters)) return progress(saved.current, saved.chapters, saved.best);

    // Both previous pickers listed 15 other fields before the story. If
    // one was selected, resume at the first unfinished story chapter.
    const location = item('herdle-current');
    const completed = item('herdle-chapters');
    const marks: number[] = Array.isArray(completed) ? completed.filter(validChapter) : [];
    const current = Array.isArray(location) && Number.isInteger(location[0]) ? location[0] - 15 : -1;

    // Map the seven original chapters by skill. The old homecoming
    // continues into the next lesson and doesn't complete the finale.
    const original = [0, 3, 4, 7, 9, 10];
    if (item('herdle-route-version') !== 2 && current <= original.length && marks.every(i => i <= original.length)) {
        const lessons = marks.filter(i => i < original.length).map(i => original[i]);
        return progress(current < 0 ? -1 : original[current] ?? 11, lessons);
    }
    return progress(current, marks);
}

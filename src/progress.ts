import { scoreChapter, type Scorecard } from './score.js';
import { chapters, lessons } from './story.js';

export const progressKey = 'herdle-journey';

function validChapter(index: number) {
    return Number.isInteger(index) && index >= 0 && index < chapters.length;
}

type Scores = Map<number, Scorecard>;
type SavedRun = Pick<Scorecard, 'elapsedTicks' | 'dogsUsed'> & { clicks?: number };

export function encodeJourney(current: number, finished: Set<number>, scores: Scores, silverScores?: Scores) {
    // Keep one actual run per chapter for each control scheme. Derive grades on load.
    const best = Object.fromEntries([...scores].map(([chapter, { elapsedTicks, clicks, dogsUsed }]) =>
        [chapter, { elapsedTicks, clicks, dogsUsed }]));
    const silver = silverScores?.size ? Object.fromEntries([...silverScores].map(([chapter, { elapsedTicks, dogsUsed }]) =>
        [chapter, { elapsedTicks, dogsUsed }])) : undefined;
    return JSON.stringify({ current, chapters: [...finished], best, silver });
}

function restoreScores(finished: Set<number>, saved: Record<number, SavedRun> | undefined, silver: boolean) {
    const scores: Scores = new Map();
    for (const chapter of finished) {
        const run = saved?.[chapter];
        if (!run) continue;
        const { elapsedTicks, dogsUsed, clicks = 0 } = run;
        if (![elapsedTicks, dogsUsed].every(n => Number.isSafeInteger(n) && n > 0)) continue;
        if (dogsUsed > lessons[chapter].team) continue;
        if (!silver && (!Number.isSafeInteger(clicks) || clicks <= 0)) continue;
        scores.set(chapter, scoreChapter(chapter, { elapsedTicks, dogsUsed, clicks, silver }));
    }
    return scores;
}

function progress(current: number, completed: number[], saved?: Record<number, SavedRun>, savedSilver?: Record<number, SavedRun>) {
    const finished = new Set(completed.filter(validChapter));
    const next = chapters.findIndex((_, i) => !finished.has(i));
    const best = restoreScores(finished, saved, false);
    const silver = restoreScores(finished, savedSilver, true);
    return { current: validChapter(current) ? current : Math.max(0, next), finished, best, silver };
}

export function restoreJourney(read: (key: string) => string | null) {
    function item(key: string) {
        try { return JSON.parse(read(key) ?? 'null'); }
        catch { return null; }
    }
    const saved = item(progressKey);
    if (Array.isArray(saved?.chapters)) return progress(saved.current, saved.chapters, saved.best, saved.silver);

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

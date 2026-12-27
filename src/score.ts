interface Run {
    silver?: boolean;
    elapsedTicks: number;
    clicks: number;
    dogsUsed: number;
}

export interface Par {
    seconds: number;
    clicks: number;
    dogs: number;
}

export interface Scorecard extends Run {
    sheep: number;
    parSeconds: number;
    parClicks: number;
    parDogs: number;
}

// Seconds, orders and distinct dogs, in story order.
const targets: [number, number, number][] = [
    [8, 2, 1],   // Caught in the Storm
    [14, 4, 1],  // A Flash of Ginger
    [14, 4, 1],  // The Long Hedge
    [17, 5, 1],  // The Old Orchard
    [10, 3, 1],  // By the Brook
    [14, 5, 1],  // Across the Lane
    [24, 8, 1],  // The Stone Wall
    [35, 14, 1], // The Switchback
    [15, 3, 2],  // Two Distant Barks
    [22, 8, 2],  // Clover Field
    [15, 5, 2],  // The Open Gate
    [30, 10, 2], // The Shortcut
    [24, 8, 1],  // Wait for Me
    [30, 9, 1],  // Woolly Parade
    [14, 4, 1],  // Soft Paws
    [35, 9, 1],  // The Shy Lamb
    [16, 5, 1],  // The Rising Brook
    [28, 8, 1],  // The Flood Meadow
    [22, 6, 3],  // Two Gaps
    [65, 17, 4], // Changing Watch
    [35, 9, 1],  // The Quiet Fold
    [30, 9, 2],  // The Broken Ford
    [75, 18, 4], // The Last Pasture
    [20, 5, 2],  // A Rustle in the Grass
    [32, 8, 3],  // Moonlit Brook
    [45, 12, 4], // The Honey Tree
    [22, 6, 1],  // Chalk and Coal
    [42, 12, 1], // Between Friends
    [60, 16, 2], // The Breakfast Bell
];

export function chapterPar(chapter: number): Par {
    const [seconds, clicks, dogs] = targets[chapter];
    return { seconds, clicks, dogs };
}

export function scoreChapter(chapter: number, run: Run): Scorecard {
    return scoreRun(chapterPar(chapter), run);
}

// Every finish earns a sheep. Speed and economical handling are independent.
export function scoreRun(par: Par, { elapsedTicks, clicks, dogsUsed, silver }: Run): Scorecard {
    const { seconds: parSeconds, clicks: parClicks, dogs: parDogs } = par;
    const quick = elapsedTicks <= parSeconds * 60;
    const efficient = dogsUsed <= parDogs && (silver || clicks <= parClicks);
    const sheep = 1 + Number(quick) + Number(efficient);
    const card = { sheep, elapsedTicks, clicks, dogsUsed, parSeconds, parClicks, parDogs };
    return silver ? { ...card, silver, clicks: 0 } : card;
}

export function betterScore(candidate: Scorecard, best?: Scorecard): boolean {
    if (!best) return true;
    if (candidate.sheep !== best.sheep) return candidate.sheep > best.sheep;
    if (candidate.elapsedTicks !== best.elapsedTicks) return candidate.elapsedTicks < best.elapsedTicks;
    if (!candidate.silver && candidate.clicks !== best.clicks) return candidate.clicks < best.clicks;
    return candidate.dogsUsed < best.dogsUsed;
}

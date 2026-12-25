import { Dog, SheepState } from './entities.js';
import { chapters, type Journey, weatherForChapter } from './story.js';
import { createSession } from './session.js';
import Renderer from './renderer.js';
import { LEVELS } from './levels.js';
import Vector from './vector.js';
import { GameConfig, loadConfig, saveConfig, DEFAULT_CONFIG } from './config.js';

import SoundEngine from './sound.js';

const element = (id: string) => document.getElementById(id)!;
const dialog = (id: string) => element(id) as HTMLDialogElement;

const opening = {
    title: 'The Way Home', action: 'Find Shep',
    passage: 'Thunder rattles the barn. The storm has scattered the four sheepdogs across the farm. Through the rain, Ace hears a woof from the haystack.'
};
const route = [
    {
        title: 'There’s Shep!', action: 'Follow Shep', lesson: 'Move one dog',
        passage: 'Shep sneezes out a mouthful of straw. A bark carries on the wind and he races into the orchard. Can Ace follow him through the rain?'
    },
    {
        title: 'A tiny bleat', action: 'Help the lamb', lesson: 'Steer around obstacles',
        passage: 'The clouds are breaking. Shep trots ahead to sniff out the others. Between the last few raindrops, Ace hears a tiny bleat by the brook.'
    },
    {
        title: 'A long, cool drink', action: 'Round the rocks', lesson: 'Guide one sheep',
        passage: 'The lamb dips her nose in the trough. Across the lane, her brother is stranded behind a tumble of rocks.'
    },
    {
        title: 'Back together', action: 'Search in pairs', lesson: 'Turn a sheep around rocks',
        passage: 'The lambs tuck into the clover. Shep comes racing back. He’s heard two barks, one at each end of the field!'
    },
    {
        title: 'Four tails wagging', action: 'Guard the gap', lesson: 'Switch between two dogs',
        passage: 'Duke and Fido are safe! They stay with the lambs while Ace and Shep help one last ewe. Her favourite escape route is still wide open.'
    },
    {
        title: 'Everyone’s safe', action: 'Head home', lesson: 'Guard and herd together',
        passage: 'With one dog guarding the gap and the other at her heels, the ewe settles in for supper. A light comes on at the farmhouse.'
    },
    {
        title: 'Home at last', action: 'Play again', lesson: 'Move the whole pack',
        passage: 'Three sheep have grass and water. Four muddy dogs curl up by the fire. As the rain starts again, nobody stirs.'
    }
];

function readProgress(key: string): number[] {
    try {
        const saved = JSON.parse(localStorage.getItem(key) || '[]');
        if (Array.isArray(saved)) return saved.filter(Number.isInteger);
    } catch { /* Play without progress when storage is unavailable. */ }
    return [];
}

function saveProgress(key: string, values: Iterable<number>): void {
    try {
        localStorage.setItem(key, JSON.stringify([...values]));
    } catch {
        element('save-warning').textContent = 'Progress could not be saved on this device.';
    }
}

class Game {
    private canvas: HTMLCanvasElement;
    private renderer: Renderer;
    private session!: ReturnType<typeof createSession>;
    private activeDogs: Dog[] = [];
    private keysPressed: Record<string, boolean> = {};
    private lastTime?: number;
    private sceneTime = 0;
    private currentLevelIndex = 0;
    private levelComplete = false;
    private currentLevelName = '';
    private config = loadConfig();
    private completedLevels = new Set(readProgress('herdle-completed'));
    private completedChapters = new Set(readProgress('herdle-chapters'));
    private sound = new SoundEngine();
    private audioEnabled = false;
    private coarsePointer = matchMedia('(pointer: coarse)');
    private worldWidth = 1200;
    private worldHeight = 900;

    constructor() {
        this.canvas = element('game-canvas') as HTMLCanvasElement;
        this.renderer = new Renderer(this.canvas, this.worldWidth, this.worldHeight);
        this.setupInput();
        this.setupConfigUI();
        element('levels').addEventListener('click', () => this.showLevelSelect());
        element('story-mode').addEventListener('click', () => this.populatePicker(true));
        element('classic-mode').addEventListener('click', () => this.populatePicker(false));
        element('pause').addEventListener('click', () => this.pause());
        element('resume').addEventListener('click', () => dialog('paused').close());
        element('restart').addEventListener('click', () => {
            dialog('paused').close();
            this.loadLevel(this.currentLevelIndex);
        });
        element('story-action').addEventListener('click', () => {
            if (this.levelComplete) this.loadLevel(this.nextChapter());
            else this.enterField();
        });
        for (const modal of document.querySelectorAll('dialog')) {
            modal.querySelector('.close')?.addEventListener('click', () => modal.close());
            modal.addEventListener('click', e => {
                if (e.target === modal && modal.id !== 'complete') {
                    const r = modal.getBoundingClientRect();
                    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
                }
            });
            modal.addEventListener('close', () => this.updateView());
        }
        dialog('complete').addEventListener('cancel', e => e.preventDefault());
        element('continue').addEventListener('click', () => {
            dialog('complete').close();
            this.showLevelSelect();
        });
        window.addEventListener('resize', () => this.resize());
        document.addEventListener('visibilitychange', () => {
            this.lastTime = undefined;
            this.updateRain();
        });
        window.addEventListener('focus', () => this.updateRain());
        window.addEventListener('blur', () => this.updateRain());
        const [saved] = readProgress('herdle-current');
        this.loadLevel(saved >= 0 && saved < LEVELS.length + chapters.length ? saved : LEVELS.length);
        document.fonts.ready.then(() => this.resize());
        requestAnimationFrame((t) => this.loop(t));
    }

    private nextChapter(): number {
        return LEVELS.length + (this.session.chapter + 1) % chapters.length;
    }

    private loadLevel(index: number): void {
        this.currentLevelIndex = index;
        this.session = createSession(index, this.config);
        const { chapter, journey, dogs } = this.session;
        this.activeDogs = dogs.filter(dog => !journey?.lostDogs.includes(dog));
        this.currentLevelName = journey ? chapters[chapter] + ' · The Way Home' : LEVELS[index].name;
        this.levelComplete = false;
        this.keysPressed = {};
        this.renderer.aim = null;
        this.renderer.zoomed = false;
        element('zoom').setAttribute('aria-pressed', 'false');
        document.body.dataset.chapter = String(chapter);
        document.body.dataset.weather = weatherForChapter(chapter);
        element('level-number').textContent = journey ? 'Ch. ' + (chapter + 1) : 'Level ' + (index + 1);
        element('level-name').textContent = journey ? chapters[chapter] : LEVELS[index].name.split(': ')[1];
        element('levels').setAttribute('aria-label', 'Choose a chapter or level. Current: ' + this.currentLevelName);
        element('hud').replaceChildren(...this.activeDogs.map(dog => {
            const button = document.createElement('button');
            button.id = 'dog-' + dog.id;
            button.className = 'dog';
            button.innerHTML = '<svg aria-hidden="true"><use href="#dog"/></svg>' + dog.name + ' <kbd>' + dog.key.toUpperCase() + '</kbd>';
            button.addEventListener('click', () => this.toggleDog(dog));
            return button;
        }));
        this.updateHUD();
        this.updateScore(0, 0);
        if (chapter === 0) this.showStory(opening);
        else this.enterField();
        saveProgress('herdle-current', [index]);
    }

    private showStory(beat: typeof opening): void {
        element('story-title').textContent = beat.title;
        element('story-passage').textContent = beat.passage;
        element('story-action').textContent = beat.action;
        element('story-card').hidden = false;
        element('hud').hidden = element('controls-hint').hidden = true;
        this.updateView();
        this.resize();
        element('story-action').focus();
    }

    private enterField(): void {
        element('story-card').hidden = true;
        element('hud').hidden = element('controls-hint').hidden = false;
        this.canvas.focus();
        this.updateView();
        this.resize();
    }

    private resize(): void {
        this.renderer.resize(this.activeDogs.find(d => d.selected)?.pos ?? this.activeDogs[0].pos);
    }

    private updateRain(): void {
        if (!this.audioEnabled) return;
        const muted = document.hidden || !document.hasFocus() || document.querySelector('dialog[open]');
        this.sound.setWeather(muted ? 'clear' : weatherForChapter(this.session.chapter));
    }

    private updateView(): void {
        this.updateRain();
        const story = !element('story-card').hidden && element('story-title').textContent;
        document.title = (document.querySelector('dialog[open] h2')?.textContent || story || this.currentLevelName) + ' · Herdle';
    }

    private updateScore(penned: number, fallen: number): void {
        const { chapter, journey, sheep } = this.session;
        let score = penned + ' / ' + (sheep.length - fallen);
        let label = ' sheep penned';
        if (journey?.home) {
            score = penned + ' / 4';
            label = ' dogs home';
        } else if (journey?.lostDogs.length) {
            if (chapter === 1) {
                score = Number(this.levelComplete) + ' / 1';
                label = ' orchard crossed';
            } else {
                const found = journey.arrived;
                score = (this.activeDogs.length + found) + ' / 4';
                label = ' dogs together';
            }
        }
        if (element('score').textContent !== score) element('score').textContent = score;
        if (element('score-label').textContent !== label) {
            element('score-label').textContent = label;
            element('score-icon').setAttribute('href', sheep.length ? '#sheep' : '#dog');
        }
    }

    private updateHUD(): void {
        for (const dog of this.activeDogs) {
            element('dog-' + dog.id).setAttribute('aria-pressed', String(dog.selected));
        }
        this.updateHint();
    }

    // The clues follow the dogs, even when the player chooses Shep to go first.
    private pairHint(journey: Journey, selected: Dog[], action: string): string {
        const waiting = journey.guard ?? journey.lostDogs.map(friend => journey.rescuer(friend)).find(Boolean);
        const moving = this.activeDogs.find(dog => dog !== waiting)!;
        if (waiting) {
            if (waiting.selected) {
                const next = moving.selected ? '' : ' Then ' + action.toLowerCase() + ' ' + moving.name + '.';
                return action + ' ' + waiting.name + ' to leave him here.' + next;
            }
            if (!moving.selected) return action + ' ' + moving.name + ' to move him on his own.';
            if (!journey.gap) return 'Leave ' + waiting.name + ' here. Send ' + moving.name + ' to the other heart.';
            if (!journey.guidePoint) return 'Hold the gap until the ewe is safe.';
            return 'Keep ' + waiting.name + ' at the gap. Send ' + moving.name + ' to the paw behind the ewe.';
        }
        if (!selected.length) return 'Choose one dog to move first.';
        if (selected.length > 1) return action + ' Shep to leave just Ace selected.';
        if (!journey.gap) return 'Send ' + selected[0].name + ' around the rocks to one heart. Leave the other for ' +
            this.activeDogs.find(dog => dog !== selected[0])!.name + '.';
        if (this.session.sheep[0].state === SheepState.SPOOKED) return 'She’s making for the gap! Send a dog to the blue shield.';
        return 'Send ' + selected[0].name + ' to guard the gap marked by the blue shield.';
    }

    private hint(): string {
        const { chapter, journey } = this.session;
        const selected = this.activeDogs.filter(d => d.selected);
        const action = this.coarsePointer.matches ? 'Tap' : 'Click';
        if (journey && this.activeDogs.length === 2) return this.pairHint(journey, selected, action);
        if (!selected.length) return 'Choose a dog to move.';
        if (!journey) return action + ' the field to move ' + (selected.length > 1 ? 'your dogs' : selected[0].name);
        switch (chapter) {
            case 0: return action + ' the grass to move Ace. Aim for the heart above Shep.';
            case 1: return journey.guidePoint ? action + ' each gold paw to steer Ace around the apple trees.'
                : 'Now ' + action.toLowerCase() + ' the heart to reach Shep.';
            case 2: return journey.guidePoint ? 'Sheep move away from dogs. ' + action + ' the gold paw behind the lamb.'
                : 'That’s it! The lamb is heading for the pen.';
            case 3: return journey.guidePoint ? 'To turn the lamb, move Ace to each new gold paw behind him.'
                : 'Watch where the lamb stops. Then move Ace behind him again.';
            default: return selected.length < 4 ? 'Select all four dogs to bring the pack home.'
                : action + ' the grass by the front door to bring the pack home.';
        }
    }

    private updateHint(): void {
        const message = this.hint() + (this.renderer.zoomed ? ' · Drag to pan' : '');
        const hint = element('controls-hint');
        if (hint.textContent !== message) hint.textContent = message;
    }

    private toggleDog(dog: Dog): void {
        dog.selected = !dog.selected;
        this.updateHUD();
    }

    private moveDogs(p: Vector): void {
        const sent = this.session.move(p.x, p.y);
        if (sent.length && !element('story-card').hidden) this.enterField();
        for (const dog of sent) this.sound.dogAck(dog.id);
    }

    private pause(): void {
        dialog('paused').showModal();
        this.updateView();
    }

    private setupInput(): void {
        const enableRain = () => {
            this.audioEnabled = true;
            this.updateRain();
        };
        window.addEventListener('click', enableRain, { once: true });
        window.addEventListener('keydown', enableRain, { once: true });
        window.addEventListener('keydown', e => {
            if (document.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey) return;
            if (e.key === 'Escape') return this.openConfig();
            const key = e.key.toLowerCase();
            if (key === 'p' && !e.repeat) return this.pause();
            if (this.levelComplete) return;
            if (this.activeDogs.some(d => d.key === key)) {
                this.keysPressed[key] = true;
                this.activeDogs.forEach(d => d.selected = !!this.keysPressed[d.key]);
                this.updateHUD();
            }
        });
        window.addEventListener('keyup', e => delete this.keysPressed[e.key.toLowerCase()]);
        window.addEventListener('blur', () => this.keysPressed = {});
        this.canvas.addEventListener('keydown', e => {
            if (this.levelComplete) return;
            if (e.key === 'Enter' && this.renderer.aim) {
                this.moveDogs(this.renderer.aim);
                this.renderer.aim = null;
            }
            if (!e.key.startsWith('Arrow')) return;
            e.preventDefault();
            const pos = this.renderer.aim ?? this.activeDogs.find(d => d.selected)?.pos ?? this.activeDogs[0].pos;
            const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
            const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
            this.renderer.aim = new Vector(Math.max(0, Math.min(this.worldWidth, pos.x + dx * 25)),
                Math.max(0, Math.min(this.worldHeight, pos.y + dy * 25)));
            this.renderer.follow(this.renderer.aim);
        });
        const zoom = element('zoom');
        zoom.addEventListener('click', () => {
            this.renderer.zoomed = !this.renderer.zoomed;
            this.updateHUD();
            zoom.setAttribute('aria-pressed', String(this.renderer.zoomed));
            this.resize();
        });
        let start = new Vector(), last = new Vector(), dragged = false;
        this.canvas.addEventListener('pointerdown', e => {
            if (!e.isPrimary || e.button !== 0) return;
            this.canvas.setPointerCapture(e.pointerId);
            this.renderer.aim = null;
            start = last = new Vector(e.clientX, e.clientY);
            dragged = false;
        });
        this.canvas.addEventListener('pointermove', e => {
            if (!this.canvas.hasPointerCapture(e.pointerId)) return;
            const p = new Vector(e.clientX, e.clientY);
            if (p.dist(start) > 8) dragged = true;
            if (dragged && this.renderer.zoomed) this.renderer.pan(p.x - last.x, p.y - last.y);
            last = p;
        });
        this.canvas.addEventListener('pointerup', e => {
            if (dragged || !this.canvas.hasPointerCapture(e.pointerId)) return;
            if (this.levelComplete) return;
            const journey = this.session.journey;
            if (journey) {
                const marker = this.renderer.markerAt(journey, e.clientX, e.clientY);
                if (marker) return this.moveDogs(marker);
            }
            const dog = this.renderer.dogAt(this.activeDogs, e.clientX, e.clientY);
            if (dog && !element('story-card').hidden) this.enterField();
            else if (dog) this.toggleDog(dog);
            else this.moveDogs(this.renderer.screenToWorld(e.clientX, e.clientY));
        });
    }

    private setupConfigUI(): void {
        const btn = document.getElementById('config-btn');
        const applyBtn = document.getElementById('config-apply');
        const resetBtn = document.getElementById('config-reset');

        btn?.addEventListener('click', () => this.openConfig());
        applyBtn?.addEventListener('click', () => this.applyConfig());
        resetBtn?.addEventListener('click', () => this.resetConfig());

        // Wire up live slider value displays
        const sliders = document.querySelectorAll<HTMLInputElement>('#config-modal input[type="range"]');
        for (const slider of sliders) {
            slider.addEventListener('input', () => {
                const display = slider.parentElement?.querySelector('.slider-value');
                if (display) display.textContent = slider.value;
            });
        }
    }

    private showLevelSelect(): void {
        this.populatePicker(!!this.session.journey);
        dialog('level-select').showModal();
        this.updateView();
        element('level-grid').querySelector<HTMLButtonElement>('[aria-current]')?.focus();
    }

    private populatePicker(story: boolean): void {
        element('story-mode').setAttribute('aria-pressed', String(story));
        element('classic-mode').setAttribute('aria-pressed', String(!story));
        const grid = element('level-grid');
        grid.replaceChildren();
        const names = story ? chapters : LEVELS.map(level => level.name.split(': ')[1]);
        const completed = story ? this.completedChapters : this.completedLevels;
        names.forEach((name, i) => {
            const index = story ? i + LEVELS.length : i;
            const card = document.createElement('button');
            if (index === this.currentLevelIndex) card.setAttribute('aria-current', 'true');
            card.className = 'level-card';
            const label = document.createElement('span');
            label.className = 'level-number';
            label.textContent = (story ? 'Chapter ' : 'Level ') + (i + 1) + (completed.has(i) ? ' ✔ Complete' : '');
            card.append(label, name);
            const details = document.createElement('span');
            details.className = 'level-info';
            if (story) {
                details.textContent = route[i].lesson;
            } else {
                const level = LEVELS[i];
                const cliffs = level.setupEnvironment(this.worldWidth, this.worldHeight).cliffs;
                details.textContent = level.numSheep + ' sheep · ' + level.availableDogs.length +
                    (level.availableDogs.length === 1 ? ' dog' : ' dogs') + (cliffs?.length ? ' · cliffs' : '');
            }
            card.append(details);
            card.addEventListener('click', () => {
                dialog('level-select').close();
                this.loadLevel(index);
            });
            grid.appendChild(card);
        });
    }

    private openConfig(): void {
        this.populateConfigUI(this.config);
        dialog('config-modal').showModal();
        this.updateView();
    }

    private populateConfigUI(config: GameConfig): void {
        for (const dc of config.dogs) {
            const setSlider = (trait: string, value: number) => {
                const el = document.getElementById(`${dc.id}-${trait}`) as HTMLInputElement | null;
                if (el) {
                    el.value = String(value);
                    const display = el.parentElement?.querySelector('.slider-value');
                    if (display) display.textContent = String(value);
                }
            };
            setSlider('speed', dc.personality.speed);
            setSlider('obedience', dc.personality.obedience);
            setSlider('distractibility', dc.personality.distractibility);
        }

        const s = config.settings;
        const setGameSlider = (id: string, value: number) => {
            const el = document.getElementById(id) as HTMLInputElement | null;
            if (el) {
                el.value = String(value);
                const display = el.parentElement?.querySelector('.slider-value');
                if (display) display.textContent = String(value);
            }
        };
        setGameSlider('cfg-panic-radius', s.sheepPanicRadius);
        setGameSlider('cfg-flock-radius', s.sheepFlockRadius);
    }

    private readConfigFromUI(): void {
        for (const dc of this.config.dogs) {
            const readSlider = (trait: string): number | null => {
                const el = document.getElementById(`${dc.id}-${trait}`) as HTMLInputElement | null;
                return el ? parseFloat(el.value) : null;
            };
            dc.personality.speed = readSlider('speed') ?? dc.personality.speed;
            dc.personality.obedience = readSlider('obedience') ?? dc.personality.obedience;
            dc.personality.distractibility = readSlider('distractibility') ?? dc.personality.distractibility;
        }

        const readGameSlider = (id: string): number | null => {
            const el = document.getElementById(id) as HTMLInputElement | null;
            return el ? parseFloat(el.value) : null;
        };
        this.config.settings.sheepPanicRadius = readGameSlider('cfg-panic-radius') ?? this.config.settings.sheepPanicRadius;
        this.config.settings.sheepFlockRadius = readGameSlider('cfg-flock-radius') ?? this.config.settings.sheepFlockRadius;
    }

    private applyConfig(): void {
        this.readConfigFromUI();
        try {
            saveConfig(this.config);
        } catch {
            element('save-warning').textContent = 'Settings apply until this window closes.';
        }
        dialog('config-modal').close();
        this.loadLevel(this.currentLevelIndex);
    }

    private resetConfig(): void {
        this.populateConfigUI(DEFAULT_CONFIG);
    }

    private update(dt: number): void {
        const { sheep, chapter, journey } = this.session;
        const moving = this.activeDogs.filter(dog => dog.destination);
        const spooked = sheep.map(s => s.state === SheepState.SPOOKED);
        const { penned, fallen, complete } = this.session.step(dt);
        for (const dog of moving) if (!dog.destination) this.sound.dogDone(dog.id);
        sheep.forEach((s, i) => {
            if (s.state === SheepState.SPOOKED && !spooked[i]) this.sound.scream();
            else if (s.state === SheepState.FLOCKING && Math.random() < 0.003) this.sound.bleat();
        });
        this.levelComplete = complete;
        this.updateScore(penned, fallen);
        if (!complete) {
            if (journey && chapter > 0 && !journey.home) this.updateHint();
            return;
        }
        if (journey) {
            this.completedChapters.add(chapter);
            saveProgress('herdle-chapters', this.completedChapters);
            saveProgress('herdle-current', [this.nextChapter()]);
            this.showStory(route[chapter]);
        } else {
            this.completedLevels.add(this.currentLevelIndex);
            saveProgress('herdle-completed', this.completedLevels);
            element('summary').textContent = penned + ' sheep penned' + (fallen ? ' · ' + fallen + ' fallen' : '');
            dialog('complete').showModal();
            this.updateView();
        }
    }

    private loop(time: number): void {
        if (document.hidden || document.querySelector('dialog[open]')) {
            this.lastTime = undefined;
        } else {
            // Weather continues over the story cards, without catching up after a pause.
            const elapsed = time - (this.lastTime ?? time);
            this.lastTime = time;
            this.sceneTime += elapsed;
            if (elapsed > 0 && !this.levelComplete) this.update(elapsed / 1000);
            const { dogs, sheep, field, chapter, journey } = this.session;
            this.renderer.draw(dogs, sheep, field.obstacles, field.pen, field.cliffs ?? [], this.sceneTime, chapter,
                this.levelComplete ? undefined : journey);
        }
        requestAnimationFrame((t) => this.loop(t));
    }
}

new Game();

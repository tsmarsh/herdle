import { Dog, Sheep, Obstacle, Pen, Cliff, SheepState } from './entities.js';
import Renderer from './renderer.js';
import { LEVELS } from './levels.js';
import Vector from './vector.js';
import { GameConfig, loadConfig, saveConfig, DEFAULT_CONFIG } from './config.js';

import SoundEngine from './sound.js';

const element = (id: string) => document.getElementById(id)!;
const dialog = (id: string) => element(id) as HTMLDialogElement;

class Game {
    private canvas: HTMLCanvasElement;
    private renderer: Renderer;
    private dogs: Dog[] = [];
    private activeDogs: Dog[] = [];
    private sheep: Sheep[] = [];
    private numSheep: number = 0;
    private obstacles: Obstacle[] = [];
    private cliffs: Cliff[] = [];
    private pen!: Pen;
    private pennedCount: number = 0;
    private fallenCount: number = 0;
    private keysPressed: Record<string, boolean> = {};
    private lastTime: number = 0;
    private currentLevelIndex: number = 0;
    private levelComplete: boolean = false;
    private currentLevelName: string = '';
    private config: GameConfig;
    private completedLevels: Set<number>;

    private sound: SoundEngine = new SoundEngine();
    private worldWidth = 1200;
    private worldHeight = 900;

    constructor() {
        this.canvas = element('game-canvas') as HTMLCanvasElement;
        this.renderer = new Renderer(this.canvas, this.worldWidth, this.worldHeight);
        this.config = loadConfig();

        // Load completed levels from localStorage
        const saved = localStorage.getItem('herdle-completed');
        this.completedLevels = saved ? new Set(JSON.parse(saved) as number[]) : new Set();

        this.initGame();
        this.setupInput();
        this.setupConfigUI();
        element('levels').addEventListener('click', () => this.showLevelSelect());
        for (const modal of document.querySelectorAll('dialog')) {
            modal.querySelector('.close')?.addEventListener('click', () => modal.close());
            modal.addEventListener('click', e => {
                if (e.target === modal && modal.id !== 'complete') {
                    const r = modal.getBoundingClientRect();
                    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
                }
            });
            modal.addEventListener('close', () => this.updateTitle());
        }
        dialog('complete').addEventListener('cancel', e => e.preventDefault());
        element('continue').addEventListener('click', () => {
            dialog('complete').close();
            this.showLevelSelect();
        });
        window.addEventListener('resize', () => this.resize());
        this.loadLevel(0);
        document.fonts.ready.then(() => this.resize());
        requestAnimationFrame((t) => this.loop(t));
    }

    private initGame(): void {
        this.dogs = this.config.dogs.map(dc =>
            new Dog(dc.id, dc.name, dc.key, dc.color, 50, 50, dc.personality)
        );
    }

    private loadLevel(index: number): void {
        this.currentLevelIndex = index;
        const levelConfig = LEVELS[this.currentLevelIndex];
        this.currentLevelName = levelConfig.name;
        this.numSheep = levelConfig.numSheep;
        this.levelComplete = false;
        this.pennedCount = 0;
        this.fallenCount = 0;

        const env = levelConfig.setupEnvironment(this.worldWidth, this.worldHeight);
        this.pen = env.pen;
        this.obstacles = env.obstacles;
        this.cliffs = env.cliffs ?? [];

        const { sheepPanicRadius, sheepFlockRadius } = this.config.settings;
        this.sheep = env.sheepSpawns.map((pos, i) => {
            const sheep = new Sheep(pos.x, pos.y, sheepPanicRadius, sheepFlockRadius);
            sheep.angle = [.48, 1.9, 1.25, .14, 2.03][i % 5];
            return sheep;
        });

        this.activeDogs = this.dogs.filter(d => levelConfig.availableDogs.includes(d.key));
        const startX = this.worldWidth * 0.15;
        const spacing = 80;
        const startY = (this.worldHeight - (this.activeDogs.length - 1) * spacing) / 2;
        this.activeDogs.forEach((dog, i) => {
            dog.pos = new Vector(startX, startY + i * spacing);
            dog.vel = new Vector();
            dog.destination = null;
            dog.selected = i === 0;
            dog.heading = dog.angle = 0;
        });

        this.keysPressed = {};
        this.renderer.aim = null;
        element('level-number').textContent = 'Level ' + (index + 1);
        element('level-name').textContent = levelConfig.name.split(': ')[1];
        element('hud').replaceChildren(...this.activeDogs.map(dog => {
            const button = document.createElement('button');
            button.id = 'dog-' + dog.id;
            button.className = 'dog';
            button.innerHTML = '<svg aria-hidden="true"><use href="#dog"/></svg>' + dog.name + ' <kbd>' + dog.key.toUpperCase() + '</kbd>';
            button.addEventListener('click', () => this.toggleDog(dog));
            return button;
        }));
        this.updateTitle();
        this.updateHUD();
        this.updateScore();
        this.resize();
    }

    private resize(): void {
        this.renderer.resize(this.activeDogs.find(d => d.selected)?.pos ?? this.activeDogs[0].pos);
    }

    private updateTitle(): void {
        document.title = (document.querySelector('dialog[open] h2')?.textContent || this.currentLevelName) + ' · Herdle';
    }

    private updateScore(): void {
        element('score').textContent = this.pennedCount + ' / ' + (this.numSheep - this.fallenCount);
    }

    private updateHUD(): void {
        const selected = this.activeDogs.filter(d => d.selected);
        for (const dog of this.activeDogs) {
            element('dog-' + dog.id).setAttribute('aria-pressed', String(dog.selected));
        }
        const action = matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click';
        const target = selected.length > 1 ? 'your dogs' : selected[0]?.name;
        element('controls-hint').textContent = target ? action + ' the field to move ' + target : 'Choose a dog to move';
        if (this.renderer.zoomed) element('controls-hint').textContent += ' · Drag to pan';
    }

    private toggleDog(dog: Dog): void {
        dog.selected = !dog.selected;
        this.updateHUD();
    }

    private moveDogs(p: Vector): void {
        if (p.x < 0 || p.x > this.worldWidth || p.y < 0 || p.y > this.worldHeight) return;
        for (const dog of this.activeDogs) {
            if (!dog.selected) continue;
            if (dog.destination && dog.destination.dist(p) > 22) dog.destination = null;
            dog.setDestination(p.x, p.y);
            if (dog.destination) this.sound.dogAck(dog.id);
        }
    }

    private setupInput(): void {
        window.addEventListener('keydown', e => {
            if (document.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey) return;
            if (e.key === 'Escape') return this.openConfig();
            const key = e.key.toLowerCase();
            if (this.activeDogs.some(d => d.key === key)) {
                this.keysPressed[key] = true;
                this.activeDogs.forEach(d => d.selected = !!this.keysPressed[d.key]);
                this.updateHUD();
            }
        });
        window.addEventListener('keyup', e => delete this.keysPressed[e.key.toLowerCase()]);
        window.addEventListener('blur', () => this.keysPressed = {});
        this.canvas.addEventListener('keydown', e => {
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
            const dog = this.renderer.dogAt(this.activeDogs, e.clientX, e.clientY);
            if (dog) this.toggleDog(dog);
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
        const grid = element('level-grid');
        grid.replaceChildren();
        for (let i = 0; i < LEVELS.length; i++) {
            const level = LEVELS[i];
            const card = document.createElement('button');
            if (i === this.currentLevelIndex) card.setAttribute('aria-current', 'true');
            card.className = 'level-card';
            const env = level.setupEnvironment(this.worldWidth, this.worldHeight); // probe for cliffs
            const hasCliffs = env.cliffs && env.cliffs.length > 0;

            const shortName = level.name.replace(/^Level \d+:\s*/, '');
            card.innerHTML = `
                <div class="level-number">Level ${i + 1} ${this.completedLevels.has(i) ? '✓ Complete' : ''}</div>
                <div class="level-name">${shortName}</div>
                <div class="level-info">${level.numSheep} sheep &middot; ${level.availableDogs.length} dog${level.availableDogs.length > 1 ? 's' : ''}${hasCliffs ? ' &middot; cliffs' : ''}</div>
            `;
            card.addEventListener('click', () => {
                dialog('level-select').close();
                this.loadLevel(i);
                this.canvas.focus();
            });
            grid.appendChild(card);
        }
        dialog('level-select').showModal();
        this.updateTitle();
        grid.querySelector<HTMLButtonElement>('[aria-current]')?.focus();
    }

    private saveCompleted(): void {
        localStorage.setItem('herdle-completed', JSON.stringify([...this.completedLevels]));
    }

    private openConfig(): void {
        this.populateConfigUI(this.config);
        dialog('config-modal').showModal();
        this.updateTitle();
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
        saveConfig(this.config);
        this.initGame();
        this.loadLevel(this.currentLevelIndex);
        dialog('config-modal').close();
    }

    private resetConfig(): void {
        this.populateConfigUI(DEFAULT_CONFIG);
    }

    private update(dt: number): void {
        if (this.levelComplete) return;

        // Track dog destinations before update (for arrival barks)
        const dogHadDest = this.activeDogs.map(d => d.destination !== null);

        for (const dog of this.activeDogs) {
            dog.updateDog(dt, this.obstacles, this.worldWidth, this.worldHeight, this.cliffs);
        }

        // Dog arrival barks
        this.activeDogs.forEach((dog, i) => {
            if (dogHadDest[i] && dog.destination === null) {
                this.sound.dogDone(dog.id);
            }
        });

        // Track sheep states before update (for scream triggers)
        const sheepWasSpooked = this.sheep.map(s => s.state === SheepState.SPOOKED);

        let newPennedCount = 0;
        let newFallenCount = 0;
        for (const s of this.sheep) {
            if (s.state === SheepState.FALLEN) {
                s.updateSheep(dt, this.activeDogs, this.sheep, this.obstacles, this.pen, this.worldWidth, this.worldHeight, this.cliffs);
                newFallenCount++;
                continue;
            }
            s.updateSheep(dt, this.activeDogs, this.sheep, this.obstacles, this.pen, this.worldWidth, this.worldHeight, this.cliffs);
            if ((s.state as SheepState) === SheepState.FALLEN) {
                newFallenCount++;
            } else if (this.pen.contains(s)) {
                newPennedCount++;
            }
        }
        const changed = this.pennedCount !== newPennedCount || this.fallenCount !== newFallenCount;
        this.pennedCount = newPennedCount;
        this.fallenCount = newFallenCount;
        if (changed) this.updateScore();

        // Sheep sounds
        this.sheep.forEach((s, i) => {
            if (s.state === SheepState.SPOOKED && !sheepWasSpooked[i]) {
                this.sound.scream();
            } else if (s.state === SheepState.FLOCKING && Math.random() < 0.003) {
                this.sound.bleat();
            }
        });

        // Win: all non-fallen sheep are penned
        if (this.pennedCount === this.numSheep - this.fallenCount) {
            this.levelComplete = true;
            this.completedLevels.add(this.currentLevelIndex);
            this.saveCompleted();
            element('summary').textContent = this.pennedCount + ' sheep penned' + (this.fallenCount ? ' · ' + this.fallenCount + ' fallen' : '');
            dialog('complete').showModal();
            this.updateTitle();
        }
    }

    private loop(time: number): void {
        const dt = (time - this.lastTime) / 1000;
        this.lastTime = time;

        if (!document.querySelector('dialog[open]')) {
            if (dt > 0) this.update(Math.min(dt, .05));
            this.renderer.draw(this.activeDogs, this.sheep, this.obstacles, this.pen, this.cliffs, time);
        }
        requestAnimationFrame((t) => this.loop(t));
    }
}

new Game();

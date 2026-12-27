import Vector from './vector.js';

// Ignore small thumb wobbles at rest. Map the rest of the travel continuously
// from a creep up to a run, with the same top speed in every direction.
export function stickVector(x: number, y: number, travel: number): Vector {
    const distance = Math.hypot(x, y);
    const deadZone = travel * .16;
    if (distance <= deadZone || travel <= 0) return new Vector();
    const speed = Math.min(1, (distance - deadZone) / (travel - deadZone));
    return new Vector(x, y).mul(speed / distance);
}

const arrows = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

export class Joystick {
    private readonly button = document.createElement('button');
    private readonly cap = document.createElement('span');
    private readonly touch = window.matchMedia('(any-pointer: coarse)');
    private readonly keys = new Set<string>();
    private pointer?: number;
    private enabled = false;
    private direction?: Vector;
    private controller = false;
    private driving = false;

    constructor(private host: HTMLElement, private steer: (x: number, y: number, retarget: boolean) => void, private stop: () => void) {
        const button = this.button;
        button.type = 'button';
        button.id = 'joystick';
        button.hidden = true;
        button.setAttribute('aria-label', 'Steering joystick');
        button.setAttribute('aria-keyshortcuts', arrows.join(' '));
        button.setAttribute('aria-description', 'Drag or hold the arrow keys to steer the selected dogs. Release to stop.');
        button.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">
            <path d="M44 15l6-5 6 5M85 44l5 6-5 6M44 85l6 5 6-5M15 44l-5 6 5 6"/>
        </svg>`;
        this.cap.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M5 9h4v2h2v6H6v-2H4v-5h1zM10 4h5v8h-5zM17 4h5v8h-5zM23 11V9h5v6h-2v2h-5v-6zM12 15h8v3h3v3h2v5h-2v2h-5v-2h-4v2H9v-2H7v-5h2v-3h3z"/>
        </svg>`;
        button.append(this.cap);
        host.prepend(button);

        button.addEventListener('pointerdown', e => {
            // The other thumb may already be holding the pack selector.
            if (e.button !== 0 || this.pointer !== undefined || this.keys.size) return;
            e.preventDefault();
            button.setPointerCapture(e.pointerId);
            this.pointer = e.pointerId;
            this.drag(e);
        });
        button.addEventListener('pointermove', e => this.drag(e));
        const release = (e: PointerEvent) => {
            if (e.pointerId === this.pointer) this.reset();
        };
        button.addEventListener('pointerup', release);
        button.addEventListener('pointercancel', release);
        button.addEventListener('lostpointercapture', release);
        button.addEventListener('contextmenu', e => e.preventDefault());

        button.addEventListener('keydown', e => {
            if (e.altKey || e.ctrlKey || e.metaKey || !arrows.includes(e.key)) return;
            e.preventDefault();
            if (e.repeat || this.pointer !== undefined) return;
            this.keys.add(e.key);
            this.keyboard();
        });
        button.addEventListener('keyup', e => {
            if (!this.keys.delete(e.key)) return;
            if (this.keys.size) this.keyboard();
            else this.reset();
        });
        button.addEventListener('blur', () => { if (this.keys.size) this.reset(); });
        window.addEventListener('blur', () => this.reset());
        window.addEventListener('pagehide', () => this.reset());
        window.addEventListener('resize', () => this.reset());
        document.addEventListener('visibilitychange', () => this.reset());
        this.touch.addEventListener('change', () => this.setEnabled(this.enabled));
    }

    get visible() { return !this.button.hidden; }

    setController(active: boolean) {
        this.controller = active;
        this.setEnabled(this.enabled);
    }

    drive(x: number, y: number) {
        if (!this.enabled || this.pointer !== undefined || this.keys.size) return;
        if (!x && !y) {
            if (this.driving) this.reset();
            return;
        }
        this.driving = true;
        if (this.direction?.x !== x || this.direction.y !== y) this.send(new Vector(x, y));
    }

    setEnabled(enabled: boolean) {
        this.enabled = enabled;
        const show = enabled && (this.controller || this.touch.matches || navigator.maxTouchPoints > 0);
        if (!show) this.reset();
        this.button.hidden = !show;
        this.host.classList.toggle('steering-controls', show);
    }

    // Replay the held vector even when the steering thumb hasn't moved.
    retarget() {
        if (this.direction) this.steer(this.direction.x, this.direction.y, true);
    }

    reset() {
        const pointer = this.pointer;
        this.pointer = undefined;
        if (pointer !== undefined && this.button.hasPointerCapture(pointer)) this.button.releasePointerCapture(pointer);
        this.keys.clear();
        this.driving = false;
        this.button.classList.remove('steering');
        this.cap.style.transform = '';
        if (this.direction) {
            this.direction = undefined;
            this.stop();
        }
    }

    private drag(e: PointerEvent) {
        if (e.pointerId !== this.pointer) return;
        const rect = this.button.getBoundingClientRect();
        this.send(stickVector(e.clientX - rect.left - rect.width / 2, e.clientY - rect.top - rect.height / 2, rect.width * .28));
    }

    private keyboard() {
        const pressed = (key: string) => Number(this.keys.has(key));
        this.send(new Vector(pressed('ArrowRight') - pressed('ArrowLeft'), pressed('ArrowDown') - pressed('ArrowUp')).normalize());
    }

    private send(direction: Vector) {
        const { x, y } = direction;
        if (!this.direction && !x && !y) return;
        this.direction = direction;
        this.button.classList.add('steering');
        // Cap diameter is half the base. 56% of it is the .28 travel above.
        this.cap.style.transform = `translate(${56 * x}%, ${56 * y}%)`;
        this.steer(x, y, false);
    }
}

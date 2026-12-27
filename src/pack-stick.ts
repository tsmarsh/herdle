type Member = { id: string; name: string; selected: boolean };
type Point = { x: number; y: number };

// Distances are fractions of the selector radius. Start clockwise at twelve
// o'clock, except when two dogs can share a simple horizontal track.
function portrait(count: number, index: number): Point {
    if (count === 2) return { x: index ? .7 : -.7, y: 0 };
    const angle = index * 2 * Math.PI / count;
    return { x: .7 * Math.sin(angle), y: -.7 * Math.cos(angle) };
}

export function packAt(count: number, x: number, y: number): number[] {
    const roster = Array.from({ length: count }, (_, i) => i);
    if (count < 2) return roster;
    if (count === 2) return Math.abs(x) < .33 ? roster : [x < 0 ? 0 : 1];

    const distance = Math.hypot(x, y);
    if (distance < (count === 4 ? .19 : .23)) return roster;
    // Each sector spans one portrait and half the gap on either side.
    const sector = count + Math.atan2(x, -y) * count / (2 * Math.PI);
    const nearest = Math.round(sector);
    if (Math.abs(sector - nearest) > .28) {
        const first = Math.floor(sector);
        return roster.filter(i => i === first % count || i === (first + 1) % count);
    }
    if (count === 4 && distance < .46) {
        // The inner part of a spoke picks everyone except the dog opposite it.
        return roster.filter(i => i !== (nearest + 2) % count);
    }
    return [nearest % count];
}

export class PackStick {
    private readonly pad = document.createElement('div');
    private readonly cap = document.createElement('span');
    private readonly all = document.createElement('button');
    private readonly touch = window.matchMedia('(any-pointer: coarse)');
    private dogs: readonly Member[] = [];
    private faces: HTMLButtonElement[] = [];
    private enabled = false;
    private pointer?: number;
    private position?: Point;
    private controller = false;

    constructor(private host: HTMLElement, private choose: (indices: number[]) => void) {
        const pad = this.pad;
        pad.id = 'pack-stick';
        pad.hidden = true;
        pad.setAttribute('role', 'group');
        pad.setAttribute('aria-label', 'Dog selector');
        this.cap.className = 'pack-cap';
        this.cap.setAttribute('aria-hidden', 'true');
        this.all.type = 'button';
        this.all.id = 'pack-all';
        this.all.textContent = 'All';
        this.all.setAttribute('aria-label', 'Select all dogs');
        this.all.addEventListener('click', e => {
            if (e.detail === 0) this.select({ x: 0, y: 0 });
        });
        this.host.append(pad);

        pad.addEventListener('pointerdown', e => {
            // The other thumb may already have the primary pointer.
            if (e.button !== 0 || this.pointer !== undefined) return;
            e.preventDefault();
            pad.setPointerCapture(e.pointerId);
            this.pointer = e.pointerId;
            this.drag(e);
        });
        pad.addEventListener('pointermove', e => this.drag(e));
        const release = (e: PointerEvent) => {
            if (this.pointer === e.pointerId) this.reset();
        };
        pad.addEventListener('pointerup', release);
        pad.addEventListener('pointercancel', release);
        pad.addEventListener('lostpointercapture', release);
        pad.addEventListener('contextmenu', e => e.preventDefault());
        window.addEventListener('blur', () => this.reset());
        window.addEventListener('pagehide', () => this.reset());
        window.addEventListener('resize', () => this.reset());
        document.addEventListener('visibilitychange', () => this.reset());
        this.touch.addEventListener('change', () => this.setEnabled(this.enabled));
    }

    get visible() { return !this.pad.hidden; }

    get count() { return this.dogs.length; }

    setController(active: boolean) {
        this.controller = active;
        this.setEnabled(this.enabled);
        this.pad.setAttribute('aria-description', this.help);
    }

    pick(indices: number[]) {
        if (this.enabled && this.pointer === undefined && !this.matches(indices)) this.choose(indices);
    }

    get help() {
        const pair = this.dogs.length > 2 ? ' or between two' : '';
        const trio = this.dogs.length === 4 ? ' For three, move just off center toward a dog.' : '';
        if (this.controller) return 'Aim the right stick at a dog' + pair + '.' + trio +
            ' Release to keep your choice. Press the right stick or Y/△ for all dogs.';
        return 'Slide the right stick to a dog' + pair + '.' + trio + ' Center selects all. Lift to keep your choice.';
    }

    setTeam(dogs: readonly Member[]) {
        this.reset();
        this.position = undefined;
        this.dogs = dogs;
        this.pad.setAttribute('aria-description', this.help);
        this.faces = dogs.map((dog, i) => {
            const point = portrait(dogs.length, i);
            const face = document.createElement('button');
            face.type = 'button';
            face.id = 'pack-' + dog.id;
            face.style.left = (50 + point.x * 50) + '%';
            face.style.top = (50 + point.y * 50) + '%';
            face.innerHTML = '<svg aria-hidden="true"><use href="#dog"/></svg>';
            face.append(dog.name);
            face.setAttribute('aria-label', 'Select ' + dog.name);
            // Pointer capture already handled touch and mouse. Keep activation
            // by keyboard and assistive devices on the native button path.
            face.addEventListener('click', e => {
                if (e.detail === 0) this.select(point);
            });
            return face;
        });
        this.pad.replaceChildren(this.cap, this.all, ...this.faces);
        this.setEnabled(this.enabled);
        this.sync();
    }

    setEnabled(enabled: boolean) {
        this.enabled = enabled;
        const show = enabled && this.dogs.length > 1 && (this.controller || this.touch.matches || navigator.maxTouchPoints > 0);
        if (!show) this.reset();
        this.pad.hidden = !show;
        this.host.classList.toggle('pack-controls', show);
    }

    reset() {
        const id = this.pointer;
        this.pointer = undefined;
        if (id !== undefined && this.pad.hasPointerCapture(id)) this.pad.releasePointerCapture(id);
    }

    sync() {
        const selected = this.dogs.flatMap((dog, i) => dog.selected ? [i] : []);
        this.faces.forEach((face, i) => face.setAttribute('aria-pressed', String(this.dogs[i].selected)));
        this.all.setAttribute('aria-pressed', String(selected.length === this.dogs.length));
        this.pad.classList.toggle('solo', selected.length === 1);

        // Tapping a dog in the field or using a keyboard can also change the
        // selection. Only reposition the stick if it no longer matches.
        if (this.position && this.matches(packAt(this.dogs.length, this.position.x, this.position.y))) return;
        const point = { x: 0, y: 0 };
        for (const i of selected) {
            const p = portrait(this.dogs.length, i);
            point.x += p.x / selected.length;
            point.y += p.y / selected.length;
        }
        // An empty selection or two opposite portraits have no single point.
        this.place(this.matches(packAt(this.dogs.length, point.x, point.y)) ? point : undefined);
    }

    private matches(indices: number[]) {
        return this.dogs.every((dog, i) => dog.selected === indices.includes(i));
    }

    private drag(e: PointerEvent) {
        if (e.pointerId !== this.pointer) return;
        const rect = this.pad.getBoundingClientRect();
        const x = (e.clientX - rect.left) * 2 / rect.width - 1;
        const y = this.dogs.length === 2 ? 0 : (e.clientY - rect.top) * 2 / rect.height - 1;
        const length = Math.max(1, Math.hypot(x, y));
        this.select({ x: x / length, y: y / length });
    }

    private select(point: Point) {
        this.place(point);
        const indices = packAt(this.dogs.length, point.x, point.y);
        if (!this.matches(indices)) this.choose(indices);
    }

    private place(point?: Point) {
        this.position = point;
        this.cap.hidden = !point;
        if (!point) return;
        // Leave the cap inside the bezel even when the thumb drags beyond it.
        const offset = 50 * Math.min(1, .78 / Math.hypot(point.x, point.y));
        this.cap.style.left = (50 + point.x * offset) + '%';
        this.cap.style.top = (50 + point.y * offset) + '%';
    }
}

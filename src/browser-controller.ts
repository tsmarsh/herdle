import { GamepadSticks } from './gamepad.js';
import type { Joystick } from './joystick.js';
import type { PackStick } from './pack-stick.js';

// Standard gamepad positions are the same on Xbox and PlayStation controllers.
export type PadAction = 'confirm' | 'back' | 'chapters' | 'pause' | 'previous' | 'next';
const buttons: [number, PadAction][] = [
    [9, 'pause'], [1, 'back'], [2, 'chapters'], [0, 'confirm'],
    [12, 'previous'], [14, 'previous'], [13, 'next'], [15, 'next']
];

function readController(source: Pick<Navigator, 'getGamepads'>, slot?: number) {
    try {
        const pads = source.getGamepads?.();
        if (!pads) return;
        const supported = (pad: Gamepad | null) => pad?.connected && pad.mapping === 'standard' && pad.axes.length >= 4;
        if (slot !== undefined) return supported(pads[slot]) ? pads[slot] : undefined;
        for (const pad of pads) {
            if (!pad || !supported(pad)) continue;
            const [lx, ly, rx, ry] = pad.axes;
            if (Math.hypot(lx, ly) > .16 || Math.hypot(rx, ry) >= .23 || pad.buttons.some(button => button.pressed)) return pad;
        }
    } catch {
        // Some embedded browsers expose the method but disallow polling.
        return;
    }
}

export class BrowserController {
    private readonly sticks = new GamepadSticks();
    private slot?: number;
    private held = 0;
    private suspended = false;

    constructor(private movement: Joystick, private pack: PackStick, private layoutChanged: () => void,
        private host: Window = window) {
        const {document} = host;
        const suspend = () => {
            this.suspended = true;
            if (this.active) this.held = -1; // Don't confirm a dialog with a button held across a focus change.
            this.reset();
        };
        host.addEventListener('blur', suspend);
        host.addEventListener('focus', () => this.suspended = false);
        host.addEventListener('pagehide', suspend);
        host.addEventListener('pageshow', () => this.suspended = false);
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) suspend();
            else this.suspended = false;
        });
        host.addEventListener('gamepaddisconnected', e => {
            if (e.gamepad.index === this.slot) this.disconnect();
        });
        // A tap on a touch stick takes ownership even while the physical stick is held.
        host.addEventListener('pointerdown', () => this.reset(), true);
        host.addEventListener('keydown', () => this.reset(), true);
    }

    get active() { return this.slot !== undefined; }

    reset() {
        if (!this.active) return;
        this.movement.drive(0, 0);
        this.sticks.reset();
    }

    private disconnect() {
        this.reset();
        this.slot = undefined;
        this.held = 0;
        this.movement.setController(false);
        this.pack.setController(false);
        this.layoutChanged();
    }

    poll(seconds: number, inField: boolean): PadAction | undefined {
        if (this.suspended || this.host.document.hidden) return;
        const pad = readController(this.host.navigator, this.slot);
        if (!pad) {
            if (this.active) this.disconnect();
            return;
        }
        if (!this.active) {
            this.slot = pad.index;
            this.movement.setController(true);
            this.pack.setController(true);
            this.layoutChanged();
        }
        const held = buttons.reduce((mask, [index]) => pad.buttons[index]?.pressed ? mask | (1 << index) : mask, 0);
        const down = held & ~this.held;
        this.held = held;
        if (!inField) this.reset();
        if (down) return buttons.find(([index]) => down & (1 << index))?.[1];
        if (!inField) return;

        const all = pad.buttons[3]?.pressed || pad.buttons[11]?.pressed;
        const [lx, ly, rx, ry] = pad.axes;
        const {x, y, selection} = this.sticks.sample(lx, ly, rx, ry, !!all, this.pack.count, seconds);
        // Release before changing the pack so a simultaneous selection doesn't
        // accidentally command the new dogs with the previous frame's movement.
        if (!x && !y) this.movement.drive(0, 0);
        if (selection) this.pack.pick(selection);
        if (x || y) this.movement.drive(x, y);
    }
}

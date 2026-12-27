import { stickVector } from './joystick.js';
import { packAt } from './pack-stick.js';

interface Input {
    x: number;
    y: number;
    selection?: number[];
}

const same = (a: number[] | undefined, b: number[]) =>
    a?.length === b.length && a.every((index, i) => index === b[i]);

// Hardware springs back through other groups on release. Keep the last
// deliberate selection and reserve a button for the touch selector's center.
export class GamepadSticks {
    private waitForRest = false;
    private allHeld = false;
    private latched?: number[];
    private candidate?: number[];
    private heldSeconds = 0;

    reset() {
        this.waitForRest = true;
        this.allHeld = false;
        this.latched = this.candidate = undefined;
    }

    // Both axes use positive Y down. Leave the final camera projection to the
    // caller: the visionOS tabletop and the angled web pasture differ.
    sample(lx: number, ly: number, rx: number, ry: number, all: boolean, count: number, seconds: number): Input {
        if (![lx, ly, rx, ry].every(Number.isFinite)) {
            this.reset();
            return { x: 0, y: 0 };
        }
        const { x, y } = stickVector(lx, ly, 1);
        const centered = Math.hypot(rx, ry) < .23;
        if (this.waitForRest) {
            this.waitForRest = !!(x || y || all || !centered);
            return { x: 0, y: 0 };
        }
        const result: Input = { x, y };
        if (all || this.allHeld || centered || count < 1) {
            if (all && !this.allHeld && count > 0) result.selection = packAt(count, 0, 0);
            // Clicking a tilted stick must keep everyone selected as it returns.
            this.allHeld = all || (this.allHeld && !centered);
            this.latched = this.candidate = undefined;
            return result;
        }

        const group = packAt(count, rx, ry);
        // A vertical flick on the two-dog horizontal track passes through All.
        // A solo dog can still be deselected with a tap. Any direction recalls it.
        if ((count > 1 && group.length === count) || same(this.latched, group)) {
            this.candidate = undefined;
            return result;
        }

        // A full throw from rest takes effect immediately. A light tilt for
        // three dogs must settle, so crossing that zone doesn't move extra dogs.
        if (!same(this.candidate, group)) {
            this.candidate = group;
            this.heldSeconds = 0;
        } else if (Number.isFinite(seconds)) {
            this.heldSeconds += Math.max(0, Math.min(seconds, .05));
        }
        const distance = count === 2 ? Math.abs(rx) : Math.hypot(rx, ry);
        const delay = group.length === 3 ? .1 : !this.latched && distance >= .55 ? 0 : .035;
        if (this.heldSeconds >= delay) {
            this.latched = result.selection = group;
            this.candidate = undefined;
        }
        return result;
    }
}

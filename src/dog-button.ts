// A quick tap after a joystick flick can arrive without a compatibility click.
// Recognize the tap on release. Leave mouse, keyboard and assistive activation
// on the native click path, including browsers that report touch clicks as mouse.
export function bindDogButton(button: HTMLButtonElement, toggle: () => void) {
    let start: PointerEvent | undefined;
    let touch = false;
    button.addEventListener('pointerdown', e => {
        touch = e.pointerType === 'touch';
        if (!touch || !e.isPrimary) return;
        start = e;
        button.setPointerCapture(e.pointerId);
    });
    const cancel = (e: PointerEvent) => {
        if (start?.pointerId === e.pointerId) start = undefined;
    };
    button.addEventListener('pointercancel', cancel);
    button.addEventListener('lostpointercapture', cancel);
    const moved = (e: PointerEvent) => start && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 10;
    button.addEventListener('pointermove', e => {
        if (moved(e)) cancel(e);
    });
    button.addEventListener('pointerup', e => {
        if (start?.pointerId !== e.pointerId) return;
        const tap = !moved(e) && button.contains(document.elementFromPoint(e.clientX, e.clientY));
        start = undefined;
        if (tap) toggle();
    });
    button.addEventListener('click', e => {
        if (!touch || e.detail === 0) toggle();
    });
}

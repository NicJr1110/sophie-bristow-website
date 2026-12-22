// Hovering (or tabbing to) a word in a drawn list draws one of Sophie's lines under it, picked
// at random and never the same one twice running. Used by the landing menu and the contact
// page's enquiry types. Styles: .drawn-item / .drawn-link in global.css.
const LINE_COUNT = 17; // public/marks/lines/line-01..17.png

export function drawLinesOnHover(items: Iterable<HTMLElement>) {
  let last = 0;
  const nextLine = () => {
    let n: number;
    do n = 1 + Math.floor(Math.random() * LINE_COUNT);
    while (n === last);
    last = n;
    return `url('/marks/lines/line-${String(n).padStart(2, '0')}.png')`;
  };

  for (const item of items) {
    const draw = () => {
      if (item.classList.contains('is-drawn')) return;
      item.style.setProperty('--line', nextLine());
      item.classList.add('is-drawn');
    };
    const undraw = () => {
      if (item.matches(':hover') || item.contains(document.activeElement)) return;
      item.classList.remove('is-drawn');
    };
    // Mouse and keyboard only. On touch screens, showing something new on "hover" makes iOS
    // Safari spend the first tap on the hover, so the link seems not to work.
    item.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && draw());
    item.addEventListener('focusin', (e) => (e.target as Element).matches(':focus-visible') && draw());
    item.addEventListener('pointerleave', undraw);
    item.addEventListener('focusout', () => setTimeout(undraw));
  }
}

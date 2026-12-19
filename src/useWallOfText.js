import { useEffect } from 'react';

// "Wall of text": LOG 01, LOG 02 and LOG 03 (+ glasses drawing) end on the
// same line, without touching the type of LOG 02 / LOG 03 (they always share
// one font size and line height).
//  - LOG 02's natural last line sets the wall's bottom line.
//  - LOG 03 reaches it by resizing its photo (width search; the 4:5 photo's
//    height follows).
//  - LOG 01 reaches it in useFlowText, which fits LOG 01's large type.
// Off on narrow screens, where the columns stack.

const MIN_WIDTH = 721; // matches the 720px mobile breakpoint
const PHOTO_RANGE = [35, 100]; // % of the column width

export default function useWallOfText(sectionRef) {
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return undefined;
    const log02 = section.querySelector('.log--02 p');
    const photo = section.querySelector('.log-03-photo');
    const icon = section.querySelector('.log-03-icon');

    let frame;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        photo.style.width = '';
        if (window.innerWidth < MIN_WIDTH) return;
        const target = log02.getBoundingClientRect().bottom;
        // Largest photo for which LOG 03 still ends on (or above) the line.
        let lo = PHOTO_RANGE[0];
        let hi = PHOTO_RANGE[1];
        for (let i = 0; i < 14; i += 1) {
          const mid = (lo + hi) / 2;
          photo.style.width = `${mid}%`;
          if (icon.getBoundingClientRect().bottom <= target + 0.5) lo = mid; else hi = mid;
        }
        photo.style.width = `${lo}%`;
      });
    };

    // Refit when the width changes (heights change because of the fit itself).
    let lastWidth = 0;
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      if (w !== lastWidth) { lastWidth = w; fit(); }
    });
    ro.observe(section);
    section.addEventListener('wallrefit', fit); // sent by useFlowText after it lays out
    document.fonts.ready.then(fit);

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      section.removeEventListener('wallrefit', fit);
      photo.style.width = '';
    };
  }, [sectionRef]);
}

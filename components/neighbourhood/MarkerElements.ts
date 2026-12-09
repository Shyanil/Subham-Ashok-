import type { LandmarkCategory, LandmarkItem } from '@/content/landmarksData';

const CATEGORY_ICON_PATHS: Record<LandmarkCategory, string> = {
  Healthcare:
    '<path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z"/><path d="M12 8v8M8 12h8"/>',
  Education:
    '<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
  Sports:
    '<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  Landmarks:
    '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
};

/**
 * Creates the pulsing burgundy-gold radar origin marker for Subham Ashok Heights.
 * Note: The root element intentionally avoids `position: relative` and CSS `transform`
 * so `.maplibregl-marker` (`position: absolute; top: 0; left: 0`) positions it accurately.
 */
export function createProjectOriginElement(onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.ariaLabel = 'Subham Ashok Heights — Project Site';
  button.className = 'group cursor-pointer border-0 bg-transparent p-0 focus:outline-none';

  const inner = document.createElement('span');
  inner.className = 'relative flex flex-col items-center';

  const pill = document.createElement('span');
  pill.className =
    'relative mb-2 flex items-center gap-2 whitespace-nowrap rounded-full border border-[#C5A059] bg-[#261110]/95 px-3.5 py-1.5 text-[11px] font-bold tracking-[0.14em] text-[#FFF8EB] shadow-[0_10px_28px_-6px_rgba(24,11,10,0.55)] backdrop-blur-md transition-transform duration-200 group-hover:scale-105';

  const dotBadge = document.createElement('span');
  dotBadge.className = 'size-2 shrink-0 rounded-full bg-[#C5A059] shadow-[0_0_8px_#C5A059]';

  const text = document.createElement('span');
  text.textContent = 'SUBHAM ASHOK HEIGHTS';
  pill.append(dotBadge, text);

  const radarWrap = document.createElement('span');
  radarWrap.className = 'relative grid size-7 place-items-center';

  const ring1 = document.createElement('span');
  ring1.className =
    'neighbourhood-radar-ring absolute inset-0 rounded-full bg-[#C5A059]/60';
  const ring2 = document.createElement('span');
  ring2.className =
    'neighbourhood-radar-ring absolute inset-0 rounded-full bg-[#6B2D2B]/55';
  ring2.style.animationDelay = '1.2s';

  const core = document.createElement('span');
  core.className =
    'relative size-4 rounded-full border-[2.5px] border-[#C5A059] bg-[#6B2D2B] shadow-[0_0_16px_rgba(197,160,89,0.9)]';

  radarWrap.append(ring1, ring2, core);
  inner.append(pill, radarWrap);
  button.append(inner);

  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onClick();
  });

  return button;
}

/**
 * Creates a 48x48 luxury teardrop photo pin in Espresso & Champagne Gold.
 * The root `<button>` stays free of `relative` and `transform` animations so MapLibre's
 * `.maplibregl-marker` positioning works accurately at all zoom levels.
 */
export function createLandmarkPinElement(
  landmark: LandmarkItem,
  onSelect: (landmark: LandmarkItem) => void,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.title = landmark.name;
  button.setAttribute('aria-label', `${landmark.name}, ${landmark.distanceKm} km`);
  button.className =
    'group cursor-pointer border-0 bg-transparent p-0 transition-[opacity,filter] duration-300 hover:!z-50 focus:outline-none focus-visible:!z-50';

  const inner = document.createElement('span');
  inner.dataset.pinInner = 'true';
  inner.className = 'neighbourhood-pin-enter relative flex flex-col items-center';

  // Floating title directly above the pin
  const title = document.createElement('span');
  title.dataset.pinTitle = 'true';
  title.textContent = landmark.name;
  title.className =
    'mb-1.5 max-w-[164px] truncate rounded-full border border-[#C5A059]/40 bg-[#261110]/95 px-2.5 py-0.5 text-[11px] font-semibold tracking-tight text-[#FFF8EB] shadow-[0_6px_18px_rgba(24,11,10,0.45)] backdrop-blur-md transition-all duration-200 group-hover:!scale-100 group-hover:!opacity-100 group-hover:bg-[#C5A059] group-hover:text-[#261110] group-focus-visible:!scale-100 group-focus-visible:!opacity-100 group-data-[label-hidden=true]:pointer-events-none group-data-[label-hidden=true]:scale-95 group-data-[label-hidden=true]:opacity-0';

  // Teardrop assembly (48x48 circular photo frame + 3px champagne gold border + downward pointer triangle)
  const teardrop = document.createElement('span');
  teardrop.dataset.pinTeardrop = 'true';
  teardrop.className =
    'relative flex flex-col items-center transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-105';

  const circle = document.createElement('span');
  circle.dataset.pinCircle = 'true';
  circle.className =
    'relative grid size-[48px] place-items-center overflow-hidden rounded-full border-[3px] border-[#C5A059] bg-[#261110] shadow-[0_12px_26px_-6px_rgba(24,11,10,0.68)] transition-all duration-300';

  // Crisp SVG category icon rendered by default underneath the photo
  const fallback = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  fallback.setAttribute('viewBox', '0 0 24 24');
  fallback.setAttribute('fill', 'none');
  fallback.setAttribute('stroke', 'currentColor');
  fallback.setAttribute('stroke-width', '1.8');
  fallback.setAttribute('stroke-linecap', 'round');
  fallback.setAttribute('stroke-linejoin', 'round');
  fallback.setAttribute('aria-hidden', 'true');
  fallback.setAttribute('class', 'size-5 text-[#C5A059]');
  fallback.innerHTML = CATEGORY_ICON_PATHS[landmark.category];

  const img = document.createElement('img');
  img.src = landmark.thumbnailUrl;
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.className =
    'absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-110';
  img.addEventListener('error', () => {
    img.style.display = 'none';
  });

  circle.append(fallback, img);

  const pointer = document.createElement('span');
  pointer.dataset.pinPointer = 'true';
  pointer.className =
    '-mt-[2px] h-0 w-0 border-x-[7px] border-t-[10px] border-x-transparent border-t-[#C5A059] drop-shadow-[0_4px_4px_rgba(24,11,10,0.45)] transition-colors duration-200';

  teardrop.append(circle, pointer);
  inner.append(title, teardrop);
  button.append(inner);

  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onSelect(landmark);
  });

  return button;
}

/**
 * Updates marker visual prominence during Focus Mode.
 */
export function setLandmarkPinFocusState(
  element: HTMLElement,
  state: 'idle' | 'active' | 'dimmed',
) {
  const title = element.querySelector<HTMLElement>('[data-pin-title]');
  const circle = element.querySelector<HTMLElement>('[data-pin-circle]');
  const teardrop = element.querySelector<HTMLElement>('[data-pin-teardrop]');
  const pointer = element.querySelector<HTMLElement>('[data-pin-pointer]');

  element.setAttribute('aria-pressed', String(state === 'active'));

  if (state === 'active') {
    element.style.opacity = '1';
    element.style.zIndex = '40';
    element.style.filter = 'none';
    element.dataset.labelHidden = 'false';
    if (teardrop) teardrop.style.transform = 'translateY(-4px) scale(1.12)';
    if (circle) {
      circle.style.borderColor = '#FFF8EB';
      circle.style.boxShadow = '0 0 0 4px rgba(197,160,89,0.45), 0 16px 32px rgba(24,11,10,0.72)';
    }
    if (pointer) pointer.style.borderTopColor = '#FFF8EB';
    if (title) {
      title.style.background = '#C5A059';
      title.style.color = '#261110';
    }
  } else if (state === 'dimmed') {
    element.style.opacity = '0.28';
    element.style.zIndex = '5';
    element.style.filter = 'saturate(0.45)';
    element.dataset.labelHidden = 'true';
    if (teardrop) teardrop.style.transform = '';
    if (circle) {
      circle.style.borderColor = '';
      circle.style.boxShadow = '';
    }
    if (pointer) pointer.style.borderTopColor = '';
    if (title) {
      title.style.background = '';
      title.style.color = '';
    }
  } else {
    element.style.opacity = '1';
    element.style.zIndex = '15';
    element.style.filter = 'none';
    if (teardrop) teardrop.style.transform = '';
    if (circle) {
      circle.style.borderColor = '';
      circle.style.boxShadow = '';
    }
    if (pointer) pointer.style.borderTopColor = '';
    if (title) {
      title.style.background = '';
      title.style.color = '';
    }
  }
}

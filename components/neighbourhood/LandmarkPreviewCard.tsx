'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { PROJECT_ORIGIN, type LandmarkItem } from '@/content/landmarksData';
import { ArrowUpRight, CloseIcon } from '@/components/icons';

interface LandmarkPreviewCardProps {
  landmark: LandmarkItem | null;
  onClose: () => void;
}

function buildDirectionsUrl(landmark: LandmarkItem) {
  const params = new URLSearchParams({
    api: '1',
    origin: `${PROJECT_ORIGIN.coordinates[1]},${PROJECT_ORIGIN.coordinates[0]}`,
    destination: `${landmark.coordinates[1]},${landmark.coordinates[0]}`,
    travelmode: 'driving',
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function LandmarkPreviewCard({ landmark, onClose }: LandmarkPreviewCardProps) {
  return (
    <AnimatePresence mode="wait">
      {landmark && (
        <motion.aside
          key={landmark.id}
          initial={{ opacity: 0, x: 24, y: 12, scale: 0.97 }}
          animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
          exit={{ opacity: 0, x: 20, y: 8, scale: 0.97 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          aria-label={`${landmark.name} details`}
          className="pointer-events-auto absolute inset-x-3 bottom-[78px] z-30 overflow-hidden rounded-xl border border-[#C5A059]/30 bg-[#261110]/95 text-[#FFF8EB] shadow-2xl backdrop-blur-md md:inset-x-auto md:bottom-auto md:right-6 md:top-[76px] md:w-[300px]"
        >
          {/* Top edge-to-edge hero image */}
          <div className="relative h-[120px] w-full overflow-hidden bg-[#180B0A] md:h-[150px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={landmark.heroImageUrl}
              alt={landmark.name}
              className="h-full w-full object-cover"
            />
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#261110] via-[#261110]/20 to-black/30"
              aria-hidden="true"
            />
            <span className="absolute left-3 top-3 rounded-full border border-[#C5A059]/40 bg-[#261110]/90 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#C5A059] backdrop-blur-md">
              {landmark.category}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close landmark preview"
              className="absolute right-2.5 top-2.5 grid size-8 place-items-center rounded-full border border-[#C5A059]/40 bg-[#261110]/90 text-[#FFF8EB] backdrop-blur-md transition-colors hover:bg-[#C5A059] hover:text-[#261110]"
            >
              <CloseIcon className="size-4" />
            </button>
          </div>

          {/* Card body */}
          <div className="p-4 pt-2.5">
            <h3 className="font-sans text-[16px] font-bold leading-snug tracking-tight !text-[#FFF8EB]">
              {landmark.name}
            </h3>

            {/* Distance & Drive Time Row */}
            <div className="mt-2.5 flex items-center gap-4 text-[12px] font-semibold text-[#FFF8EB]">
              <span className="inline-flex items-center gap-1.5">
                <svg
                  viewBox="0 0 24 24"
                  className="size-4 text-[#C5A059]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="6" cy="19" r="3" />
                  <path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" />
                  <circle cx="18" cy="5" r="3" />
                </svg>
                <span>{landmark.distanceKm.toFixed(1)} KM</span>
              </span>

              <span className="h-3 w-px bg-[#C5A059]/30" aria-hidden="true" />

              <span className="inline-flex items-center gap-1.5 text-[#FFF8EB]/90">
                <svg
                  viewBox="0 0 24 24"
                  className="size-4 text-[#C5A059]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
                  <circle cx="7" cy="17" r="2" />
                  <path d="M9 17h6" />
                  <circle cx="17" cy="17" r="2" />
                </svg>
                <span>{landmark.driveTimeMin} min</span>
              </span>
            </div>

            {/* 2-line description */}
            <p className="mt-2.5 line-clamp-2 text-[12.5px] leading-relaxed text-[#E7D8CE]">
              {landmark.description}
            </p>

            {/* Footer actions */}
            <div className="mt-3.5 flex items-center justify-between border-t border-[#C5A059]/20 pt-3">
              <a
                href={buildDirectionsUrl(landmark)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#C5A059] transition-colors hover:text-[#FFF8EB]"
              >
                <span>Get Directions</span>
                <ArrowUpRight className="size-3.5" />
              </a>
              <button
                type="button"
                onClick={onClose}
                className="text-[11px] font-medium uppercase tracking-wider text-[#E7D8CE]/65 transition-colors hover:text-[#FFF8EB]"
              >
                ESC to reset
              </button>
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

'use client';

import { NeighbourhoodCarousel } from './NeighbourhoodCarousel';
import { BrandChakra } from './BrandChakra';

export function Location() {
  return (
    <section aria-label="Nearby essentials" className="section relative overflow-hidden bg-cream">
      <BrandChakra subtle className="pointer-events-none absolute -right-24 top-10 size-[160px] rotate-12 sm:-right-32 sm:top-16 sm:size-[400px]" />
      <BrandChakra subtle className="pointer-events-none absolute -left-24 bottom-12 size-[160px] -rotate-12 sm:-left-32 sm:bottom-20 sm:size-[380px]" />
      <div className="container-x relative z-10">
        <NeighbourhoodCarousel />
      </div>
    </section>
  );
}

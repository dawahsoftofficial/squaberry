'use client';

import { useEffect, useRef } from 'react';

// Tab rows that scroll sideways on phones: scrolls each row in the parent element so its current
// (aria-current) link is in view. `watch` changes when the current tab does.
export default function CurrentInView({ watch }: { watch: string }) {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const parent = marker.current?.parentElement;
    if (!parent) return;
    parent.querySelectorAll<HTMLElement>('[aria-current=page]').forEach(link => {
      let row = link.parentElement;
      while (row && row !== parent.parentElement && row.scrollWidth <= row.clientWidth) row = row.parentElement;
      if (!row || row === parent.parentElement) return;
      const left = link.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
      row.scrollLeft = left - (row.clientWidth - link.offsetWidth) / 2;
    });
  }, [watch]);

  return <span ref={marker} hidden />;
}

// GSAP only (awwwards: one animation library). Rules from the gsap-react/timeline/performance skills:
// useGSAP with a scope, transform/opacity only, timelines for sequences, reduced motion = no motion.
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';

gsap.registerPlugin(useGSAP, Flip);

export const EASE = { out: 'power4.out', inOut: 'power4.inOut', pop: 'back.out(1.4)' } as const;
export const DUR = { micro: 0.15, small: 0.25, medium: 0.4 } as const;
/** Animations are only registered under this query, so reduced motion shows the final state instantly. */
export const MOTION_OK = '(prefers-reduced-motion: no-preference)';

export const motionAllowed = (): boolean => window.matchMedia(MOTION_OK).matches;

// Idle loops (the running dot) must not burn CPU while nobody is looking.
const setPaused = (paused: boolean) => (paused ? gsap.globalTimeline.pause() : gsap.globalTimeline.resume());
window.addEventListener('blur', () => setPaused(true));
window.addEventListener('focus', () => setPaused(false));
document.addEventListener('visibilitychange', () => setPaused(document.hidden));

export { Flip, gsap, useGSAP };

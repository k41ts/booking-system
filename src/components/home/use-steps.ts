"use client";

import { useState, type RefObject } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(useGSAP, ScrollTrigger);

/**
 * Splits the scroll through a tall section (with a sticky stage inside) into
 * `count` steps and returns the current one. Renders only when the step changes.
 */
export function useSteps(ref: RefObject<HTMLElement | null>, count: number) {
  const [step, setStep] = useState(0);
  useGSAP(
    () => {
      ScrollTrigger.create({
        trigger: ref.current,
        start: "top top",
        end: "bottom bottom",
        onUpdate: (t) => setStep(Math.min(count - 1, Math.floor(t.progress * count))),
      });
    },
    { scope: ref, dependencies: [count] },
  );
  return step;
}

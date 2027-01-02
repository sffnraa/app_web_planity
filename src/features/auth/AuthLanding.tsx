"use client";

import MotionLayer from "@/components/MotionLayer";
import AuthPanel from "./AuthPanel";

/** Unauthenticated entry screen pairing the Study Planner introduction with the auth form. */
export default function AuthLanding({ onAuthenticated }: { onAuthenticated: () => void }) {
  return (
    <main className="grain relative min-h-screen overflow-x-hidden px-5 py-6 sm:px-10 sm:py-8">
      <MotionLayer />
      <div className="relative mx-auto grid min-h-[calc(100vh-3rem)] max-w-6xl content-start items-center gap-8 lg:content-center lg:gap-10 lg:grid-cols-[1.05fr_.95fr]">
        <div>
          <header className="mb-5 flex items-center gap-2 text-lg font-bold tracking-[-0.04em]">
            <span className="grid h-9 w-9 place-items-center rounded-xl text-cream">
              <img src="/Logo-study-planner.png" alt="Study Planner" className="h-15 w-20 object-contain" />
            </span>
            Study Planner
          </header>
          
          <h1 className="mt-2 max-w-6xl text-[clamp(3rem,7vw,5.5rem)] font-bold leading-[0.95] tracking-[-0.08em] text-[#56403A]">
            <span data-reveal-word className="block">
              Susun
            </span>{" "}
            jadwal <span data-reveal-word>belajar yang</span> proporsional
          </h1>
        </div>
        <div>
          <AuthPanel onAuthenticated={onAuthenticated} />
        </div>
      </div>
    </main>
  );
}

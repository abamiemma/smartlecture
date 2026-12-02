import { DEVELOPER } from "@/lib/credits";

/** Developer credit. variant "board" sits on the dark landing page, "side" inside the app sidebar. */
export default function DeveloperCredit({ variant }: { variant: "board" | "side" }) {
  const dim = variant === "board" ? "text-chalk-dim/80" : "text-chalk-dim/70";
  return (
    <footer
      className={
        variant === "board"
          ? "mx-auto mt-14 w-full max-w-6xl border-t border-board-line px-5 pt-5 lg:px-10"
          : "mt-4"
      }
    >
      <p className={`text-[11px] leading-relaxed ${dim}`}>
        SmartLecture was developed by <span className="font-semibold text-chalk">{DEVELOPER.name}</span>
        {DEVELOPER.role ? `, ${DEVELOPER.role}` : ""}. {DEVELOPER.department}, {DEVELOPER.institution},{" "}
        {DEVELOPER.year}.
      </p>
    </footer>
  );
}
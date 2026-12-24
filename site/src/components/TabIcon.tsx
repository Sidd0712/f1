// line icons for the phone tab bar, drawn on a 24px grid at 1.6px like the system set
const P: Record<string, string> = {
  weekend: "M4 11l8-7 8 7M6 9.500V20h12V9.500",
  race: "M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8",
  season: "M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M8 3v4M16 3v4",
  drivers: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0",
  replay: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM10 8.5v7l5.5-3.5z",
  circuits: "M8 20c-3 0-4.500-2-4-4.500L5.500 8C6 5.500 8 4 10 4.500c2.500.600 2 3.500 4 4s3-1.500 5-.500c2.500 1.300 1.500 4.500-.500 5.500-2.500 1.200-4 1-5 3.500-.800 2-2.500 3-5.500 3z",
  scorecard: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
  testing: "M12 13l3.5-3.5M3.5 17a9 9 0 1 1 17 0M12 13.01v-.01",
  about: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5v.01",
};

export function TabIcon({ route }: { route: string }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[route] ?? P.about} />
    </svg>
  );
}

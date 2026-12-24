import { useEffect, useState } from "react";
import { Shell, useHash, useRoute } from "./components/Shell";
import { loadHowWeKnow, loadStrategy, loadIndex, loadPodium, loadPace, type SiteIndex } from "./data";
import { HowWeKnow, type HowData } from "./views/HowWeKnow";
import { Glossary, GlossaryLink } from "./views/Glossary";
import { Footer } from "./components/Footer";
import { Skeleton } from "./components/Skeleton";
import { PodiumModel } from "./model/podium";
import { Weekend } from "./views/Weekend";
import { SeasonBrowser } from "./views/SeasonBrowser";
import { Replay } from "./views/Replay";
import { Race } from "./views/Race";
import { type Profile } from "./views/Lab";
import { Circuits } from "./views/Circuits";
import { Scorecard } from "./views/Scorecard";
import { Drivers } from "./views/Drivers";
import { Stewards } from "./views/Stewards";
import { PitCrews } from "./views/PitCrews";
import { Debrief } from "./views/Debrief";
import { Preview } from "./views/Preview";
import { useLiveHere } from "./live";
import { heroCircuit } from "./weekend/state";
import { Season } from "./views/Season";
import { GridLab } from "./views/GridLab";
import { Testing, testingTab } from "./views/Testing";
import { fullCalendar } from "./season/calendar";
import { aheadYear } from "./season/forecast";
import type { Pace } from "./season/pace";
import "./app.css";

export function App({ now = new Date() }: { now?: Date }) {
  const [index, setIndex] = useState<SiteIndex | null>(null);
  const [model, setModel] = useState<PodiumModel | null>(null);
  const [pace, setPace] = useState<Pace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [how, setHow] = useState<HowData | null>(null);
  const [strat, setStrat] = useState<Record<string, Profile> | null>(null);
  const route = useRoute();
  const live = useLiveHere();
  const hash = useHash();
  const slug = route === "replay" ? hash.split("/")[2] ?? "" : "";
  // #/scorecard/<slug> is that race's debrief
  const debrief = route === "scorecard" ? hash.split("/")[2] ?? "" : "";
  const labPage = route === "lab" ? hash.split("/")[2] ?? "" : "";
  // a page about one race sits on that circuit, seen from above
  const raceCircuit = slug || debrief ? index?.races.find((r) => r.slug === (slug || debrief))?.circuit : undefined;
  const ahead = index ? aheadYear(fullCalendar(index.calendar), now) : null;
  useEffect(() => {
    loadIndex().then(setIndex, (e: Error) => setError(e.message));
    loadPodium().then((b) => setModel(new PodiumModel(b)), () => setModel(null));
    loadHowWeKnow().then(setHow, () => setHow(null));
    loadPace().then(setPace, () => setPace(null));
    loadStrategy().then(setStrat, () => setStrat(null));
  }, []);
  return (
    <Shell asOf={index?.asOf} live={live} ahead={ahead} backdrop={index ? raceCircuit ?? heroCircuit(index.calendar, index.races, index.weekendGrid, now) : undefined} satellite={!!raceCircuit} testing={testingTab(index, now)}>
      {error && <p className="sub" role="alert">The data didn't load: {error}. Try reloading.</p>}
      {!index && !error && <Skeleton />}
      {index && route === "weekend" && <Weekend index={index} model={model} now={now} strat={strat} pace={pace} />}
      {index && route === "replay" && (slug ? <Replay key={slug} slug={slug} index={index} /> : <SeasonBrowser index={index} />)}
      {index && route === "about" && hash.split("/")[2] === "words" && <Glossary focus={hash.split("/")[3]} />}
      {index && route === "about" && hash.split("/")[2] !== "words" && (how ? <HowWeKnow data={how} foot={<GlossaryLink />} /> : <Skeleton />)}
      {index && route === "race" && <Race index={index} />}
      {index && route === "season" && <Season index={index} model={model} now={now} strat={strat} pace={pace} />}
      {index && route === "lab" && labPage === "grid" && <GridLab index={index} model={model} now={now} strat={strat} pick={hash.split("/")[3]} shared={hash.split("/")[4]} pace={pace} />}
      {/* #/lab was the Strategy Lab: its plans now live on each circuit's own page */}
      {index && (route === "circuits" || (route === "lab" && labPage !== "grid")) && <Circuits index={index} strat={strat} id={route === "circuits" ? hash.split("/")[2] : undefined} now={now} />}
      {index && route === "scorecard" && (debrief ? <Debrief key={debrief} slug={debrief} index={index} now={now} /> : <Scorecard index={index} now={now} />)}
      {index && route === "drivers" && (hash.split("/")[2] === "stewards" ? <Stewards index={index} now={now} /> : hash.split("/")[2] === "pits" ? <PitCrews index={index} now={now} /> : <Drivers index={index} />)}
      {index && route === "testing" && <Testing index={index} model={model} pace={pace} now={now} />}
      {index && route === "preview" && <Preview index={index} model={model} pace={pace} now={now} slug={hash.split("/")[2]} />}
      <Footer />
    </Shell>
  );
}

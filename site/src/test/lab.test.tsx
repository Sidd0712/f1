import { render, screen } from "@testing-library/react";
import { CircuitStrategy, findProfile } from "../views/Lab";

const data = {
  "Autodromo Nazionale di Monza": { races: 9, years: [2018, 2026], laps: 53, stops: { "1": 0.7011, "2": 0.2759, "3": 0.023 },
    plans: [{ seq: "M-H", stops: 1, share: 0.4023, stints: [20, 31] }, { seq: "S-M", stops: 1, share: 0.08, stints: [26, 27] }] },
  "Circuit de Monaco": { races: 7, years: [2018, 2026], laps: 78, stops: { "1": 0.9, "2": 0.1 }, plans: [{ seq: "M-H", stops: 1, share: 0.5, stints: [30, 48] }] },
};

test("shows what top-10 finishers did at the chosen circuit", () => {
  render(<CircuitStrategy circuit="Autodromo Nazionale di Monza" profile={data["Autodromo Nazionale di Monza"]} place="Monza" />);
  expect(screen.getByText("Medium → Hard")).toBeInTheDocument();
  expect(screen.getByText(/40% of top-10 finishers/)).toBeInTheDocument();
  expect(screen.getByText(/70%/)).toBeInTheDocument();
  expect(screen.getByText(/53 laps/)).toBeInTheDocument();
});

test("finds a circuit's plans by location when the names differ", () => {
  const d = { ...data, "Losail International Circuit": { races: 3, years: [2021, 2025], laps: 57, stops: { "2": 1 }, plans: [] } };
  expect(findProfile(d, { circuit: "Lusail International Circuit", location: "Lusail", circuitId: "losail" }, { "Losail International Circuit": "losail" })).toBe("Losail International Circuit");
  expect(findProfile(data, { circuit: "Madring", location: "Madrid" }, {})).toBeUndefined();
});

test("a wet race never becomes a circuit's usual plan, and wet plans are listed apart", () => {
  const spa = { "Circuit de Spa-Francorchamps": { races: 7, years: [2019, 2026], laps: 44, stops: { "1": 0.5, "2": 0.5 },
    plans: [{ seq: "I-M", stops: 1, share: 0.15, stints: [12, 32] }, { seq: "S-M-S", stops: 2, share: 0.11, stints: [13, 16, 15] }] } };
  render(<CircuitStrategy circuit="Circuit de Spa-Francorchamps" profile={spa["Circuit de Spa-Francorchamps"]} place="Spa-Francorchamps" />);
  const plans = screen.getAllByText(/→/).map((n) => n.textContent);
  expect(plans[0]).toBe("Soft → Medium → Soft");
  expect(screen.getByText("In the wet")).toBeInTheDocument();
});

test("a circuit with fewer than 3 races is flagged as a hint", () => {
  const d = { "Sepang International Circuit": { races: 1, years: [2026, 2026], laps: 55, stops: { "3": 1 }, dryRaces: 1,
    plans: [{ seq: "M-S-S-S", stops: 3, share: 0.2, races: 1, stints: [9, 23, 12, 11] }], wet: { races: 0, years: [], plans: [] } } };
  render(<CircuitStrategy circuit="Sepang International Circuit" profile={d["Sepang International Circuit"]} place="Sepang" />);
  expect(screen.getByRole("note")).toHaveTextContent(/Only 1 race here/);
});

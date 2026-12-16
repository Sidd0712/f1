import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { watchWhy, watchWord } from "../replay/watch";
import { WatchScore } from "../components/WatchScore";

const w = (o: Partial<Parameters<typeof watchWhy>[0]>) => ({ score: 7, passing: 0.5, fight: 0.5, chaos: 0.3, passes: 30, periods: 0, ...o });

describe("watch ratings", () => {
  it("names only what stood out", () => {
    expect(watchWhy(w({}))).toBe("");
    expect(watchWhy(w({ passing: 0.9, passes: 73, fight: 0.8, chaos: 0.9, periods: 2 }))).toBe("73 passes · Win in play · 2 safety cars");
    expect(watchWhy(w({ passing: 0.1, chaos: 0.85, periods: 1 }))).toBe("Little passing · Safety car");
  });
  it("puts a word to the score", () => {
    expect([9.2, 7, 5, 2].map(watchWord)).toEqual(["A classic", "Worth it", "Decent", "Skippable"]);
  });
  it("reads out the score", () => {
    render(<WatchScore w={w({ score: 10 })} />);
    expect(screen.getByRole("img", { name: "Worth watching: 10.0 out of 10, a classic" })).toHaveTextContent("10");
  });
});

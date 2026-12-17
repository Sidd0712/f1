import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { TERMS, byId, searchTerms } from "../glossary/terms";
import { Term } from "../components/Term";
import { Glossary } from "../views/Glossary";

describe("glossary", () => {
  it("has unique ids and every see-also points at a real term", () => {
    expect(new Set(TERMS.map((t) => t.id)).size).toBe(TERMS.length);
    for (const t of TERMS) for (const s of t.see ?? []) expect(byId[s], `${t.id} -> ${s}`).toBeDefined();
  });
  it("finds by name or other name first, then by meaning", () => {
    expect(searchTerms("vsc")[0].id).toBe("vsc");
    expect(searchTerms("DRS")[0].id).toBe("overtake-mode");
    expect(searchTerms("rain").map((t) => t.id)).toContain("wets");
  });
  it("opens a plain-words note from a word in the page", () => {
    render(<p>Behind the <Term id="safety-car">Safety car</Term></p>);
    fireEvent.click(screen.getByRole("button", { name: "Safety car" }));
    expect(screen.getByRole("note")).toHaveTextContent("leads the field at low speed");
    expect(screen.getByRole("link", { name: "All F1 words" })).toHaveAttribute("href", "#/about/words/safety-car");
  });
  it("filters the page as you type", () => {
    render(<Glossary />);
    fireEvent.change(screen.getByLabelText("Search the words"), { target: { value: "undercut" } });
    expect(screen.getAllByRole("term")[0]).toHaveTextContent("Undercut");
    fireEvent.change(screen.getByLabelText("Search the words"), { target: { value: "zzz" } });
    expect(screen.getByText(/Nothing matches/)).toBeInTheDocument();
  });
});

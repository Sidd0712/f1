import { expect, test } from "vitest";
import { placeName } from "../names";

test("circuit ids read as proper place names", () => {
  expect(placeName("catalunya")).toBe("Catalunya");
  expect(placeName("yas_marina")).toBe("Yas Marina");
  expect(placeName("vegas")).toBe("Las Vegas");
  expect(placeName("rodriguez")).toBe("Mexico City");
});

test("names already written properly pass through, unknown ids are title-cased", () => {
  expect(placeName("São Paulo")).toBe("São Paulo");
  expect(placeName("new_circuit")).toBe("New Circuit");
  expect(placeName("")).toBe("");
});

import { act, render, screen } from "@testing-library/react";
import { StartLights } from "../components/StartLights";

test("five lights come on, go out, then the race starts", () => {
  vi.useFakeTimers();
  const done = vi.fn();
  render(<StartLights onDone={done} />);
  for (let i = 1; i <= 5; i++) {
    act(() => { vi.advanceTimersByTime(380); });
    expect(screen.getByRole("status")).toHaveAttribute("aria-label", `${i} of 5 lights on`);
  }
  act(() => { vi.advanceTimersByTime(700); });
  expect(screen.getByText("Lights out")).toBeInTheDocument();
  expect(done).not.toHaveBeenCalled();
  act(() => { vi.advanceTimersByTime(450); });
  expect(done).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});

import { describe, expect, it } from "vitest";
import { parseTask } from "./parse";

const today = new Date(2026, 10, 30); // Monday 30 Nov 2026
const people = [
  { id: "p1", name: "Ravindu Silva" },
  { id: "p2", name: "Kavindi Jayasuriya" },
];
const projects = [
  { id: "pr1", name: "Tea shop website" },
  { id: "pr2", name: "GreenRide driver app" },
];
const parse = (s: string) => parseTask(s, { today, people, projects });

describe("parseTask", () => {
  it("handles the headline example", () => {
    const p = parse("Call Kamal fri 3pm #client ~30m @ravindu +tea !high");
    expect(p).toMatchObject({
      title: "Call Kamal",
      due: "2026-12-04",
      dueTime: "15:00",
      tags: ["client"],
      estimate: 30,
      assigneeId: "p1",
      projectId: "pr1",
      priority: 1,
    });
  });

  it("understands relative dates", () => {
    expect(parse("Send report today").due).toBe("2026-11-30");
    expect(parse("Send report tomorrow").due).toBe("2026-12-01");
    expect(parse("Plan sprint next week").due).toBe("2026-12-07");
    expect(parse("Review in 3 days").due).toBe("2026-12-03");
    expect(parse("Renew domain in 2 weeks").due).toBe("2026-12-14");
    expect(parse("Standup monday").due).toBe("2026-12-07"); // never today
  });

  it("understands calendar dates and rolls into next year", () => {
    expect(parse("Launch 5 dec").due).toBe("2026-12-05");
    expect(parse("Launch dec 5th").due).toBe("2026-12-05");
    expect(parse("Tax filing 15/1").due).toBe("2027-01-15");
    expect(parse("Pay rent 2026-12-01").due).toBe("2026-12-01");
    expect(parse("Something 31/2").due).toBeNull();
  });

  it("understands times", () => {
    expect(parse("Call at 9").dueTime).toBe("09:00");
    expect(parse("Call at 3").dueTime).toBe("15:00");
    expect(parse("Meet 10:30am").dueTime).toBe("10:30");
    expect(parse("Dinner 12am").dueTime).toBe("00:00");
  });

  it("handles estimates, priority and cleanup", () => {
    expect(parse("Write tests ~1.5h").estimate).toBe(90);
    expect(parse("Write tests ~45").estimate).toBe(45);
    expect(parse("Tidy up !low").priority).toBe(3);
    expect(parse("Send invoice on friday").title).toBe("Send invoice");
    expect(parse("Send invoice by tomorrow").title).toBe("Send invoice");
    expect(parse("Email @kav about +green").assigneeId).toBe("p2");
    expect(parse("Email @nobody").title).toBe("Email @nobody");
  });

  it("keeps words it doesn't understand", () => {
    const p = parse("Buy 3 monitors for the studio");
    expect(p.title).toBe("Buy 3 monitors for the studio");
    expect(p.due).toBeNull();
  });
});

import type { CSSProperties } from "react";
import type { Workload } from "../api/types";
import { PageHeader, Skeleton } from "../ui";
import { useData } from "../state";
import { minutes, parseDate } from "../lib/format";
import { Empty } from "../components/art";

const level = (load: number, capacity: number) => {
  if (!load) return 0;
  const r = capacity ? load / capacity : 2;
  return r <= 0.5 ? 1 : r <= 0.85 ? 2 : r <= 1 ? 3 : 4; // 4 = over capacity
};

export function WorkloadPage() {
  const { data, loading } = useData<Workload>("/workload?days=14");
  return (
    <div className="page">
      <PageHeader
        eyebrow="Next two weeks"
        title="Team workload"
        intro="Each task's estimate is spread over the weekdays until it's due; overdue work lands on today. Red means someone has more than they can do that day."
      />
      {loading && !data ? (
        <Skeleton label="Working out the workload" />
      ) : !data?.people.length ? (
        <Empty title="No team yet">Add people in Team & clients.</Empty>
      ) : (
        <>
          <div className="heat__wrap">
            <table className="heat">
              <caption className="sr-only">Planned minutes per person per day, compared with their capacity</caption>
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  {data.days.map((d) => {
                    const date = parseDate(d);
                    const weekend = date.getDay() === 0 || date.getDay() === 6;
                    return (
                      <th key={d} scope="col" className={weekend ? "is-weekend" : ""}>
                        <span>{date.toLocaleDateString("en-GB", { weekday: "narrow" })}</span>
                        <strong>{date.getDate()}</strong>
                      </th>
                    );
                  })}
                  <th scope="col">No date</th>
                </tr>
              </thead>
              <tbody>
                {data.people.map((p) => (
                  <tr key={p.id}>
                    <th scope="row" style={{ "--tone": p.color } as CSSProperties}>
                      <span className="heat__dot" />
                      {p.name}
                      <small>{minutes(p.capacity)} / day</small>
                    </th>
                    {data.days.map((d) => {
                      const load = p.load[d] ?? 0;
                      const lv = level(load, p.capacity);
                      return (
                        <td key={d} className={`heat__cell heat__cell--${lv}`} title={`${p.name}: ${minutes(load)} planned on ${d}`}>
                          {load ? minutes(load) : ""}
                          {lv === 4 && <span className="sr-only"> (over capacity)</span>}
                        </td>
                      );
                    })}
                    <td className="heat__none">{p.unscheduled ? minutes(p.unscheduled) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="legend heat__legend">
            <li>
              <span className="heat__cell heat__cell--1" /> Light
            </li>
            <li>
              <span className="heat__cell heat__cell--2" /> Busy
            </li>
            <li>
              <span className="heat__cell heat__cell--3" /> Full
            </li>
            <li>
              <span className="heat__cell heat__cell--4" /> Over capacity
            </li>
          </ul>
        </>
      )}
    </div>
  );
}

import { STEPS } from "../../config/steps";

export type StepStatus = "done" | "current" | "upcoming" | "skipped";

/** Horizontal 1-2-3-4 progress indicator. */
export function StepProgress({ statuses }: { statuses: StepStatus[] }) {
  return (
    <ol className="step-progress" aria-label="Workflow progress">
      {STEPS.map((step, i) => (
        <li key={step.number} className={`step ${statuses[i]}`} aria-current={statuses[i] === "current" ? "step" : undefined}>
          <span className="step-num">{statuses[i] === "done" ? "✓" : step.number}</span>
          <span className="step-text">
            <b>{step.title}</b>
            <small>{step.short}</small>
          </span>
        </li>
      ))}
    </ol>
  );
}

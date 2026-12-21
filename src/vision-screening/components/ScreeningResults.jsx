import { DEMO_MODE, SESSION_KEYS } from "../constants/screeningConfig";
import { buildSummary, DISCLAIMER } from "../utils/interpretResults";
import { CalendarIcon, DocumentTextIcon, EyeIcon, InfoCircleIcon } from "@solar-icons/react/linear";

function readSessionJson(key) {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function EyeResult({ item }) {
  return (
    <div className="vision-results__eye-cell">
      {item.statusLabel ? (
        <div className="vision-results__status">
          <span aria-hidden="true">−</span>
          <span>{item.statusLabel}</span>
        </div>
      ) : null}

      {item.logMAR !== undefined ? (
        <div className="vision-results__logmar">
          {item.logMAR.toFixed(2)}
          <small>logMAR</small>
        </div>
      ) : null}

      <p className="vision-results__eye-text">{item.text}</p>
    </div>
  );
}

function ResultSection({ title, subtitle, items, notes }) {
  const right = items.find((item) => item.eye === "right");
  const left = items.find((item) => item.eye === "left");

  return (
    <section className="vision-results__test">
      <div className="vision-results__test-row">
        <div className="vision-results__test-cell">
          <h3>{title}</h3>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>

        <div className="vision-results__eye-cell">
          {right ? <EyeResult item={right} /> : null}
        </div>

        <div className="vision-results__eye-cell">
          {left ? <EyeResult item={left} /> : null}
        </div>
      </div>

      {notes?.length ? (
        <div className="vision-results__notes">
          {notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/* Props override stored results, so the page can pass them directly if it prefers. */
export default function ScreeningResults({
  acuity,
  duochrome,
  clockDial,
  onContinue,
  onRestart,
  onBookAppointment,
  bookingDisabled = false,
}) {
  const summary = buildSummary({
    acuity: acuity || readSessionJson(SESSION_KEYS.acuity),
    duochrome: duochrome || readSessionJson(SESSION_KEYS.duochrome),
    clockDial: clockDial || readSessionJson(SESSION_KEYS.clockDial),
  });

  return (
    <section className="vision-results">

      <div className="vision-results__container">
        <header className="vision-results__header">
          <p className="vision-results__eyebrow">Better vision / Results</p>
          <h1 className="vision-results__title">Your screening results</h1>
          <p className="vision-results__intro">
            A preliminary look at your vision, and what to do next.
          </p>
          {DEMO_MODE && (
            <p className="vision-results__intro">
              For demo only. This shortened screening is preliminary and is not a diagnosis.
            </p>
          )}
        </header>

        <div className="vision-results__layout">
          <main className="vision-results__results">
            <h2 className="vision-results__results-title">
              Your results, by test
              <span className="vision-results__results-meta">
                3 tests · Both eyes
              </span>
            </h2>

            <div className="vision-results__table">
              <div className="vision-results__table-head">
                <div>Screening test</div>
                <div className="vision-results__eye-heading">
                  Right eye <small>OD</small>
                </div>
                <div className="vision-results__eye-heading">
                  Left eye <small>OS</small>
                </div>
              </div>

              {summary.acuity.available && (
                <ResultSection
                  title="Visual acuity"
                  subtitle="Preliminary visual-acuity findings"
                  items={summary.acuity.eyes}
                  notes={summary.acuity.notes}
                />
              )}

              {summary.duochrome.available && (
                <ResultSection
                  title="Red/green balance"
                  subtitle="Duochrome"
                  items={summary.duochrome.eyes}
                />
              )}

              {summary.clockDial.available && (
                <ResultSection
                  title="Line pattern"
                  subtitle="Clock dial"
                  items={summary.clockDial.eyes}
                />
              )}
            </div>

            <p className="vision-results__below-note">
              These are screening findings, not a diagnosis or a prescription.
            </p>
          </main>

          <aside>
            <h2 className="vision-results__next-title">What comes next</h2>

            <div className="vision-results__recommendation">
              <p className="vision-results__recommendation-label">
                Recommendation
              </p>

              <h3 className="vision-results__recommendation-title">
                Make time for a comprehensive eye examination.
              </h3>

              <p className="vision-results__recommendation-text">
                {summary.recommendation}
              </p>

              <div className="vision-results__appointment-note">
                <DocumentTextIcon size={22} strokeWidth={1.8} aria-hidden="true" />
                <p>
                  You may share these results with your optometrist during an
                  in-person appointment.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onBookAppointment}
              disabled={bookingDisabled || !onBookAppointment}
              className="vision-results__appointment"
            >
              <CalendarIcon size={18} strokeWidth={1.8} aria-hidden="true" />
              <span>Book an appointment</span>
            </button>
          </aside>
        </div>

        <footer className="vision-results__disclaimer">
          <div className="vision-results__disclaimer-main">
            <div className="vision-results__disclaimer-label">
              <InfoCircleIcon size={15} strokeWidth={1.8} aria-hidden="true" />
              <strong>A screening, not a diagnosis</strong>
            </div>

            <div className="vision-results__disclaimer-copy">
              <p>{DISCLAIMER.split(" Viewing-position monitoring")[0].trim()}</p>
              <p>Viewing-position monitoring is an engineering prototype and has not been clinically validated.</p>
            </div>
          </div>

          {summary.acuity.available && (
            <details className="vision-results__acuity-help">
              <summary>
                <InfoCircleIcon size={18} strokeWidth={1.8} aria-hidden="true" />
                What does my logMAR score mean?
              </summary>
              <div className="vision-results__acuity-help-copy">
                <p>
                  LogMAR stands for logarithm of the minimum angle of resolution.
                  It’s a scale for how clearly each eye sees fine detail.
                  A lower score means you could identify smaller symbols. A higher score
                  means you needed larger symbols at the same distance.
                </p>
                <p>
                  For reference, <strong>0.00 logMAR</strong> corresponds to <strong>20/20</strong>,
                  and <strong>0.30 logMAR</strong> is about <strong>20/40</strong> on a standard eye chart.
                </p>
                <ul>
                  <li><strong>Within the expected range</strong> means your responses met this screening’s criteria.</li>
                  <li><strong>Somewhat reduced or reduced clarity</strong> means you had more difficulty identifying smaller symbols at the test distance.</li>
                  <li><strong>A difference between eyes</strong> means one eye could pick out finer detail during this screening.</li>
                  <li><strong>Screen size limit</strong> means your display couldn’t show a smaller symbol reliably, so finer detail wasn’t measured.</li>
                </ul>
              </div>
            </details>
          )}
        </footer>

        {onContinue && (
          <button
            type="button"
            onClick={() => onContinue(summary)}
            className="vision-results__done"
          >
            Done
          </button>
        )}
      </div>
    </section>
  );
}

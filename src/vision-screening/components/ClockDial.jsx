import { useState } from "react";
import { SESSION_KEYS, ACUITY } from "../constants/screeningConfig";
import { InfoCircleIcon } from "@solar-icons/react/linear";

const RESULT_KEY = SESSION_KEYS.clockDial;
const HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

function saveResult(result) {
  try {
    sessionStorage.setItem(RESULT_KEY, JSON.stringify(result));
  } catch {
    // Session storage is optional; parent callback still receives the result.
  }
}

/* Six lines through the centre create the 12 numbered clock-dial spokes. */
function Dial() {
  const size = 360;
  const center = size / 2;
  const lineRadius = size * 0.37;
  const labelRadius = size * 0.45;

  return (
    <svg
      className="vision-test__clock-dial"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="Clock dial with twelve numbered lines"
    >
      {Array.from({ length: 6 }, (_, index) => index * 30).map((degrees) => {
        const radians = (degrees * Math.PI) / 180;

        return (
          <line
            key={degrees}
            x1={center - lineRadius * Math.sin(radians)}
            y1={center + lineRadius * Math.cos(radians)}
            x2={center + lineRadius * Math.sin(radians)}
            y2={center - lineRadius * Math.cos(radians)}
            stroke="#111111"
            strokeWidth="2"
            strokeLinecap="round"
          />
        );
      })}

      {HOURS.map((hour) => {
        const radians = (hour * 30 * Math.PI) / 180;

        return (
          <text
            key={hour}
            x={center + labelRadius * Math.sin(radians)}
            y={center - labelRadius * Math.cos(radians)}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="13"
            fontWeight="500"
            fill="#111111"
            fontFamily="Arial, Helvetica, sans-serif"
          >
            {hour}
          </text>
        );
      })}

      <circle
        cx={center}
        cy={center}
        r="5"
        fill="var(--acebedo-red)"
        aria-hidden="true"
      />
    </svg>
  );
}

export default function useClockDial({ eyeIndex, advanceEye, tracking, onComplete }) {
  const [step, setStep] = useState("compare");
  const [selected, setSelected] = useState([]);
  const [responses, setResponses] = useState([]);
  const [locked, setLocked] = useState(false);
  const currentEye = ACUITY.eyeOrder[eyeIndex];
  const shouldLockTest = tracking.status !== "ready" || Boolean(tracking.cameraError);

  function finish(nextResponses) {
    const result = {
      completedAt: new Date().toISOString(),
      method: "digital-clock-dial-pattern-screen",
      validationStatus: "engineering-prototype-not-clinically-validated",
      viewingPosition: {
        established: true,
        monitoring: "relative-face-position",
        validationStatus: "engineering-prototype-not-clinically-validated",
      },
      eyes: nextResponses,
    };

    saveResult(result);

    onComplete(result);
  }

  function completeEye(equal, lines = []) {
    if (!tracking.canAnswer() || locked) return;

    const nextResponses = [
      ...responses,
      {
        eye: currentEye,
        equal,
        lines,
        timestamp: new Date().toISOString(),
      },
    ];

    setResponses(nextResponses);
    setSelected([]);
    setStep("compare");

    if (eyeIndex >= ACUITY.eyeOrder.length - 1) {
      setLocked(true);
      finish(nextResponses);
      return;
    }

    advanceEye();
  }

  function handleEqual() {
    completeEye(true, []);
  }

  function handleNotEqual() {
    if (!tracking.canAnswer() || locked) return;
    setSelected([]);
    setStep("numbers");
  }

  function toggleHour(hour) {
    if (!tracking.canAnswer() || locked) return;

    setSelected((current) =>
      current.includes(hour)
        ? current.filter((value) => value !== hour)
        : [...current, hour].sort((a, b) => a - b)
    );
  }

  function handleNextNumbers() {
    if (!tracking.canAnswer() || locked || selected.length === 0) return;
    completeEye(false, selected);
  }

  function handleSkipNumbers() {
    if (!tracking.canAnswer() || locked) return;
    completeEye(false, []);
  }

  return {
    title: "Clock Dial Test",
    instruction: "Look at the centre of the dial and compare the lines.",
    target: <Dial />,
    responses: (
      <div>
        <p className="vision-test__section-label">Compare the lines</p>

        {step === "compare" ? (
          <>
            <h2 className="vision-test__panel-title">
              Look at the lines
            </h2>

            <p className="vision-test__panel-copy">
              Look at the centre of the dial for a few seconds.
              Do all the lines look equally dark and sharp?
            </p>

            <div className="vision-test__clock-choices">
              <button
                type="button"
                className="vision-test__clock-choice"
                onClick={handleEqual}
                disabled={shouldLockTest || locked}
              >
                <span
                  className="vision-test__clock-radio"
                  aria-hidden="true"
                />
                <span>Yes, all look equal</span>
              </button>

              <button
                type="button"
                className="vision-test__clock-choice"
                onClick={handleNotEqual}
                disabled={shouldLockTest || locked}
              >
                <span
                  className="vision-test__clock-radio"
                  aria-hidden="true"
                />
                <span>No, some look darker or sharper</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="vision-test__panel-title">
              Which lines look different?
            </h2>

            <p className="vision-test__panel-copy">
              Select the number of each line that looks darker or
              sharper.
            </p>

            <div
              className="vision-test__clock-number-grid"
              aria-label="Clock line numbers"
            >
              {HOURS.map((hour) => {
                const isSelected = selected.includes(hour);

                return (
                  <button
                    key={hour}
                    type="button"
                    className={`vision-test__clock-number ${
                      isSelected
                        ? "vision-test__clock-number--selected"
                        : ""
                    }`}
                    onClick={() => toggleHour(hour)}
                    aria-pressed={isSelected}
                    disabled={shouldLockTest || locked}
                  >
                    {hour}
                  </button>
                );
              })}
            </div>

            <div className="vision-test__clock-number-actions">
              <button
                type="button"
                className="vision-test__clock-next"
                onClick={handleNextNumbers}
                disabled={
                  shouldLockTest ||
                  locked ||
                  selected.length === 0
                }
              >
                Next
              </button>

              <button
                type="button"
                className="vision-test__clock-skip"
                onClick={handleSkipNumbers}
                disabled={shouldLockTest || locked}
              >
                Skip this
              </button>
            </div>
          </>
        )}

        <p className="vision-test__clock-help">
          {step === "compare"
            ? "Choose the option that best matches what you see."
            : "Select every number that looks darker or sharper."}
        </p>
      </div>
    ),
    footer: (
      <div className="vision-test__support">
        <div className="vision-test__support-copy">
          <InfoCircleIcon
            size={17}
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>
            {step === "compare"
              ? "If the lines look equal, choose “Yes, all look equal”."
              : "If you're not sure, choose “Skip this”."}
          </span>
        </div>

      </div>
    ),
  };
}

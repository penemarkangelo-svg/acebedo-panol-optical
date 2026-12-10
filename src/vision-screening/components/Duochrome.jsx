import { useEffect, useRef, useState } from "react";
import { SESSION_KEYS, ACUITY } from "../constants/screeningConfig";
import { InfoCircleIcon } from "@solar-icons/react/linear";

const RESULT_KEY = SESSION_KEYS.duochrome;
/* Reference-matched duochrome target. */
const ROWS = [
  { text: "E  F  P", sizePx: 44 },
  { text: "T  O  Z", sizePx: 35 },
  { text: "L  P  E  D", sizePx: 26 },
];

const CHOICES = [
  { id: "red", label: "Red is clearer" },
  { id: "same", label: "Both look the same" },
  { id: "green", label: "Green is clearer" },
];

/* Keep these as explicit test colors so they are easy to audit/change together. */
const DUOCHROME_RED = "#FF0000";
const DUOCHROME_GREEN = "#00FF00";

function saveResult(result) {
  try {
    sessionStorage.setItem(RESULT_KEY, JSON.stringify(result));
  } catch {
    // Session storage is optional; the parent callback still receives the result.
  }
}

function DuochromeTarget() {
  return (
    <div
      className="vision-test__duochrome-target"
      style={{
        "--duochrome-red": DUOCHROME_RED,
        "--duochrome-green": DUOCHROME_GREEN,
      }}
      aria-label="Red and green duochrome target"
    >
      <div className="vision-test__duochrome-half vision-test__duochrome-half--red" aria-label="Red side">
        <div className="vision-test__duochrome-letter-stack" aria-hidden="true">
          {ROWS.map((row) => (
            <div
              key={row.text}
              className="vision-test__duochrome-letter-row"
              style={{ fontSize: `${row.sizePx}px` }}
            >
              {row.text}
            </div>
          ))}
        </div>
      </div>
      <div className="vision-test__duochrome-half vision-test__duochrome-half--green" aria-label="Green side">
        <div className="vision-test__duochrome-letter-stack" aria-hidden="true">
          {ROWS.map((row) => (
            <div
              key={row.text}
              className="vision-test__duochrome-letter-row"
              style={{ fontSize: `${row.sizePx}px` }}
            >
              {row.text}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function useDuochrome({ eyeIndex, advanceEye, tracking, onComplete }) {
  const responseTimer = useRef(null);
  useEffect(() => () => window.clearTimeout(responseTimer.current), []);
  const [responses, setResponses] = useState([]);
  const [locked, setLocked] = useState(false);
  const currentEye = ACUITY.eyeOrder[eyeIndex];
  const shouldLockTest = tracking.status !== "ready" || Boolean(tracking.cameraError);

  function finish(nextResponses) {
    const result = {
      completedAt: new Date().toISOString(),
      method: "digital-duochrome-supplementary-screening",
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

  function handleChoice(answer) {
    if (!tracking.canAnswer() || locked) return;

    setLocked(true);

    const nextResponses = [
      ...responses,
      {
        eye: currentEye,
        answer,
        timestamp: new Date().toISOString(),
      },
    ];

    setResponses(nextResponses);

    responseTimer.current = window.setTimeout(() => {
      if (eyeIndex >= ACUITY.eyeOrder.length - 1) {
        finish(nextResponses);
        return;
      }

      advanceEye();
      setLocked(false);
    }, 300);
  }

  return {
    title: "Duochrome Test",
    instruction: "Compare the black letters on the red side and the green side.",
    target: <DuochromeTarget />,
    responses: (
      <div>
        <p className="vision-test__section-label">Compare the letters</p>
        <h2 className="vision-test__panel-title">Which side looks clearer?</h2>
        <p className="vision-test__panel-copy">
          Focus on the sharpness of the letters, not the brightness of the colours.
        </p>

        <div className="vision-test__duochrome-responses">
          {CHOICES.map((choice) => (
            <button
              key={choice.id}
              type="button"
              className="vision-test__duochrome-choice"
              onClick={() => handleChoice(choice.id)}
              disabled={shouldLockTest || locked}
            >
              <span className="vision-test__duochrome-radio" aria-hidden="true" />
              <span>{choice.label}</span>
            </button>
          ))}
        </div>

        <p className="vision-test__duochrome-help">
          Choose the option that best matches what you see.
        </p>
      </div>
    ),
    footer: (
      <div className="vision-test__support">
        <div className="vision-test__support-copy">
          <InfoCircleIcon size={17} strokeWidth={1.5} aria-hidden="true" />
          <span>No difference? Choose “Both look the same”.</span>
        </div>
      </div>
    ),
  };
}

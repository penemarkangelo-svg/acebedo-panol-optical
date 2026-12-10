import { useEffect, useRef, useState } from "react";
import { ACUITY, SESSION_KEYS } from "../constants/screeningConfig";
import { clamp, getLandoltGeometry, getMinDisplayLogMAR, round } from "../utils/acuityMath";
import { estimateLogMAR, nextLogMAR } from "../utils/staircase";
import LandoltC from "./optotypes/LandoltC";
import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, InfoCircleIcon } from "@solar-icons/react/linear";

const {
  trialsPerEye: TRIALS_PER_EYE,
  testDistanceMm: TEST_DISTANCE_MM,
  startLogMAR: START_LOGMAR,
  minLogMAR: MIN_LOGMAR,
  maxDiameterPx: MAX_DIAMETER_PX,
} = ACUITY;
/* UI-only constants */
const ORIENTATIONS = [
  { id: "up", angle: 0 },
  { id: "right", angle: 90 },
  { id: "down", angle: 180 },
  { id: "left", angle: 270 },
];

/* Reference UI order: Up, Down, Left, Right */
const ANSWERS = [
  { id: "up", label: "Up" },
  { id: "down", label: "Down" },
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
];

const ARROW_ICONS = {
  up: ArrowUpIcon,
  right: ArrowRightIcon,
  down: ArrowDownIcon,
  left: ArrowLeftIcon,
};

export default function useVisualAcuity({ active, eyeIndex, advanceEye, tracking, calibration, onComplete }) {
  const trialHistoryRef = useRef([]);
  const responseTimer = useRef(null);
  useEffect(() => () => window.clearTimeout(responseTimer.current), []);
  const [trialIndex, setTrialIndex] = useState(0);
  const [logMAR, setLogMAR] = useState(START_LOGMAR);
  const [correctStreak, setCorrectStreak] = useState(0);
  const [currentOrientation, setCurrentOrientation] = useState(null);
  const [currentGeometry, setCurrentGeometry] = useState(null);
  const [answerLocked, setAnswerLocked] = useState(false);
  const [eyeResults, setEyeResults] = useState([]);

  const currentEye = ACUITY.eyeOrder[eyeIndex];
  const shouldLockTest = tracking.status !== "ready" || Boolean(tracking.cameraError);
  const responsesReady = !shouldLockTest && Boolean(currentOrientation);

  const minLogMAR = calibration?.pixelsPerMm ? getMinDisplayLogMAR(calibration.pixelsPerMm) : MIN_LOGMAR;
  const effectiveLogMAR = Math.max(logMAR, minLogMAR);

  useEffect(() => {
    if (!active || !calibration?.pixelsPerMm) return;
    setCurrentOrientation(ORIENTATIONS[Math.floor(Math.random() * ORIENTATIONS.length)]);
    setCurrentGeometry(getLandoltGeometry(effectiveLogMAR, calibration.pixelsPerMm));
    setAnswerLocked(false);
  }, [active, eyeIndex, trialIndex, calibration, effectiveLogMAR]);

  function finishScreening(nextEyeResults) {
    const result = {
      completedAt: new Date().toISOString(),
      method: "digital-landolt-c-preliminary-screening",
      validationStatus: "engineering-prototype-not-clinically-validated",
      calibration: {
        pixelsPerMm: calibration?.pixelsPerMm ?? null,
        cardWidthMm: calibration?.cardWidthMm ?? 85.6,
      },
      testDistanceMm: TEST_DISTANCE_MM,
      smallestDisplayableLogMAR: minLogMAR,
      viewingPosition: {
        monitoring: "relative-face-position",
        validationStatus: "engineering-prototype-not-clinically-validated",
      },
      eyes: nextEyeResults,
    };
    try { sessionStorage.setItem(SESSION_KEYS.acuity, JSON.stringify(result)); } catch { /* ignore */ }

    // Save the acuity result, then move directly to the Duochrome test.
    // The acuity screen intentionally does not display a results page.
    onComplete(result);
  }

  function finishEye() {
    // Read from the ref so the final trial is included (state would be stale inside setTimeout).
    const trials = trialHistoryRef.current.filter((t) => t.eye === currentEye);
    const estimated = estimateLogMAR(trials, effectiveLogMAR);

    const eyeResult = {
      eye: currentEye,
      trials,
      estimatedLogMAR: round(estimated, 2),
      limitedByScreen: estimated <= minLogMAR + 0.05,
      correctResponses: trials.filter((t) => t.correct).length,
      totalResponses: trials.length,
    };
    const nextEyeResults = [...eyeResults, eyeResult];
    setEyeResults(nextEyeResults);

    if (eyeIndex >= ACUITY.eyeOrder.length - 1) {
      finishScreening(nextEyeResults);
      return;
    }
    advanceEye();
    setTrialIndex(0);
    setLogMAR(START_LOGMAR);
    setCorrectStreak(0);
  }

  function handleAnswer(answerId) {
    if (!tracking.canAnswer() || answerLocked || !currentOrientation) return;

    setAnswerLocked(true);
    const correct = answerId === currentOrientation.id; // "unseen" is always scored incorrect
    trialHistoryRef.current = [
      ...trialHistoryRef.current,
      {
        eye: currentEye,
        trial: trialIndex + 1,
        logMAR: effectiveLogMAR,
        correct,
        expected: currentOrientation.id,
        answered: answerId,
        timestamp: new Date().toISOString(),
      },
    ];
    const streak = correct ? correctStreak + 1 : 0;
    const nextLog = nextLogMAR(effectiveLogMAR, streak, correct, minLogMAR);

    if (trialIndex + 1 >= TRIALS_PER_EYE) {
      responseTimer.current = window.setTimeout(finishEye, 450);
      return;
    }
    responseTimer.current = window.setTimeout(() => {
      setCorrectStreak(streak);
      setLogMAR(nextLog);
      setTrialIndex((v) => v + 1);
    }, 450);
  }

  function handleKeyboard(event) {
    if (!tracking.canAnswer()) return;
    const answer = { ArrowUp: "up", ArrowRight: "right", ArrowDown: "down", ArrowLeft: "left" }[event.key];
    if (answer) {
      event.preventDefault();
      handleAnswer(answer);
    }
  }

  useEffect(() => {
    if (!active) return;
    window.addEventListener("keydown", handleKeyboard);
    return () => window.removeEventListener("keydown", handleKeyboard);
  });

  return {
    title: "Visual Acuity Test",
    instruction: "One eye at a time. Tell us where you see the opening in the ring.",
    target: currentGeometry && currentOrientation && (
      <div className="vision-test__acuity-optotype" style={{ visibility: answerLocked ? "hidden" : "visible" }}>
        <LandoltC
          sizePx={clamp(currentGeometry.diameterPx, 10, MAX_DIAMETER_PX)}
          angle={currentOrientation.angle}
        />
      </div>
    ),
    responses: (
      <div>
        <div className="vision-test__response-heading">
          <p className="vision-test__section-label">Choose a direction</p>
          <span className="vision-test__trial-count" role="status" aria-live="polite">
            Test {trialIndex + 1} of {TRIALS_PER_EYE}
          </span>
        </div>
        <h2 className="vision-test__panel-title">
          Which way is the opening?
        </h2>

        <div className="vision-test__response-grid" style={{ visibility: responsesReady ? "visible" : "hidden" }}>
          {ANSWERS.map(({ id, label }) => {
            const Icon = ARROW_ICONS[id];

            return (
              <button
                key={id}
                type="button"
                className="vision-test__response-button"
                aria-label={`Opening ${label}`}
                onClick={() => handleAnswer(id)}
                disabled={!responsesReady || answerLocked}
              >
                <Icon
                  size={22}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{label}</span>
              </button>
            );
          })}

          <button
            type="button"
            className="vision-test__response-button vision-test__response-button--secondary"
            onClick={() => handleAnswer("unseen")}
            disabled={!responsesReady || answerLocked}
          >
            I can't see it
          </button>
        </div>
      </div>
    ),
    footer: (
      <div className="vision-test__support vision-test__support--acuity">
        <div className="vision-test__support-copy">
          <InfoCircleIcon
            size={17}
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>
            Not sure? Choose “I can't see it” rather than guessing.
          </span>
        </div>
        {responsesReady && (
          <div className="acebedo-va-keyboard-hint">
            <span aria-hidden="true">⌨</span>
            You can also use your arrow keys
          </div>
        )}
      </div>
    ),
  };
}

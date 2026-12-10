import { useState } from "react";
import { CheckCircleIcon } from "@solar-icons/react/linear";
import { ACUITY, DEMO_MODE, SESSION_KEYS } from "../constants/screeningConfig";
import useVisualAcuity from "./VisualAcuity";
import useDuochrome from "./Duochrome";
import useClockDial from "./ClockDial";
import VisionTestLayout from "./VisionTestUI/VisionTestLayout";
import useScreeningTracking from "./VisionTestUI/useScreeningTracking";

function readSession(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key));
  } catch {
    return null;
  }
}

function readViewingPosition() {
  const saved = readSession(SESSION_KEYS.viewingPosition);
  const measurement = saved?.measurement;
  if (!measurement || !saved.frame?.width || !saved.frame?.height) return null;
  const baseline = {
    eyeDistance: measurement.baselineEyeDistance,
    faceWidth: measurement.baselineFaceWidth,
    faceHeight: measurement.baselineFaceHeight,
    centerX: measurement.baselineCenterX,
    centerY: measurement.baselineCenterY,
  };
  if (!Object.values(baseline).every(Number.isFinite) || Math.min(baseline.eyeDistance, baseline.faceWidth, baseline.faceHeight) <= 0) {
    return null;
  }
  const anchor = saved.positionAnchor;
  if (anchor && [anchor.x, anchor.y, anchor.height].every(Number.isFinite) && anchor.height > 0) {
    baseline.anchor = anchor;
    const regions = saved.eyeRegions;
    if ([regions?.left, regions?.right].every((region) => region
      && [region.minX, region.minY, region.maxX, region.maxY].every(Number.isFinite)
      && region.minX < region.maxX && region.minY < region.maxY)) {
      baseline.eyeRegions = regions;
    }
  }
  const outline = saved.guideOutline;
  const guideOutline = Array.isArray(outline) && outline.length >= 3
    && outline.every((point) => Number.isFinite(point?.x) && Number.isFinite(point?.y)) ? outline : null;
  return { baseline, frame: saved.frame, guideOutline };
}

function EyeAssessment({ eyeIndex, eye, otherEye, tracking }) {
  const positionGood = ["cover", "checking-cover", "open-eye", "ready"].includes(tracking.status);
  return (
    <div>
      <p className="vision-test__section-label">Your assessment</p>
      <div className="vision-test__eye-list">
        {ACUITY.eyeOrder.map((side, index) => (
          <div
            key={side}
            className={`vision-test__eye-status${index === eyeIndex ? " vision-test__eye-status--active" : ""}${index < eyeIndex ? " vision-test__eye-status--complete" : ""}`}
          >
            <div className="vision-test__eye-status-name">
              {index < eyeIndex ? (
                <CheckCircleIcon size={18} strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <span className="vision-test__eye-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              )}
              <span>{side === "right" ? "Right Eye" : "Left Eye"}</span>
            </div>
            <div className="vision-test__eye-status-state">
              {index === eyeIndex ? "In progress" : index < eyeIndex ? "Complete" : "Up next"}
            </div>
          </div>
        ))}
      </div>
      {positionGood && !DEMO_MODE && (
        <div className="acebedo-va-cover-note">
          <h2>Cover your {otherEye} eye.</h2>
          <p>Keep your {eye} eye open. Rest your hand gently over the other eye without pressing.</p>
        </div>
      )}
    </div>
  );
}

function CameraPreview({ tracking, viewingPosition }) {
  const [hasFrame, setHasFrame] = useState(false);
  const { baseline, frame, guideOutline } = viewingPosition;
  const { status, message, videoRef } = tracking;
  const positionGood = ["cover", "checking-cover", "open-eye", "ready"].includes(status);
  const guideWidth = baseline.faceWidth * frame.width * 1.16;
  const guideHeight = baseline.faceHeight * frame.height * 1.08;
  const guidePoints = guideOutline?.map(({ x, y }) => `${(1 - x) * frame.width},${y * frame.height}`).join(" ");

  return (
    <div className="vision-test__camera-monitor" aria-hidden={status === "ready"}>
      <video
        ref={videoRef}
        muted
        playsInline
        onPlaying={() => setHasFrame(true)}
        className={hasFrame ? undefined : "is-waiting"}
        aria-label="Live camera preview"
      />
      {hasFrame && (
        <svg
          className="vision-test__camera-guide"
          viewBox={`0 0 ${frame.width} ${frame.height}`}
          preserveAspectRatio="xMidYMid slice"
          stroke={positionGood ? "#21c997" : "white"}
          strokeWidth="2"
          fill="none"
          aria-hidden="true"
        >
          {guidePoints ? (
            <polygon points={guidePoints} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          ) : (
            <ellipse
              cx={(1 - baseline.centerX) * frame.width}
              cy={baseline.centerY * frame.height}
              rx={guideWidth / 2}
              ry={guideHeight / 2}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
      )}
      <div className="vision-test__camera-badges" role="status">
        <span className={`vision-test__camera-badge${positionGood ? " is-good" : ""}`}>
          {positionGood ? "Position good" : status === "position" ? "Return to position" : "Checking position"}
        </span>
        {["cover", "open-eye"].includes(status) && (
          <span className="vision-test__camera-badge">{status === "cover" ? "Cover eye" : "Keep eye open"}</span>
        )}
      </div>
      {status !== "ready" && (
        <p className="vision-test__camera-instruction" role="status">
          {message || (hasFrame ? "Hold your viewing position." : "Starting your camera…")}
        </p>
      )}
    </div>
  );
}

export default function ScreeningTests({ stage, onAcuityComplete, onDuochromeComplete, onClockDialComplete, onReturnToSetup }) {
  const [viewingPosition] = useState(readViewingPosition);
  const [calibration] = useState(() => readSession(SESSION_KEYS.calibration));
  const [selectedEye, setSelectedEye] = useState({ stage, index: 0 });
  const eyeIndex = selectedEye.stage === stage ? selectedEye.index : 0;
  const eye = ACUITY.eyeOrder[eyeIndex];
  const otherEye = eye === "right" ? "left" : "right";
  const setupError = !viewingPosition
    ? "Your viewing position was not found. Return to Setup to confirm it."
    : !calibration?.pixelsPerMm
      ? "Screen calibration was not found. Return to Setup to complete it."
      : "";

  const tracking = useScreeningTracking({ ...viewingPosition, eye, stage, setupError });
  const advanceEye = () => setSelectedEye({ stage, index: eyeIndex + 1 });
  const testOptions = { eyeIndex, advanceEye, tracking };
  const acuity = useVisualAcuity({ ...testOptions, active: stage === 2, calibration, onComplete: onAcuityComplete });
  const duochrome = useDuochrome({ ...testOptions, onComplete: onDuochromeComplete });
  const clockDial = useClockDial({ ...testOptions, onComplete: onClockDialComplete });
  const { target, ...test } = stage === 2 ? acuity : stage === 3 ? duochrome : clockDial;
  const error = setupError || tracking.cameraError;

  return (
    <VisionTestLayout
      {...test}
      alignPanels={stage === 2 || stage === 3}
      assessment={<EyeAssessment eyeIndex={eyeIndex} eye={eye} otherEye={otherEye} tracking={tracking} />}
      testSurface={error ? (
        <div className="vision-test__blocked" role="alert">
          <h2 className="vision-test__blocked-title">Camera check unavailable</h2>
          <p className="vision-test__blocked-copy">{error}</p>
          <button type="button" className="acebedo-btn acebedo-btn-primary" onClick={onReturnToSetup}>Return to Setup</button>
        </div>
      ) : (
        <>
          <CameraPreview tracking={tracking} viewingPosition={viewingPosition} />
          {tracking.status === "ready" && (
            <div className="vision-test__surface-content vision-test__active-target">
              <span className="vision-test__surface-eye">{eye === "right" ? "OD · RIGHT EYE" : "OS · LEFT EYE"}</span>
              {target}
              <p className="vision-test__surface-instruction">Take your time. There’s no timer.</p>
            </div>
          )}
        </>
      )}
    />
  );
}

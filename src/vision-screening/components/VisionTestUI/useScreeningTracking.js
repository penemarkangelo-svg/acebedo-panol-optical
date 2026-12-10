import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FaceLandmarker, FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { CAMERA, DEMO_MODE, MEDIAPIPE, POSITION_MONITOR } from "../../constants/screeningConfig";
import { getFacePositionAnchor, getMovementMessage, getRelativeFaceMetrics } from "../../utils/facePosition";
import { getEyeRegion, getHandRegionOverlap, projectEyeRegion } from "../../utils/eyeCover";

const {
  checkIntervalMs, positionSettlingMs, positionWarningConfirmMs, maxFrameAgeMs,
  tolerance, handCropRetryMs, questionHoldMs,
} = POSITION_MONITOR;

function detectHandsNearEye(video, tracker, context, region, baseline) {
  const { videoWidth, videoHeight } = video;
  // Keep fingers, palm and wrist in frame, with space below the eye.
  const size = Math.min(videoWidth, videoHeight, Math.max(
    baseline.faceWidth * videoWidth * 2.4,
    baseline.faceHeight * videoHeight * 2.1,
  ));
  if (size <= 0) return [];
  const eyeX = (region.minX + region.maxX) * videoWidth / 2;
  const eyeY = (region.minY + region.maxY) * videoHeight / 2;
  const left = Math.max(0, Math.min(eyeX - size / 2, videoWidth - size));
  const top = Math.max(0, Math.min(eyeY - size * 0.36, videoHeight - size));
  const { width, height } = context.canvas;
  context.drawImage(video, left, top, size, size, 0, 0, width, height);
  const hands = tracker.detect(context.canvas).landmarks ?? [];

  // Undo the crop so hand and eye regions share the same raw video coordinates.
  return hands.map((hand) => hand.map(({ x, y }) => ({
    x: (left + x * size) / videoWidth,
    y: (top + y * size) / videoHeight,
  })));
}

function getPositionIssue(landmarks, anchor, baseline) {
  let scaleRatio;
  let offsetX;
  let offsetY;
  if (baseline.anchor) {
    if (!anchor) return "Keep your face visible inside the guide.";
    scaleRatio = anchor.height / baseline.anchor.height;
    offsetX = anchor.x - baseline.anchor.x;
    offsetY = anchor.y - baseline.anchor.y;
  } else {
    const metrics = getRelativeFaceMetrics(landmarks);
    if (!metrics) return "Keep your face visible inside the guide.";
    scaleRatio = metrics.eyeDistance / baseline.eyeDistance;
    offsetX = metrics.centerX - baseline.centerX;
    offsetY = metrics.centerY - baseline.centerY;
  }

  const scaleExceeded = Math.abs(scaleRatio - 1) > tolerance.scale;
  const xExceeded = Math.abs(offsetX) > baseline.faceWidth * tolerance.x;
  const yExceeded = Math.abs(offsetY) > baseline.faceHeight * tolerance.y;
  return scaleExceeded || xExceeded || yExceeded
    ? getMovementMessage({ scaleExceeded, xExceeded, yExceeded, scaleRatio })
    : "";
}

export default function useScreeningTracking({ baseline, frame, eye, stage, setupError }) {
  const videoRef = useRef(null);
  const activeEye = useRef({ eye, stage });
  const latest = useRef({ status: "starting", eye, stage, message: "" });
  const [snapshot, setSnapshot] = useState(latest.current);
  const [cameraError, setCameraError] = useState("");

  useLayoutEffect(() => {
    activeEye.current = { eye, stage };
  }, [eye, stage]);

  useEffect(() => {
    if (setupError) return;
    const video = videoRef.current;
    let cancelled = false;
    let stream;
    let faceTracker;
    let handTracker;
    let croppedHandTracker;
    let cropContext;
    let lastCropAt = -Infinity;
    let animation;
    let lastCheck = -Infinity;
    let lastVideoTime = -1;
    let inPositionSince = null;
    let positionIssueSince = null;
    let lastVerifiedAt = -Infinity;
    let coverFromCrop = false;
    let coverEye;
    let coverStage;

    function report(status, message = "") {
      const previous = latest.current;
      const next = { ...activeEye.current, status, message, sampledAt: performance.now() };
      latest.current = next;
      if (previous.status !== status || previous.message !== message || previous.eye !== next.eye || previous.stage !== next.stage) {
        setSnapshot(next);
      }
    }

    function reportInterruption(now, status, message) {
      const previous = latest.current;
      const { eye, stage } = activeEye.current;
      // Suspend scoring immediately but keep the current question through a brief miss.
      latest.current = { ...previous, sampledAt: -Infinity };
      if (previous.status === "ready" && previous.eye === eye && previous.stage === stage
        && now - lastVerifiedAt < questionHoldMs) return;
      report(status, message);
    }

    function stop() {
      cancelled = true;
      cancelAnimationFrame(animation);
      stream?.getTracks().forEach((track) => track.stop());
      if (video.srcObject === stream) video.srcObject = null;
      faceTracker?.close();
      handTracker?.close();
      croppedHandTracker?.close();
    }

    function detect(now) {
      if (cancelled) return;
      animation = requestAnimationFrame(detect);
      if (now - lastCheck < checkIntervalMs || video.readyState < 2 || video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;
      lastCheck = now;

      try {
        const result = faceTracker.detectForVideo(video, now);
        const faces = result.faceLandmarks ?? [];
        const face = faces[0];
        const anchor = getFacePositionAnchor(face);
        const positionIssue = faces.length > 1
          ? "Only one person should be visible in the camera."
          : getPositionIssue(face, anchor, baseline);
        if (positionIssue) {
          positionIssueSince ??= now;
          // Pause answers on the first failed check. Wait through a brief tracking
          // interruption before replacing the hand instruction with a position warning.
          latest.current = { ...latest.current, sampledAt: -Infinity };
          if (inPositionSince !== null && now - positionIssueSince < positionWarningConfirmMs) return;
          inPositionSince = null;
          reportInterruption(now, "position", positionIssue);
          return;
        }

        positionIssueSince = null;
        inPositionSince ??= now;
        if (now - inPositionSince < positionSettlingMs) {
          reportInterruption(now, "settling", "Hold your viewing position for a moment.");
          return;
        }

        if (DEMO_MODE) {
          lastVerifiedAt = now;
          report("ready");
          return;
        }

        const { eye: currentEye, stage: currentStage } = activeEye.current;
        if (coverEye !== currentEye || coverStage !== currentStage) {
          coverEye = currentEye;
          coverStage = currentStage;
          lastVerifiedAt = -Infinity;
          coverFromCrop = false;
          lastCropAt = -Infinity;
        }
        const otherEye = currentEye === "right" ? "left" : "right";
        let hands = handTracker.detectForVideo(video, now).landmarks ?? [];
        // The hand can move the live eyelid landmarks even when the head is still.
        const eyeRegion = (side) => baseline.eyeRegions && anchor
          ? projectEyeRegion(baseline.eyeRegions[side], baseline.anchor, anchor)
          : getEyeRegion(face, side);
        const { handEyeOverlapThreshold, testingEyeHandOverlapThreshold } = POSITION_MONITOR;
        const targetRegion = eyeRegion(otherEye);
        const testingRegion = eyeRegion(currentEye);
        let targetOverlap = getHandRegionOverlap(targetRegion, hands);
        let testingOverlap = getHandRegionOverlap(testingRegion, hands);
        const foundInFullFrame = targetOverlap >= handEyeOverlapThreshold;
        const cropInterval = coverFromCrop && now - lastVerifiedAt < questionHoldMs
          ? checkIntervalMs
          : handCropRetryMs;

        if (croppedHandTracker && targetRegion && !foundInFullFrame
          && testingOverlap < testingEyeHandOverlapThreshold && now - lastCropAt >= cropInterval) {
          lastCropAt = now;
          try {
            const croppedHands = detectHandsNearEye(video, croppedHandTracker, cropContext, targetRegion, baseline);
            hands = hands.concat(croppedHands);
            targetOverlap = Math.max(targetOverlap, getHandRegionOverlap(targetRegion, croppedHands));
            testingOverlap = Math.max(testingOverlap, getHandRegionOverlap(testingRegion, croppedHands));
          } catch (error) {
            console.warn("Cropped hand detection unavailable:", error);
            croppedHandTracker.close();
            croppedHandTracker = null;
          }
        }

        if (testingOverlap >= testingEyeHandOverlapThreshold) {
          reportInterruption(now, "cover", `Keep your ${currentEye} eye clear. Cover your ${otherEye} eye.`);
          return;
        }
        if (targetOverlap < handEyeOverlapThreshold) {
          reportInterruption(now, "cover", hands.length
            ? `Move your hand over your ${otherEye} eye.`
            : `Hand not detected. Keep your hand visible as you cover your ${otherEye} eye.`);
          return;
        }

        const blink = result.faceBlendshapes?.[0]?.categories.find(
          ({ categoryName }) => categoryName === (currentEye === "right" ? "eyeBlinkRight" : "eyeBlinkLeft")
        );
        if (!blink) {
          reportInterruption(now, "open-eye", "Keep your testing eye visible to the camera.");
        } else if (blink.score > POSITION_MONITOR.eyeCoveredThreshold) {
          reportInterruption(now, "open-eye", `Keep your ${currentEye} eye open.`);
        } else {
          lastVerifiedAt = now;
          coverFromCrop = !foundInFullFrame;
          report("ready");
        }
      } catch (error) {
        console.error("Screening tracking check failed:", error);
        inPositionSince = null;
        positionIssueSince = null;
        reportInterruption(now, "position", "Keep your face visible inside the guide.");
      }
    }

    async function openCamera() {
      const opened = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: CAMERA.width }, height: { ideal: CAMERA.height } },
        audio: false,
      });
      if (cancelled) {
        opened.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = opened;
      video.srcObject = stream;
      await video.play();
      if (cancelled) return;
      if (Math.abs(video.videoWidth / video.videoHeight - frame.width / frame.height) > 0.05) {
        throw new Error("The camera view changed since setup. Return to Setup to confirm your viewing position.");
      }
    }

    async function openTrackers() {
      const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE.wasmUrl);
      if (cancelled) return;
      const handOptions = {
        baseOptions: { modelAssetPath: MEDIAPIPE.handModelUrl, delegate: "GPU" },
        numHands: 2,
        minHandDetectionConfidence: POSITION_MONITOR.handDetectionConfidence,
        minHandPresenceConfidence: POSITION_MONITOR.handDetectionConfidence,
        minTrackingConfidence: POSITION_MONITOR.handDetectionConfidence,
      };
      await Promise.all([
        FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MEDIAPIPE.modelUrl, delegate: "GPU" },
          runningMode: "VIDEO",
          numFaces: 2,
          minFaceDetectionConfidence: 0.6,
          minFacePresenceConfidence: 0.6,
          minTrackingConfidence: 0.6,
          outputFaceBlendshapes: !DEMO_MODE,
        }).then((tracker) => {
          if (cancelled) tracker.close();
          else faceTracker = tracker;
        }),
        !DEMO_MODE && HandLandmarker.createFromOptions(vision, {
          ...handOptions,
          runningMode: "VIDEO",
        }).then((tracker) => {
          if (cancelled) tracker.close();
          else handTracker = tracker;
        }),
      ]);

      if (!DEMO_MODE && !cancelled) {
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 256;
        cropContext = canvas.getContext("2d");
        if (cropContext) {
          // Use a separate image-mode model so cropping never changes the video tracker's coordinates.
          HandLandmarker.createFromOptions(vision, { ...handOptions, runningMode: "IMAGE" })
            .then((tracker) => {
              if (cancelled) tracker.close();
              else croppedHandTracker = tracker;
            })
            .catch((error) => {
              if (!cancelled) console.warn("Unable to start cropped hand detection:", error);
            });
        }
      }
    }

    Promise.all([openCamera(), openTrackers()]).then(() => {
      if (!cancelled) animation = requestAnimationFrame(detect);
    }).catch((error) => {
      if (cancelled) return;
      console.error("Unable to start screening camera or tracking:", error);
      const message = error.message?.startsWith("The camera view changed")
        ? error.message
        : "Camera or tracking could not start. Check camera access and return to Setup to try again.";
      setCameraError(message);
      stop();
    });

    return () => {
      if (!cancelled) stop();
    };
  }, [baseline, frame, setupError]);

  const isCurrent = (reading) => reading.eye === eye && reading.stage === stage;
  const status = isCurrent(snapshot) || ["starting", "position", "settling"].includes(snapshot.status)
    ? snapshot.status
    : "checking-cover";
  const ready = status === "ready";

  function canAnswer() {
    const reading = latest.current;
    return !cameraError && ready && isCurrent(reading) && reading.status === "ready"
      && performance.now() - reading.sampledAt <= maxFrameAgeMs;
  }

  return { videoRef, cameraError, status, message: status === snapshot.status ? snapshot.message : "", canAnswer };
}

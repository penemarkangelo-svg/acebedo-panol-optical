import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { overlayUrl } from "../lib/arOverlay";
import { FACE_OVAL, MODEL_WIDTH, starlightPose } from "../ar/starlight3DPose";

function disposeModel(root) {
  root?.traverse((object) => {
    object.geometry?.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => { material?.map?.dispose(); material?.dispose(); });
  });
}

export default function StarLight3DOverlay({ points, videoRef, onAssetStateChange, assetPath, modelPath, overlayPath }) {
  const containerRef = useRef(null);
  const latestPoints = useRef(points);
  useEffect(() => { latestPoints.current = points; }, [points]);
  useEffect(() => {
    let disposed = false, animation = 0, model = null, renderer = null, fitted = false, environment = null;
    let failed = false;
    const container = containerRef.current;
    // Strict Mode can run setup/cleanup/setup on the same mounted element.
    // Each renderer must own a fresh canvas so old context-loss events cannot
    // destroy the replacement renderer's context.
    const canvas = document.createElement("canvas");
    Object.assign(canvas.style, { width: "100%", height: "100%", display: "block", background: "transparent", visibility: "hidden" });
    container.appendChild(canvas);
    const report = (status) => { if (!disposed) onAssetStateChange({ path: assetPath, status }); };
    const fail = (stage, error) => {
      if (disposed || failed) return;
      failed = true;
      canvas.style.visibility = "hidden";
      cancelAnimationFrame(animation);
      console.warn(`3D try-on ${stage} failed`, error);
      report("error");
    };
    report("loading");
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 5000);
    camera.position.z = 1500;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x575754, 0.8));
    const light = new THREE.DirectionalLight(0xffffff, 1.4); light.position.set(-200, 300, 600); scene.add(light);
    const fill = new THREE.DirectionalLight(0xffffff, 0.6); fill.position.set(300, 0, 500); scene.add(fill);
    // A depth-only face fan masks the temples, without covering the webcam image.
    const faceGeometry = new THREE.BufferGeometry();
    const facePositions = new Float32Array((FACE_OVAL.length + 1) * 3);
    faceGeometry.setAttribute("position", new THREE.BufferAttribute(facePositions, 3));
    const indices = [];
    for (let i = 0; i < FACE_OVAL.length; i++) indices.push(0, i + 1, (i + 1) % FACE_OVAL.length + 1);
    faceGeometry.setIndex(indices);
    const faceMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, side: THREE.DoubleSide });
    const faceMask = new THREE.Mesh(faceGeometry, faceMaterial);
    faceMask.renderOrder = -1; faceMask.frustumCulled = false; faceMask.visible = false; scene.add(faceMask);
    const targetQuaternion = new THREE.Quaternion();
    const shear = new THREE.Matrix4();
    const onContextLost = (event) => { event.preventDefault(); fail("graphics context", "WebGL context lost"); };
    canvas.addEventListener("webglcontextlost", onContextLost);

    async function start() {
      try {
        renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setClearColor(0x000000, 0);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        const pmrem = new THREE.PMREMGenerator(renderer);
        const room = new RoomEnvironment();
        try { environment = pmrem.fromScene(room, 0.04); scene.environment = environment.texture; }
        finally { room.dispose(); pmrem.dispose(); }
        const loaded = await new GLTFLoader().loadAsync(modelPath);
        if (disposed || failed) { disposeModel(loaded.scene); return; }
        model = loaded.scene;
        const originalMaterials = new Set();
        const arms = [];
        model.traverse((object) => {
          if (!object.isMesh) return;
          const arm = object.name.startsWith("arm_");
          object.visible = arm || !overlayPath;
          originalMaterials.add(object.material);
          // GLTFLoader shares a material across meshes. Clone before changing
          // depthTest, otherwise the last front mesh disables it for all arms.
          object.material = object.material.clone();
          if (object.material.isMeshStandardMaterial && !object.material.transparent) {
            object.material.roughness = Math.max(0.24, Math.min(0.42, object.material.roughness));
            object.material.envMapIntensity = 0.85;
          }
          // Only temples are occluded by the coarse face surface; front parts
          // stay visible above it, avoiding a nose fan cutting through the bridge.
          object.material.depthTest = arm;
          const lens = object.name.startsWith("lens_");
          object.renderOrder = arm ? 0 : lens ? 1 : 2;
          if (lens) object.material.depthWrite = false;
          if (arm) {
            object.material.transparent = true;
            object.updateMatrix();
            arms.push({ object, base: object.matrix.clone(), side: object.name.endsWith("-1") ? 0 : 1, offset: 0 });
            object.matrixAutoUpdate = false;
          }
        });
        originalMaterials.forEach((material) => material.dispose());
        let front;
        let imageWidth;
        let imageHeight;
        if (overlayPath) {
          const texture = await new THREE.TextureLoader().loadAsync(overlayUrl(overlayPath));
          if (disposed || failed) { texture.dispose(); return; }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
          imageWidth = texture.image.naturalWidth;
          imageHeight = texture.image.naturalHeight;
          front = new THREE.Mesh(
            new THREE.PlaneGeometry(MODEL_WIDTH, MODEL_WIDTH * imageHeight / imageWidth),
            new THREE.MeshBasicMaterial({
              map: texture, transparent: true, toneMapped: false,
              depthTest: false, depthWrite: false, side: THREE.DoubleSide,
            }),
          );
          front.renderOrder = 3;
          model.add(front);
        }
        model.visible = false; scene.add(model);
        let previousWidth = 0, previousHeight = 0;
        const draw = () => {
          if (disposed) return;
          try {
            const { width, height } = container.getBoundingClientRect();
            if (!width || !height) { animation = requestAnimationFrame(draw); return; }
            if (width !== previousWidth || height !== previousHeight) {
              renderer.setSize(width, height, false);
              camera.left = -width / 2; camera.right = width / 2; camera.top = height / 2; camera.bottom = -height / 2;
              camera.updateProjectionMatrix(); previousWidth = width; previousHeight = height;
            }
            const video = videoRef.current;
            const landmarks = latestPoints.current;
            const pose = starlightPose(landmarks, video?.videoWidth, video?.videoHeight, width, height, overlayPath, imageWidth, imageHeight);
            model.visible = faceMask.visible = Boolean(pose);
            if (pose) {
              targetQuaternion.setFromRotationMatrix(pose.rotation);
              front?.position.set(pose.frontX, pose.frontY, 0);
              model.position.copy(pose.position);
              model.scale.setScalar(pose.scale);
              model.quaternion.copy(targetQuaternion);
              // Avoid projecting the rear tips outside the PNG in front view.
              const yaw = pose.rotation.elements[2];
              // Tilt temples gently toward the side-of-head proxy while keeping
              // the hinge fixed. Both pieces of a split arm use the same shear.
              for (const arm of arms) {
                arm.object.material.opacity = THREE.MathUtils.smoothstep(Math.abs(yaw), 0.06, 0.24);
                const target = THREE.MathUtils.clamp(pose.templeY[arm.side] - 0.12, -0.30, 0.10);
                arm.offset = fitted ? THREE.MathUtils.lerp(arm.offset, target, 0.35) : target;
                shear.set(
                  1, 0, 0, 0,
                  0, 1, -arm.offset / 1.5, -arm.offset * 0.04 / 1.5,
                  0, 0, 1, 0,
                  0, 0, 0, 1,
                );
                arm.object.matrix.multiplyMatrices(shear, arm.base);
                arm.object.matrixWorldNeedsUpdate = true;
              }
              fitted = true;
              [168, ...FACE_OVAL].forEach((index, i) => {
                const vertex = pose.project(landmarks[index]);
                facePositions.set(vertex.toArray(), i * 3);
              });
              faceGeometry.attributes.position.needsUpdate = true;
            } else fitted = false;
            renderer.render(scene, camera);
            if (canvas.style.visibility !== "visible") {
              canvas.style.visibility = "visible";
              report("ready");
            }
            animation = requestAnimationFrame(draw);
          } catch (error) { fail("render", error); }
        };
        draw();
      } catch (error) {
        fail("initialization/model load", error);
      }
    }
    start();
    return () => {
      disposed = true; cancelAnimationFrame(animation);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      disposeModel(model); faceGeometry.dispose(); faceMaterial.dispose(); environment?.dispose(); renderer?.dispose(); renderer?.forceContextLoss();
      canvas.remove();
    };
  }, [videoRef, onAssetStateChange, assetPath, modelPath, overlayPath]);
  return <div ref={containerRef} role="img" aria-label="Experimental 3D eyewear" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", transform: "scaleX(-1)", pointerEvents: "none" }} />;
}

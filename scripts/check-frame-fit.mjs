import { readdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { framePlacement } from "../src/ar/framePlacement.js";
import { starlightPose } from "../src/ar/starlight3DPose.js";

let checks = 0;
for (const file of readdirSync("public/ar").filter(name => name.endsWith(".png")).concat("upload")) {
  const path = file === "upload" ? "uploads/custom.png" : "/ar/" + file;
  const data = file === "upload" ? null : readFileSync("public" + path);
  const imageWidth = data?.readUInt32BE(16) ?? 900;
  const imageHeight = data?.readUInt32BE(20) ?? 315;
  for (const [w,h] of [[360,640],[960,540]]) for (const tilt of [0,0.22]) for (const yaw of [0,0.4]) {
    const k = Math.max(w/640,h/480);
    const map = p => ({x:w/2+(p.x-.5)*640*k,y:h/2+(p.y-.5)*480*k});
    const points = [];
    for (const [id,x,y] of [[33,-75,0],[133,-25,0],[362,25,0],[263,75,0],[468,-48,2],[473,48,2],[10,0,-90],[152,0,130],[127,-110,0],[356,110,0]]) {
      points[id] = {x:.5+(x*Math.cos(yaw)*Math.cos(tilt)-y*Math.sin(tilt))/640,
        y:.5+(x*Math.cos(yaw)*Math.sin(tilt)+y*Math.cos(tilt))/480,z:x*Math.sin(yaw)/640};
    }
    const fit = framePlacement({path,points,map,imageWidth,imageHeight});
    const pose = starlightPose(points,640,480,w,h,path,imageWidth,imageHeight);
    for (const i of [0,1]) for (const j of [0,1]) {
      const p = new Vector3(pose.frontX+(i-.5)*2.52,pose.frontY+(.5-j)*2.52*imageHeight/imageWidth,0)
        .applyMatrix4(pose.rotation).multiplyScalar(pose.scale).add(pose.position);
      // Yaw foreshortens width only. The 3D rim retains its physical height.
      const x = fit.offsetX+i*fit.width, y = (fit.offsetY+j*fit.height)/Math.cos(yaw);
      assert.ok(Math.abs(w/2+p.x-fit.x-x*Math.cos(fit.angle)+y*Math.sin(fit.angle))<1e-6,path);
      assert.ok(Math.abs(h/2-p.y-fit.y-x*Math.sin(fit.angle)-y*Math.cos(fit.angle))<1e-6,path);
    }
    checks++;
  }
}
console.log(checks, "placement cases passed");


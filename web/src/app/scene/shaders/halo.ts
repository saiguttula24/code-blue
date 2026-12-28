import { GLOWS } from '../floor-plan';

/** Squares that always look at the visitor. Without light they have no size. */
export const HALO_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform vec3 glows[${GLOWS}];
uniform vec4 lantern;
uniform vec2 calm;
in vec3 position;
in vec3 place;
in float glow;
out vec2 spot;
flat out vec3 color;
void main() {
  bool isLantern = gl_InstanceID == 0;
  float darkness = 1.0 - min(calm.x, calm.y);
  color = isLantern ? vec3(1.0, 0.7, 0.36) * lantern.w * 0.5 : glows[int(glow)] * 0.24 * darkness;
  spot = position.xy;
  vec4 middle = viewMatrix * vec4(isLantern ? lantern.xyz : place, 1.0);
  // A little towards the visitor, so that the lamp itself does not cut into its halo
  middle.z += 0.25;
  float size = dot(color, vec3(1.0)) > 0.01 ? (isLantern ? 0.95 : 0.6) : 0.0;
  middle.xy += position.xy * size;
  gl_Position = projectionMatrix * middle;
}
`;

export const HALO_FRAGMENT = /* glsl */ `
precision highp float;
in vec2 spot;
flat in vec3 color;
out vec4 result;
void main() {
  float near = max(0.0, 1.0 - length(spot));
  result = vec4(color * near * near * near, 0.0);
}
`;

import { HEAD } from '../looks';
import { LIGHT } from './light';

const WOOD = 'const vec3 WOOD = vec3(0.74, 0.5, 0.31);';

/** Bends, tilts and turns a wooden figure. Below the hip it is legs when it stands and a lap when it sits. */
const FIGURE = /* glsl */ `
precision highp float;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
in vec3 position;
in vec3 normal;
in vec4 spot;
in vec4 pose;
in vec4 body;

const float HIP = 0.44;
const float KNEE = 0.13;
const float NECK = 0.7;

mat2 turned(float angle) { return mat2(cos(angle), sin(angle), -sin(angle), cos(angle)); }

void bend(inout vec3 p, inout vec3 n) {
  float down = HIP - p.y;
  if (down > 0.0) {
    float angle = pose.z * 1.5708;
    float inBend = min(down, angle * KNEE);
    float a = inBend / KNEE;
    vec2 legs = vec2(-cos(a), sin(a));
    vec2 front = vec2(sin(a), cos(a));
    vec2 spine = vec2(HIP - KNEE * sin(a), KNEE * (1.0 - cos(a))) + legs * (down - inBend) * mix(1.0, 0.72, pose.z);
    float slim = mix(1.0, 0.74, pose.z * smoothstep(0.0, 0.16, down));
    p = vec3(p.x * mix(1.0, slim, 0.6), spine + front * p.z * slim);
    n = vec3(n.x, front * n.z - legs * n.y);
  }
  // A sitting figure is lower than its bent shape
  p.y -= pose.z * 0.22;
  if (position.y > NECK) {
    mat2 back = turned(pose.w * 0.75);
    p.yz = back * (p.yz - vec2(NECK, 0.0)) + vec2(NECK, 0.0);
    n.yz = back * n.yz;
  }
  mat2 bow = turned(-pose.x);
  mat2 tilt = turned(pose.y);
  p.yz = bow * p.yz;
  n.yz = bow * n.yz;
  p.xy = tilt * p.xy;
  n.xy = tilt * n.xy;
  mat2 heading = turned(-spot.w);
  p.xz = heading * p.xz;
  n.xz = heading * n.xz;
  p = p * body.w + spot.xyz;
}
`;

export const FIGURE_VERTEX = /* glsl */ `${FIGURE}
in vec3 hair;
out vec3 at;
out vec3 facing;
out vec3 local;
flat out vec3 coat;
flat out vec3 top;
flat out float shine;
void main() {
  vec3 p = position;
  vec3 n = normal;
  bend(p, n);
  at = p;
  facing = n;
  local = position;
  coat = body.rgb;
  top = hair;
  // The engineer is easy to find, also in a dark room
  shine = gl_InstanceID == 0 ? 0.3 : 0.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const FIGURE_SHADE_VERTEX = /* glsl */ `${FIGURE}
void main() {
  vec3 p = position;
  vec3 n = normal;
  bend(p, n);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

/** The hair is painted onto the back of the head. */
export const FIGURE_FRAGMENT = /* glsl */ `${LIGHT}
in vec3 at;
in vec3 facing;
in vec3 local;
flat in vec3 coat;
flat in vec3 top;
flat in float shine;
${WOOD}
void main() {
  vec3 normal = normalize(facing);
  float isCalm = calmAt(at);
  float sun = sunOn(at, normal, isCalm);
  vec3 head = (local - vec3(0.0, ${HEAD.middle}, 0.0)) / ${HEAD.radius};
  float edge = dot(head, vec3(0.0, 0.62, -0.78)) - 0.12;
  float isHair = smoothstep(-0.5, 0.5, edge / max(fwidth(edge), 0.0001));
  vec3 surface = local.y > 0.7 ? mix(WOOD, top, isHair) : coat;
  float open = (0.55 + 0.45 * normal.y) * mix(0.5, 1.0, smoothstep(0.0, 0.4, at.y));
  result = vec4(onScreen(surface * (lightAt(at, normal, sun, open, open, isCalm) + shine)), 1.0);
}
`;

/** The arms of the engineer. The lantern hangs from the hand, whatever the arm does. */
const ARM = /* glsl */ `${FIGURE}
in float part;
in float side;
uniform vec3 arms;
vec3 reached(out vec3 n) {
  float lift = side > 0.0 ? arms.x : arms.y;
  mat2 arm = turned(-lift);
  vec3 p = position;
  n = normal;
  if (part < 1.5) {
    p.yz = arm * p.yz;
    n.yz = arm * n.yz;
  } else {
    p.xy = turned(arms.z) * p.xy;
    p.yz += arm * vec2(-0.31, 0.0);
  }
  // A raised arm points away from the head
  p.x += side * 0.2 * smoothstep(1.8, 2.8, lift) * (part < 1.5 ? clamp(-position.y / 0.31, 0.0, 1.0) : 1.0);
  p += vec3(side * 0.142, 0.59, 0.0);
  bend(p, n);
  return p;
}
`;

export const ARM_VERTEX = /* glsl */ `${ARM}
out vec3 at;
out vec3 facing;
flat out float material;
void main() {
  at = reached(facing);
  material = part;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}
`;

export const ARM_SHADE_VERTEX = /* glsl */ `${ARM}
void main() {
  vec3 n;
  gl_Position = projectionMatrix * viewMatrix * vec4(reached(n), 1.0);
}
`;

export const ARM_FRAGMENT = /* glsl */ `${LIGHT}
${WOOD}
uniform vec3 coat;
in vec3 at;
in vec3 facing;
flat in float material;
void main() {
  vec3 normal = normalize(facing);
  float isCalm = calmAt(at);
  float sun = sunOn(at, normal, isCalm);
  float open = 0.55 + 0.45 * normal.y;
  vec3 surface = material < 0.5 ? coat : material < 1.5 ? WOOD : vec3(0.06);
  vec3 lit = material > 2.5 ? vec3(1.6, 1.15, 0.6) : surface * (lightAt(at, normal, sun, open, open, isCalm) + 0.3);
  result = vec4(onScreen(lit), 1.0);
}
`;

/** The dark spot where a figure touches the floor */
export const CONTACT_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
in vec3 position;
in vec4 spot;
in vec4 pose;
in vec4 body;
out vec2 place;
out float strength;
void main() {
  place = position.xz;
  strength = (1.0 - pose.z) * smoothstep(0.5, 1.0, body.w / 0.9) * (1.0 - smoothstep(0.0, 0.2, spot.y));
  gl_Position = projectionMatrix * viewMatrix * vec4(position.x * 0.36 + spot.x, 0.008, position.z * 0.36 + spot.z, 1.0);
}
`;

export const CONTACT_FRAGMENT = /* glsl */ `
precision highp float;
in vec2 place;
in float strength;
out vec4 result;
void main() {
  float shade = strength * 0.5 * pow(max(0.0, 1.0 - length(place)), 1.6);
  result = vec4(vec3(0.16, 0.12, 0.1) * shade, shade);
}
`;

import { BOARD, GLOWS, LINES, ROOMS } from '../floor-plan';
import { Cut } from '../workshop';
import { LIGHT } from './light';

export const MODEL_VERTEX = /* glsl */ `
precision highp float;
precision highp int;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat4 modelMatrix;
in vec3 position;
in vec4 normal;
in vec4 paint;
in vec2 fibre;
in uvec4 part;
in vec2 light;
out vec3 at;
out vec3 facing;
out vec4 color;
out vec2 fibres;
centroid out vec2 lightPlace;
flat out uvec4 partOf;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  at = world.xyz;
  facing = mat3(modelMatrix) * normal.xyz;
  color = vec4(pow(paint.rgb, vec3(2.2)), paint.a);
  fibres = fibre;
  lightPlace = light;
  partOf = part;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const MODEL_FRAGMENT = /* glsl */ `${LIGHT}
uniform sampler2D lightMap;
uniform sampler2D grain;
uniform vec3 glows[${GLOWS}];
uniform vec3 lines[${LINES.length + 1}];
in vec3 at;
in vec3 facing;
in vec4 color;
in vec2 fibres;
centroid in vec2 lightPlace;
flat in uvec4 partOf;

/** Thin lines, cut into the surface: how deep, at this spot. They fade when they get too thin to be drawn. */
float engraved(vec2 p, vec2 size) {
  vec2 pixel = fwidth(p);
  vec2 away = abs(fract(p / size + 0.5) - 0.5) * size;
  vec2 line = (1.0 - smoothstep(vec2(0.0), pixel * 1.2 + 0.004, away)) * min(vec2(1.0), 0.009 / pixel);
  return max(line.x, line.y);
}

vec3 finished(vec3 surface) {
  if (color.a > 0.1) {
    vec2 fibre = texture(grain, fibres + vec2(0.37, 0.61) * float(partOf.w)).rg;
    surface *= 1.0 - color.a * dot(fibre, vec2(0.3, 0.2));
  }
  if (partOf.z == ${Cut.Panels}u) surface *= 1.0 - 0.16 * engraved(at.xz - 0.25, vec2(1.5, 0.75));
  if (partOf.z == ${Cut.Tiles}u) surface *= 1.0 - 0.13 * engraved(at.xz, vec2(0.375));
  if (partOf.z == ${Cut.Planks}u) surface *= 1.0 - 0.2 * engraved(at.xz, vec2(100.0, 0.18));
  if (partOf.z == ${Cut.Plywood}u) surface *= 1.0 - 0.34 * engraved(fibres, vec2(100.0, 0.034));
  if (partOf.z == ${Cut.Felt}u) surface *= 0.8 + 0.4 * texture(grain, at.xz * 0.35).b;
  return surface;
}

/** A line on the floor has one color up to a border and another one behind it. Without color it is gray. */
vec3 lineColor(vec3 surface, vec3 line) {
  float strength = fibres.x < line.z ? line.x : line.y;
  vec3 gray = vec3(dot(surface, vec3(0.3, 0.6, 0.1)) * 0.35 + 0.5);
  return mix(gray, surface, strength);
}

/** Red: how much of the sun one sees. Green: the light of the sky. Blue: how much of the sky one sees. */
vec3 daylightAt(vec3 normal, float isCalm) {
  bool isPainted = lightPlace.x >= 0.0;
  vec3 daylight = isPainted ? texture(lightMap, lightPlace).rgb : vec3(1.0, vec2(0.55 + 0.45 * normal.y));
  if (isCalm == 0.0 || daylight.r == 0.0) return daylight;
  vec3 p = (sunMatrix * vec4(at + normal * 0.02, 1.0)).xyz;
  daylight.r *= seen(peopleInSun, p, 0.0007);
  if (!isPainted) daylight.r *= seen(buildingInSun, p, 0.0004);
  return daylight;
}

void main() {
  vec3 normal = normalize(facing);
  float isCalm = calmAt(at);
  vec3 daylight = daylightAt(normal, isCalm);
  vec3 surface = partOf.y > 0u ? lineColor(color.rgb, lines[partOf.y]) : finished(color.rgb);
  vec3 lit = surface * lightAt(at, normal, daylight.r, daylight.g, daylight.b, isCalm);
  // Lamps are white paper, the lights of the programs are dark glass
  if (partOf.x > 0u) lit = lit * (partOf.x > ${ROOMS.length}u ? 0.35 : 1.0) + glows[partOf.x];
  result = vec4(onScreen(lit), 1.0);
}
`;

export const PAPER_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
in vec3 position;
in vec2 light;
out vec3 at;
out vec2 lightPlace;
void main() {
  at = position;
  lightPlace = light;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`;

/** The paper under the model shows only the shadow, everything else is the page. */
export const PAPER_FRAGMENT = /* glsl */ `${LIGHT}
uniform sampler2D lightMap;
uniform vec2 canvas;
in vec3 at;
in vec2 lightPlace;
const vec2 MIDDLE = vec2(${(BOARD.x0 + BOARD.x1) / 2}, ${(BOARD.z0 + BOARD.z1) / 2});
const vec2 HALF = vec2(${(BOARD.x1 - BOARD.x0) / 2}, ${(BOARD.z1 - BOARD.z0) / 2});

void main() {
  vec3 daylight = texture(lightMap, lightPlace).rgb;
  float isCalm = calmAt(at);
  float shade = max(0.0, 0.97 - (daylight.r * 0.5 * isCalm + daylight.g * (1.0 - 0.5 * isCalm)));
  // It runs out before the paper ends, and before the canvas ends
  float away = length(max(abs(at.xz - MIDDLE) - HALF, 0.0));
  vec2 border = min(gl_FragCoord.xy, canvas - gl_FragCoord.xy) / canvas;
  shade *= 0.64 * (1.0 - smoothstep(2.0, 4.6, away)) * smoothstep(0.0, 0.05, min(border.x, border.y));
  result = vec4(vec3(0.17, 0.14, 0.15) * shade, shade);
}
`;

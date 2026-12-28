import { BRIGHTEST } from '../room-light';

/** Everything that has a color is lit here, so that people, walls and trees stand in the same light. */
export const LIGHT = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2DShadow;

uniform sampler2D roomLight;
uniform vec4 roomLightPlace;
uniform sampler2DShadow buildingInSun;
uniform sampler2DShadow peopleInSun;
uniform sampler2DShadow allInBeacon;
uniform mat4 sunMatrix;
uniform mat4 beaconMatrix;
uniform vec3 toSun;
uniform vec3 toBeacon;
uniform vec3 wave;
uniform vec2 calm;
uniform vec4 lantern;

const vec3 SUN = vec3(1.0, 0.94, 0.84) * 0.8;
const vec3 SKY = vec3(0.985, 0.99, 1.0) * 0.585;
const vec3 BOUNCE = vec3(1.0, 0.955, 0.895);
const vec3 NIGHT_SKY = vec3(0.37, 0.45, 0.66) * 0.42;
const vec3 NIGHT_BOUNCE = vec3(0.4, 0.46, 0.62) * 0.34;
const vec3 BEACON = vec3(0.2, 0.42, 1.0) * 1.15;
const vec3 LAMP = vec3(1.0, 0.77, 0.5);

/** Four samples between the texels, each one a mix of four: a soft edge for little work */
float seen(sampler2DShadow map, vec3 p, float reach) {
  vec3 a = vec3(reach, reach, 0.0);
  vec3 b = vec3(reach, -reach, 0.0);
  return 0.25 * (texture(map, p + a) + texture(map, p - a) + texture(map, p + b) + texture(map, p - b));
}

/** 1 in daylight, 0 in the alarm. When the mood changes, the new light spreads from one place like a wave. */
float calmAt(vec3 at) {
  if (calm.x == calm.y) return calm.x;
  return mix(calm.y, calm.x, smoothstep(wave.z - 3.5, wave.z, distance(at.xz, wave.xy)));
}

/** How much of the sun reaches a figure, behind the building and behind other people */
float sunOn(vec3 at, vec3 normal, float isCalm) {
  if (isCalm == 0.0 || dot(normal, toSun) <= 0.0) return 0.0;
  vec3 p = (sunMatrix * vec4(at + normal * 0.035, 1.0)).xyz;
  return seen(buildingInSun, p, 0.0004) * seen(peopleInSun, p, 0.0005);
}

/** back: the light that walls get from the floor, and the floor from the walls */
vec3 dayAt(vec3 at, vec3 normal, float sun, float sky, float back) {
  float side = 1.07 - 0.011 * at.x;
  return side * (SUN * (sun * max(dot(normal, toSun), 0.0)) + SKY * sky + BOUNCE * back);
}

/** The blue light turns over the middle of the house and shines outwards. */
vec3 nightAt(vec3 at, vec3 normal, float sky, float open, float back) {
  vec2 away = at.xz - vec2(7.5, 5.6);
  float distance = length(away) + 0.001;
  float turned = 0.5 - 0.5 * dot(away, toBeacon.xz) / (distance * length(toBeacon.xz));
  float beam = mix(0.5, turned * turned * turned, min(1.0, distance * 0.33));
  float facing = max(dot(normal, toBeacon), 0.0);
  if (facing > 0.0) facing *= seen(allInBeacon, (beaconMatrix * vec4(at + normal * 0.03, 1.0)).xyz, 0.0006);
  return NIGHT_SKY * sky + NIGHT_BOUNCE * back + BEACON * (0.12 * open + beam * facing);
}

vec3 lanternAt(vec3 at, vec3 normal) {
  vec3 toLantern = lantern.xyz - at;
  float near = dot(toLantern, toLantern);
  return LAMP * lantern.w * max(dot(normal, toLantern), 0.0) * inversesqrt(near) / (1.0 + 7.0 * near);
}

/** sun: how much of the sun one sees from there. sky: the light of the sky that arrives, open: how much of it one sees. */
vec3 lightAt(vec3 at, vec3 normal, float sun, float sky, float open, float isCalm) {
  float back = (1.0 - open) * mix(0.62, 0.2, max(normal.y, 0.0));
  vec3 light = vec3(0.0);
  if (isCalm > 0.0) light += isCalm * dayAt(at, normal, sun, sky, back);
  if (isCalm < 1.0) light += (1.0 - isCalm) * nightAt(at, normal, sky, open, back);

  vec2 room = texture(roomLight, (at.xz + normal.xz * 0.12 - roomLightPlace.xy) * roomLightPlace.zw).rg;
  float lamp = room.g * (0.72 + 0.28 * normal.y) * (0.3 + 0.7 * open) * mix(1.05, 0.14, isCalm);
  light = light * room.r * ${BRIGHTEST} + LAMP * lamp;
  return lantern.w > 0.0 ? light + lanternAt(at, normal) : light;
}

/** Bright colors run out softly, like on a photo. The second line comes close to the sRGB curve. */
vec3 onScreen(vec3 color) {
  vec3 above = max(color - 0.8, 0.0);
  color = sqrt(min(color, 0.8) + above / (1.0 + 5.0 * above));
  color *= 1.138 - 0.138 * color;
  return color + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}

out vec4 result;
`;

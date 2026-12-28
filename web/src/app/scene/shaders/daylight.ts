/** Whatever throws shadows is only measured, it needs no color. */
export const SHADE_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat4 modelMatrix;
in vec3 position;
void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }
`;

export const SHADE_FRAGMENT = /* glsl */ `
precision highp float;
out vec4 result;
void main() { result = vec4(1.0); }
`;

/** Paints the light of one direction onto all surfaces, which lie side by side in the light map. */
export const SURFACE_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
in vec3 normal;
in vec2 place;
out vec3 at;
out vec3 facing;
void main() {
  at = position;
  facing = normal;
  gl_Position = vec4(place, 0.0, 1.0);
}
`;

export const SURFACE_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
uniform sampler2DShadow depth;
uniform mat4 matrix;
uniform vec3 direction;
uniform vec3 weight;
in vec3 at;
in vec3 facing;
out vec4 result;
void main() {
  float cosine = dot(facing, direction);
  if (cosine <= 0.0) discard;
  // A little in front of the surface, or it would shade itself
  vec3 p = at + facing * 0.014 + direction * 0.006;
  float seen = texture(depth, (matrix * vec4(p, 1.0)).xyz);
  result = vec4(weight * vec3(seen, vec2(seen * cosine)), 1.0);
}
`;

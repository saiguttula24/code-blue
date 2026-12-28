import {
  CustomBlending,
  GLSL3,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RawShaderMaterial,
  type BufferGeometry,
  type IUniform,
  type ShaderMaterialParameters,
} from 'three';

export type Uniforms = Record<string, IUniform>;

/** Something that is always drawn, exactly where it was built */
export function still(
  geometry: BufferGeometry,
  material: RawShaderMaterial,
): Mesh<BufferGeometry, RawShaderMaterial> {
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

export const drawnWith = (
  vertexShader: string,
  fragmentShader: string,
  uniforms: Uniforms,
  more: ShaderMaterialParameters = {},
): RawShaderMaterial =>
  new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms, ...more });

/** Lies over what is drawn already. The colors are multiplied with their transparency. */
export const OVERLAY: ShaderMaterialParameters = {
  transparent: true,
  depthWrite: false,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
};

/** Adds light to what is drawn already */
export const LIGHT_ON_TOP: ShaderMaterialParameters = { ...OVERLAY, blendDst: OneFactor };

import { Color, Mesh, MeshGeometry, Shader, UniformGroup } from 'pixi.js'
import type { Cable } from '../cables/cable'
import { Ribbon } from '../cables/ribbon'

const vertex = `#version 300 es
in vec2 aPosition;
in vec2 aUV;
out vec2 vCable;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vCable = aUV;
}`

// vCable.y is the distance from the cable's center in world px. Its screen-space gradient gives
// both the pixel size, for smooth edges at any zoom, and the direction across the cable, so the
// light always comes from the top of the screen.
const body = `#version 300 es
precision highp float;
in vec2 vCable;
out vec4 finalColor;
uniform vec4 uColor;
uniform vec4 uWorldColorAlpha;
uniform float uHalf;
uniform float uCasing;
uniform vec3 uCasingColor;
uniform float uDepth;
void main() {
  vec2 across = vec2(dFdx(vCable.y), dFdy(vCable.y));
  float px = max(length(across), 1e-5);
  float d = abs(vCable.y);
  float inside = 1.0 - smoothstep(uHalf - px * 0.5, uHalf + px * 0.5, d);
  float outside = 1.0 - smoothstep(uHalf + uCasing - px * 0.5, uHalf + uCasing + px * 0.5, d);
  float t = clamp(vCable.y / uHalf, -1.0, 1.0);
  float facing = sqrt(1.0 - t * t);
  float lit = facing * 0.7 + t * dot(across / px, vec2(-0.3, 0.95)) * 0.5;
  float shade = 1.0 + uDepth * (lit - 0.62);
  float a = uColor.a;
  vec3 paint = clamp(uColor.rgb * shade, 0.0, a);
  vec3 rgb = mix(uCasingColor * a, paint, inside);
  finalColor = vec4(rgb, a) * outside * uWorldColorAlpha;
}`

const outline = `#version 300 es
precision highp float;
in vec2 vCable;
out vec4 finalColor;
uniform vec4 uColor;
uniform vec4 uWorldColorAlpha;
uniform float uFrom;
uniform float uTo;
void main() {
  float px = max(length(vec2(dFdx(vCable.y), dFdy(vCable.y))), 1e-5);
  float d = abs(vCable.y);
  float band = smoothstep(uFrom - px * 0.5, uFrom + px * 0.5, d)
    * (1.0 - smoothstep(uTo - px * 0.5, uTo + px * 0.5, d));
  finalColor = uColor * band * uWorldColorAlpha;
}`

/** Half the drawn width of a cable, px. */
export const CABLE_HALF = 3.5
/** Strip half width: body, crossing gap and room for a selection outline. */
const EXTENT = CABLE_HALF + 5

/** Shaders shared by every cable. One set per canvas. */
export class CableMaterial {
  private readonly uniforms = new UniformGroup({
    uHalf: { value: CABLE_HALF, type: 'f32' },
    uCasing: { value: 1.6, type: 'f32' },
    uCasingColor: { value: new Float32Array([0, 0, 0]), type: 'vec3<f32>' },
    uDepth: { value: 0.55, type: 'f32' },
  })
  readonly body = Shader.from({
    gl: { vertex, fragment: body },
    resources: { cable: this.uniforms },
  })
  readonly outline = Shader.from({
    gl: { vertex, fragment: outline },
    resources: {
      band: new UniformGroup({
        uFrom: { value: CABLE_HALF + 1.6, type: 'f32' },
        uTo: { value: CABLE_HALF + 3.4, type: 'f32' },
      }),
    },
  })

  /** The gap drawn beside a cable where it crosses another. Matches the canvas behind it. */
  set background(color: number) {
    const [r, g, b] = new Color(color).toRgbArray()
    this.uniforms.uniforms.uCasingColor = new Float32Array([r, g, b])
  }

  /** Strength of the rounded shading. */
  set depth(value: number) {
    this.uniforms.uniforms.uDepth = value
  }
}

/** Draws one cable. Uploads new geometry only when told the cable has moved. */
export class CableMesh extends Mesh<MeshGeometry, Shader> {
  private readonly ribbon: Ribbon

  constructor(material: CableMaterial, cable: Cable) {
    const ribbon = new Ribbon()
    ribbon.build(cable.x, cable.y, cable.n, EXTENT)
    const geometry = new MeshGeometry({
      positions: ribbon.positions,
      uvs: ribbon.uvs,
      indices: ribbon.indices,
    })
    geometry.indexCount = ribbon.indexCount
    super({ geometry, shader: material.body })
    this.ribbon = ribbon
    this.eventMode = 'none'
  }

  /** Bends the ribbon through the first `n` points, in `steps` straight pieces between each two. */
  shape(x: Float64Array, y: Float64Array, n: number, steps = 4): void {
    const { ribbon, geometry } = this
    if (ribbon.build(x, y, n, EXTENT, steps)) {
      geometry.positions = ribbon.positions
      geometry.uvs = ribbon.uvs
      geometry.indices = ribbon.indices
    } else {
      const bytes = ribbon.vertexCount * 2 * 4
      geometry.getBuffer('aPosition').update(bytes)
      geometry.getBuffer('aUV').update(bytes)
    }
    geometry.indexCount = ribbon.indexCount
  }

  /** Pixi would leave the shape on the graphics card. */
  override destroy(): void {
    const { geometry } = this
    super.destroy()
    geometry.destroy(true)
  }
}

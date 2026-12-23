// Post pass: pixel-cluster + ordered (Bayer 8x8) dither + dotted cell mask. `resolve` blends to a clean image.
import * as THREE from 'three';

export const DitherShader = {
  uniforms: {
    tDiffuse: { value: null }, uRT: { value: new THREE.Vector2(1, 1) }, uRes: { value: new THREE.Vector2(1, 1) },
    uCell: { value: 4 }, uDither: { value: 1 }, uDots: { value: 1 }, uLevels: { value: 7 }, uLinear: { value: 0 },
    uExposure: { value: 1 }, uGrain: { value: 0.0 }, uTime: { value: 0 }, uBg: { value: new THREE.Color(0x1a0f13) }, uVig: { value: 0 }
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
  fragmentShader: /* glsl */`
    precision highp float;
    uniform sampler2D tDiffuse; uniform vec2 uRT; uniform vec2 uRes;
    uniform float uCell, uDither, uDots, uLevels, uLinear, uExposure, uGrain, uTime, uVig; uniform vec3 uBg;
    varying vec2 vUv;
    float f2(float x, float y){ return 2.*x + 3.*y - 4.*x*y; }
    float bayer8(vec2 p){
      p = floor(mod(p, 8.)); float v = 0.;
      for(int i=0;i<3;i++){ float s = pow(2., float(i)); float bx = mod(floor(p.x/s), 2.), by = mod(floor(p.y/s), 2.); v += f2(bx,by) * pow(4., float(2-i)); }
      return v/64.;
    }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 fc = gl_FragCoord.xy;
      vec2 cell = floor(fc / uCell);
      vec2 uv = (cell + .5) / uRT;
      if(uCell < 1.01) uv = (floor(fc) + .5) / uRT;
      vec4 s = texture2D(tDiffuse, uv);
      vec3 c = s.rgb;
      if(uLinear > .5){ c = vec3(1.) - exp(-c * uExposure); c = pow(max(c, 0.), vec3(1./2.2)); }
      float a = s.a;
      if(uCell > 1.01 && uDither > .001){
        float th = bayer8(cell) - .5;
        vec3 q = floor(c * uLevels + th * uDither + .5) / uLevels;
        c = mix(c, q, step(.002, a));
      }
      if(uCell > 1.01){
        vec2 l = fract(fc / uCell) - .5;
        float d = length(max(abs(l) - .33, 0.));
        float m = 1. - smoothstep(.05, .13, d);
        c *= mix(1., mix(.40, 1., m), uDots * step(.002, a));
      }
      c = mix(uBg, c, step(.002, a) + step(uLinear, .5) * 0.);
      if(uVig > 0.){ vec2 q = vUv - .5; c *= 1. - uVig * dot(q, q) * 1.6; }
      c += (hash(fc + fract(uTime) * 91.) - .5) * uGrain;
      gl_FragColor = vec4(c, 1.);
    }`
};

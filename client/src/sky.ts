import * as THREE from 'three';

export class StylizedSky {
  readonly mesh: THREE.Mesh;
  private readonly skyColor = new THREE.Color('#c6e5df');
  private readonly horizonColor = new THREE.Color('#f0e5c7');

  constructor() {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uSkyColor: { value: this.skyColor },
        uHorizonColor: { value: this.horizonColor },
      },
      vertexShader: `
        varying vec3 vSkyDirection;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vSkyDirection = normalize(worldPosition.xyz - cameraPosition);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSkyColor;
        uniform vec3 uHorizonColor;
        varying vec3 vSkyDirection;
        void main() {
          float height = normalize(vSkyDirection).y;
          float blend = smoothstep(-0.12, 0.62, height);
          gl_FragColor = vec4(mix(uHorizonColor, uSkyColor, blend), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: true,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 20), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
  }

  setColors(sky: THREE.Color, horizon: THREE.Color): void {
    this.skyColor.copy(sky);
    this.horizonColor.copy(horizon);
  }

  follow(position: THREE.Vector3): void {
    this.mesh.position.copy(position);
  }
}

import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface WaveBackgroundProps {
  color1?: string;
  color2?: string;
  speed?: number;
  type?: 'waves' | 'blob' | 'gradient';
}

export function WaveBackground({ 
  color1 = '#8b5cf6', 
  color2 = '#06b6d4',
  speed = 1,
  type = 'waves'
}: WaveBackgroundProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  
  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uColor1: { value: new THREE.Color(color1) },
    uColor2: { value: new THREE.Color(color2) },
  }), [color1, color2]);

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime * speed;
  });

  const getShaderMaterial = () => {
    switch (type) {
      case 'blob':
        return (
          <shaderMaterial
            uniforms={uniforms}
            vertexShader={`
              varying vec2 vUv;
              uniform float uTime;
              void main() {
                vUv = uv;
                vec3 pos = position;
                pos.z += sin(pos.x * 2.0 + uTime) * 0.3;
                pos.z += cos(pos.y * 2.0 + uTime * 0.7) * 0.3;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
              }
            `}
            fragmentShader={`
              uniform vec3 uColor1;
              uniform vec3 uColor2;
              uniform float uTime;
              varying vec2 vUv;
              void main() {
                float noise = sin(vUv.x * 10.0 + uTime) * cos(vUv.y * 10.0 + uTime * 0.5);
                vec3 color = mix(uColor1, uColor2, noise * 0.5 + 0.5);
                gl_FragColor = vec4(color, 0.6);
              }
            `}
            transparent
          />
        );
      case 'gradient':
        return (
          <shaderMaterial
            uniforms={uniforms}
            vertexShader={`
              varying vec2 vUv;
              void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `}
            fragmentShader={`
              uniform vec3 uColor1;
              uniform vec3 uColor2;
              uniform float uTime;
              varying vec2 vUv;
              void main() {
                float t = sin(uTime * 0.5) * 0.5 + 0.5;
                float gradient = sin(vUv.x * 3.14159 + uTime * 0.3) * 0.5 + 0.5;
                gradient = mix(gradient, vUv.y, 0.5);
                vec3 color = mix(uColor1, uColor2, gradient);
                gl_FragColor = vec4(color, 0.4);
              }
            `}
            transparent
          />
        );
      default: // waves
        return (
          <shaderMaterial
            uniforms={uniforms}
            vertexShader={`
              varying vec2 vUv;
              uniform float uTime;
              void main() {
                vUv = uv;
                vec3 pos = position;
                pos.z = sin(pos.x * 3.0 + uTime) * 0.2 + cos(pos.y * 3.0 + uTime * 0.8) * 0.2;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
              }
            `}
            fragmentShader={`
              uniform vec3 uColor1;
              uniform vec3 uColor2;
              uniform float uTime;
              varying vec2 vUv;
              void main() {
                float wave = sin(vUv.x * 5.0 + uTime) * 0.5 + 0.5;
                vec3 color = mix(uColor1, uColor2, wave);
                gl_FragColor = vec4(color, 0.5);
              }
            `}
            transparent
          />
        );
    }
  };

  return (
    <mesh ref={meshRef} position={[0, 0, -2]} scale={[15, 10, 1]}>
      <planeGeometry args={[1, 1, 32, 32]} />
      {getShaderMaterial()}
    </mesh>
  );
}

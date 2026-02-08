import { Canvas } from '@react-three/fiber';
import { ParticleBackground } from './ParticleBackground';
import { GeometricBackground } from './GeometricBackground';
import { WaveBackground } from './WaveBackground';

export type BackgroundType = 'none' | 'particles' | 'geometric' | 'wave';
export type ParticleType = 'stars' | 'snow' | 'confetti' | 'bubbles';
export type GeometricType = 'wireframe-cube' | 'torus' | 'icosahedron' | 'rings';
export type WaveType = 'waves' | 'blob' | 'gradient';

export interface BackgroundConfig {
  type: BackgroundType;
  particleType?: ParticleType;
  geometricType?: GeometricType;
  waveType?: WaveType;
  color?: string;
  color2?: string;
  speed?: number;
  particleCount?: number;
  particleSize?: number;
  scale?: number;
}

interface SceneBackgroundProps {
  config: BackgroundConfig;
}

export function SceneBackground({ config }: SceneBackgroundProps) {
  if (config.type === 'none') return null;

  return (
    <div className="absolute inset-0 pointer-events-none">
      <Canvas camera={{ position: [0, 0, 5], fov: 75 }}>
        <ambientLight intensity={0.5} />
        {config.type === 'particles' && (
          <ParticleBackground
            type={config.particleType || 'stars'}
            color={config.color || '#ffffff'}
            speed={config.speed || 1}
            count={config.particleCount || 500}
            size={config.particleSize || 2}
          />
        )}
        {config.type === 'geometric' && (
          <GeometricBackground
            type={config.geometricType || 'wireframe-cube'}
            color={config.color || '#8b5cf6'}
            speed={config.speed || 1}
            scale={config.scale || 1}
          />
        )}
        {config.type === 'wave' && (
          <WaveBackground
            type={config.waveType || 'waves'}
            color1={config.color || '#8b5cf6'}
            color2={config.color2 || '#06b6d4'}
            speed={config.speed || 1}
          />
        )}
      </Canvas>
    </div>
  );
}

export { ParticleBackground, GeometricBackground, WaveBackground };

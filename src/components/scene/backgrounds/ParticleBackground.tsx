import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface ParticleBackgroundProps {
  count?: number;
  color?: string;
  speed?: number;
  size?: number;
  type?: 'stars' | 'snow' | 'confetti' | 'bubbles';
}

export function ParticleBackground({ 
  count = 500, 
  color = '#ffffff', 
  speed = 1, 
  size = 2,
  type = 'stars' 
}: ParticleBackgroundProps) {
  const mesh = useRef<THREE.Points>(null);
  
  const [positions, colors, sizes] = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    
    const baseColor = new THREE.Color(color);
    
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 20;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 20;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 10;
      
      if (type === 'confetti') {
        const confettiColor = new THREE.Color().setHSL(Math.random(), 0.8, 0.6);
        colors[i * 3] = confettiColor.r;
        colors[i * 3 + 1] = confettiColor.g;
        colors[i * 3 + 2] = confettiColor.b;
      } else {
        colors[i * 3] = baseColor.r;
        colors[i * 3 + 1] = baseColor.g;
        colors[i * 3 + 2] = baseColor.b;
      }
      
      sizes[i] = size * (0.5 + Math.random() * 0.5);
    }
    
    return [positions, colors, sizes];
  }, [count, color, size, type]);

  useFrame((state, delta) => {
    if (!mesh.current) return;
    
    const positionAttr = mesh.current.geometry.attributes.position;
    const positions = positionAttr.array as Float32Array;
    
    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      
      switch (type) {
        case 'snow':
          positions[idx + 1] -= delta * speed * 0.5;
          positions[idx] += Math.sin(state.clock.elapsedTime + i) * delta * 0.1;
          if (positions[idx + 1] < -10) positions[idx + 1] = 10;
          break;
        case 'bubbles':
          positions[idx + 1] += delta * speed * 0.3;
          positions[idx] += Math.sin(state.clock.elapsedTime * 2 + i) * delta * 0.05;
          if (positions[idx + 1] > 10) positions[idx + 1] = -10;
          break;
        case 'confetti':
          positions[idx + 1] -= delta * speed * 0.8;
          positions[idx] += Math.sin(state.clock.elapsedTime * 3 + i) * delta * 0.2;
          if (positions[idx + 1] < -10) positions[idx + 1] = 10;
          break;
        default: // stars
          positions[idx + 2] += delta * speed * 0.1;
          if (positions[idx + 2] > 5) positions[idx + 2] = -5;
      }
    }
    
    positionAttr.needsUpdate = true;
  });

  return (
    <points ref={mesh}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={count}
          array={positions}
          itemSize={3}
        />
        <bufferAttribute
          attach="attributes-color"
          count={count}
          array={colors}
          itemSize={3}
        />
        <bufferAttribute
          attach="attributes-size"
          count={count}
          array={sizes}
          itemSize={1}
        />
      </bufferGeometry>
      <pointsMaterial
        size={size * 0.02}
        vertexColors
        transparent
        opacity={0.8}
        sizeAttenuation
      />
    </points>
  );
}

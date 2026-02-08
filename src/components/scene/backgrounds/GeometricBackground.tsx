import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface GeometricBackgroundProps {
  color?: string;
  speed?: number;
  type?: 'wireframe-cube' | 'torus' | 'icosahedron' | 'rings';
  scale?: number;
}

export function GeometricBackground({ 
  color = '#8b5cf6', 
  speed = 1,
  type = 'wireframe-cube',
  scale = 1
}: GeometricBackgroundProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const groupRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    if (meshRef.current) {
      meshRef.current.rotation.x += delta * speed * 0.2;
      meshRef.current.rotation.y += delta * speed * 0.3;
    }
    if (groupRef.current) {
      groupRef.current.rotation.z += delta * speed * 0.1;
    }
  });

  const renderGeometry = () => {
    switch (type) {
      case 'torus':
        return (
          <mesh ref={meshRef} scale={scale * 2}>
            <torusGeometry args={[1, 0.4, 16, 100]} />
            <meshBasicMaterial color={color} wireframe />
          </mesh>
        );
      case 'icosahedron':
        return (
          <mesh ref={meshRef} scale={scale * 2}>
            <icosahedronGeometry args={[1.5, 1]} />
            <meshBasicMaterial color={color} wireframe />
          </mesh>
        );
      case 'rings':
        return (
          <group ref={groupRef}>
            {[1, 1.5, 2, 2.5].map((radius, i) => (
              <mesh key={i} rotation={[Math.PI / 2 + i * 0.2, i * 0.3, 0]} scale={scale}>
                <torusGeometry args={[radius, 0.02, 16, 100]} />
                <meshBasicMaterial color={color} transparent opacity={0.6 - i * 0.1} />
              </mesh>
            ))}
          </group>
        );
      default: // wireframe-cube
        return (
          <mesh ref={meshRef} scale={scale * 2}>
            <boxGeometry args={[2, 2, 2]} />
            <meshBasicMaterial color={color} wireframe />
          </mesh>
        );
    }
  };

  return <>{renderGeometry()}</>;
}

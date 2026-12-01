// Carga de autos. El A-4 usa un .glb si existe en src/assets/models/, si no el procedural.
import * as THREE from 'three';
import type { CarId } from '../config';
import { buildA4 } from './a4Procedural';
import { newModel, type CarModel } from './common';
import { buildAlfajor, buildPava } from './others';

// Vite detecta en build si hay un modelo. Soltá `a4.glb` en src/assets/models/ y volvé a buildear.
const glbs = import.meta.glob('../assets/models/*.glb', { query: '?url', import: 'default', eager: true }) as Record<
  string,
  string
>;
const A4_GLB_URL: string | undefined = Object.values(glbs)[0];

/** Si el modelo viene mirando a otro lado, ajustá esta rotación (radianes sobre Y). */
const A4_GLB_YAW = 0;
const A4_TARGET_LENGTH = 4.4;

async function loadA4Glb(url: string): Promise<CarModel> {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  try {
    const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
    loader.setMeshoptDecoder(MeshoptDecoder);
  } catch {
    /* sin meshopt: el glb sin comprimir carga igual */
  }
  const gltf = await loader.loadAsync(url);
  const obj = gltf.scene;
  obj.rotation.y = A4_GLB_YAW;
  obj.updateMatrixWorld(true);
  // Normalizar: centrar pivote (piso, centro) y escalar al largo objetivo.
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const scale = A4_TARGET_LENGTH / Math.max(size.x, size.z);
  const center = box.getCenter(new THREE.Vector3());
  const holder = new THREE.Group();
  obj.position.set(-center.x, -box.min.y, -center.z);
  holder.add(obj);
  holder.scale.setScalar(scale);
  holder.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  const model = newModel();
  model.root.add(holder);
  // Ruedas: busca nodos llamados "wheel*"/"rueda*" para animarlos si existen.
  holder.traverse((o) => {
    if (/wheel|rueda/i.test(o.name)) model.wheels.push(o);
  });
  return model;
}

const cache = new Map<CarId, Promise<CarModel>>();

export function loadCar(id: CarId): Promise<CarModel> {
  let p = cache.get(id);
  if (!p) {
    p = build(id);
    cache.set(id, p);
  }
  return p;
}

async function build(id: CarId): Promise<CarModel> {
  if (id === 'pava') return buildPava();
  if (id === 'alfajor') return buildAlfajor();
  if (A4_GLB_URL) {
    try {
      return await loadA4Glb(A4_GLB_URL);
    } catch (err) {
      console.warn('No se pudo cargar el A-4 .glb, uso el procedural', err);
    }
  }
  return buildA4();
}

/** Clona un modelo cacheado (para el carrusel y la carrera usamos instancias distintas). */
export async function instanceCar(id: CarId): Promise<CarModel> {
  // Construimos uno nuevo cada vez (procedural es barato) para tener refs propias de ruedas.
  if (id === 'a4' && A4_GLB_URL) {
    const base = await loadCar(id);
    const root = base.root.clone(true);
    const m = newModel();
    m.root = root;
    root.traverse((o) => {
      if (/wheel|rueda/i.test(o.name)) m.wheels.push(o);
    });
    return m;
  }
  if (id === 'pava') return buildPava();
  if (id === 'alfajor') return buildAlfajor();
  return buildA4();
}

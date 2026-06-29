import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { bentoBox, dividers, gridfinityBase, lid } from './manifold';

// Z-up for 3D printer convention
THREE.Object3D.DEFAULT_UP = new THREE.Vector3(0, 0, 1);

interface BentoConfig {
  outerWidth: number;
  outerDepth: number;
  outerHeight: number;
  cols: number;
  rows: number;
  wallThickness: number;
  bottomThickness: number;
  cornerRadius: number;
  gridfinity: boolean;
  labels: boolean;
  lid: boolean;
  rounded: boolean;
  gridfinitySize: number;
}

const DEFAULT_CONFIG: BentoConfig = {
  outerWidth: 160,
  outerDepth: 120,
  outerHeight: 60,
  cols: 3,
  rows: 2,
  wallThickness: 2,
  bottomThickness: 2,
  cornerRadius: 6,
  gridfinity: false,
  labels: false,
  lid: false,
  rounded: true,
  gridfinitySize: 2,
};

let scene: THREE.Scene;
let camera: THREE.OrthographicCamera;
let renderer: THREE.WebGLRenderer;
let controls: OrbitControls;
let meshGroup: THREE.Group;
let currentConfig: BentoConfig = { ...DEFAULT_CONFIG };
let frustumSize = 250;

function init() {
  const canvas = document.getElementById('canvas') as HTMLCanvasElement;
  const viewer = document.getElementById('viewer')!;

  // Scene
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf8f7f4);

  // Orthographic camera
  const aspect = viewer.clientWidth / viewer.clientHeight;
  camera = new THREE.OrthographicCamera(
    -frustumSize * aspect / 2,
    frustumSize * aspect / 2,
    frustumSize / 2,
    -frustumSize / 2,
    0.1,
    1000
  );
  camera.position.set(150, 150, 150);
  camera.lookAt(0, 0, 0);

  // Renderer
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(viewer.clientWidth, viewer.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  // Controls
  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.set(0, 0, 10);

  // Lights
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
  dirLight.position.set(100, 200, 150);
  scene.add(dirLight);

  const dirLight2 = new THREE.DirectionalLight(0xffffff, 0.3);
  dirLight2.position.set(-100, -50, 100);
  scene.add(dirLight2);

  // Grid helper
  const gridHelper = new THREE.GridHelper(300, 20, 0xdddddd, 0xeeeeee);
  gridHelper.rotation.x = Math.PI / 2;
  scene.add(gridHelper);

  // Mesh group
  meshGroup = new THREE.Group();
  scene.add(meshGroup);

  // Setup controls UI
  setupControls();

  // Generate initial model
  generateModel();

  // Animation loop
  animate();

  // Resize handler
  window.addEventListener('resize', onResize);
}

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

function onResize() {
  const viewer = document.getElementById('viewer')!;
  const aspect = viewer.clientWidth / viewer.clientHeight;
  camera.left = -frustumSize * aspect / 2;
  camera.right = frustumSize * aspect / 2;
  camera.top = frustumSize / 2;
  camera.bottom = -frustumSize / 2;
  camera.updateProjectionMatrix();
  renderer.setSize(viewer.clientWidth, viewer.clientHeight);
}

function setupControls() {
  const sliders = [
    { id: 'outerWidth', key: 'outerWidth' as const, valId: 'outerWidthVal' },
    { id: 'outerDepth', key: 'outerDepth' as const, valId: 'outerDepthVal' },
    { id: 'outerHeight', key: 'outerHeight' as const, valId: 'outerHeightVal' },
    { id: 'cols', key: 'cols' as const, valId: 'colsVal' },
    { id: 'rows', key: 'rows' as const, valId: 'rowsVal' },
    { id: 'wallThickness', key: 'wallThickness' as const, valId: 'wallThicknessVal' },
    { id: 'bottomThickness', key: 'bottomThickness' as const, valId: 'bottomThicknessVal' },
    { id: 'cornerRadius', key: 'cornerRadius' as const, valId: 'cornerRadiusVal' },
  ];

  for (const { id, key, valId } of sliders) {
    const input = document.getElementById(id) as HTMLInputElement;
    const valSpan = document.getElementById(valId)!;
    input.addEventListener('input', () => {
      const val = parseFloat(input.value);
      valSpan.textContent = val;
      (currentConfig as any)[key] = val;
      generateModel();
    });
  }

  const checkboxes = [
    { id: 'gridfinity', key: 'gridfinity' as const },
    { id: 'labels', key: 'labels' as const },
    { id: 'lid', key: 'lid' as const },
    { id: 'rounded', key: 'rounded' as const },
  ];

  for (const { id, key } of checkboxes) {
    const input = document.getElementById(id) as HTMLInputElement;
    input.addEventListener('change', () => {
      (currentConfig as any)[key] = input.checked;
      if (id === 'gridfinity') {
        const settings = document.getElementById('gridfinitySettings')!;
        settings.style.opacity = input.checked ? '1' : '0.4';
      }
      generateModel();
    });
  }

  const gridfinitySize = document.getElementById('gridfinitySize') as HTMLSelectElement;
  gridfinitySize.addEventListener('change', () => {
    currentConfig.gridfinitySize = parseInt(gridfinitySize.value);
    generateModel();
  });

  document.getElementById('download3mf')!.addEventListener('click', () => {
    alert('3MF export: see console');
  });
}

async function generateModel() {
  // Clear existing mesh
  while (meshGroup.children.length > 0) {
    const child = meshGroup.children[0];
    meshGroup.remove(child);
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      if (Array.isArray(child.material)) {
        child.material.forEach((m: THREE.Material) => m.dispose());
      } else {
        (child.material as THREE.Material).dispose();
      }
    }
  }

  const config = currentConfig;

  // Calculate inner dimensions
  const innerWidth = config.outerWidth - 2 * config.wallThickness;
  const innerDepth = config.outerDepth - 2 * config.wallThickness;
  const innerHeight = config.outerHeight - config.bottomThickness;

  // Generate the base box
  let model = await bentoBox(
    config.outerHeight,
    config.outerWidth,
    config.outerDepth,
    config.cornerRadius,
    config.wallThickness,
    config.bottomThickness,
  );

  // Add compartment dividers
  const dividerModel = await dividers(
    config.cols,
    config.rows,
    innerWidth,
    innerDepth,
    config.wallThickness,
    innerHeight,
    config.bottomThickness,
  );
  model = model.add(dividerModel);

  // Generate gridfinity base if enabled
  if (config.gridfinity) {
    const gfModel = await gridfinityBase(
      config.outerWidth,
      config.outerDepth,
      config.gridfinitySize,
    );
    model = model.add(gfModel);
  }

  // Create mesh from manifold
  const mesh = createMeshFromManifold(model);
  meshGroup.add(mesh);

  // Generate lid if enabled
  if (config.lid) {
    const lidModel = await lid(
      config.outerWidth,
      config.outerDepth,
      config.outerHeight,
      config.cornerRadius,
      config.wallThickness,
    );
    const lidMesh = createMeshFromManifold(lidModel);
    lidMesh.position.z = config.outerHeight + 5;
    meshGroup.add(lidMesh);
  }

  // Update info
  updateInfo(config);
}

function createMeshFromManifold(manifoldObj: any): THREE.Mesh {
  const meshData = manifoldObj.getMesh();

  const geometry = new THREE.BufferGeometry();
  const numTris = meshData.triVerts.length / 3;
  const vertices = new Float32Array(numTris * 9);

  for (let i = 0; i < numTris; i++) {
    for (let v = 0; v < 3; v++) {
      const vertIdx = meshData.triVerts[i * 3 + v];
      const outIdx = i * 9 + v * 3;
      vertices[outIdx] = meshData.vertProperties[vertIdx * 3];
      vertices[outIdx + 1] = meshData.vertProperties[vertIdx * 3 + 1];
      vertices[outIdx + 2] = meshData.vertProperties[vertIdx * 3 + 2];
    }
  }

  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    color: 0x2d6a4f,
    roughness: 0.4,
    metalness: 0.0,
    flatShading: false,
  });

  return new THREE.Mesh(geometry, material);
}

function updateInfo(config: BentoConfig) {
  const partCount = config.lid ? 2 : 1;
  document.getElementById('partCount')!.textContent = `${partCount} part${partCount > 1 ? 's' : ''}`;
  document.getElementById('dimensions')!.textContent =
    `${config.outerWidth} x ${config.outerDepth} x ${config.outerHeight} mm`;
}

// Initialize
init();

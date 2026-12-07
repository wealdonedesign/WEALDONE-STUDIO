
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';

// Filter warning khusus FBX skinning weights
const originalWarn = console.warn;

console.warn = function (...args) {
  const message = args.join(' ');

  if (
    message.includes(
      'THREE.FBXLoader: Vertex has more than 4 skinning weights assigned to vertex'
    )
  ) {
    return;
  }

  originalWarn.apply(console, args);
};

export function createOffice(container, employees, onSelect) {
  console.log('WEALDONE OFFICE.JS AKTIF');

  // ==========================================
  // SCENE
  // ==========================================

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#101d2b');
  scene.fog = new THREE.Fog('#101d2b', 24, 48);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  const initialPosition = new THREE.Vector3(13, 13, 16);

  camera.position.copy(initialPosition);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  container.appendChild(renderer.domElement);

  // ==========================================
  // CAMERA CONTROLS
  // ==========================================

  const controls = new OrbitControls(camera, renderer.domElement);

  controls.target.set(0, 0.8, 0);
  controls.enableDamping = true;
  controls.minDistance = 9;
  controls.maxDistance = 26;
  controls.maxPolarAngle = Math.PI * 0.48;

  // ==========================================
  // LIGHTING
  // ==========================================

  scene.add(
    new THREE.HemisphereLight('#d8eaff', '#334052', 2.1)
  );

  const key = new THREE.DirectionalLight('#fff1d8', 3.2);
  key.position.set(8, 16, 10);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  scene.add(key);

  const fill = new THREE.PointLight('#5a9dff', 45, 30);
  fill.position.set(-8, 6, -5);
  scene.add(fill);

  // ==========================================
  // LOADERS
  // ==========================================

  
  // ==========================================
  // LOADERS + SHARED FBX CACHE
  // ==========================================

  const officeLoader = new GLTFLoader();
  const fbxLoader = new FBXLoader();

  const fbxAssetPromises = {
    male: {},
    female: {}
  };

  function loadFBX(path) {
    return new Promise((resolve, reject) => {
      fbxLoader.load(path, resolve, undefined, reject);
    });
  }

  function getFBXAsset(gender, animationName = 'typing') {
    const files = {
      male: {
        typing: 'typing.fbx',
        walking: 'walking.fbx',
        talking: 'talking.fbx'
      },
      female: {
        typing: 'woman-typing.fbx',
        walking: 'woman-walking.fbx',
        talking: 'woman-talking.fbx'
      }
    };

    const filename = files[gender]?.[animationName];

    if (!filename) {
      return Promise.reject(
        new Error(`Animasi tidak dikenal: ${gender}/${animationName}`)
      );
    }

    const cache = fbxAssetPromises[gender];

    if (!cache[animationName]) {
      const path =
        `${import.meta.env.BASE_URL}models/characters/${filename}`;

      cache[animationName] = loadFBX(path).catch((error) => {
        delete cache[animationName];
        throw error;
      });
    }

    return cache[animationName];
  }

  function getFBXAssets(animationName = 'typing') {
    return getFBXAsset('male', animationName);
  }

  function getWomanFBXAssets(animationName = 'typing') {
    return getFBXAsset('female', animationName);
  }


  // ==========================================
  // LOAD OFFICE MODEL
  // ==========================================

  officeLoader.load(
  `${import.meta.env.BASE_URL}models/office/isometric_office.glb`,

    (gltf) => {
      const officeRoot = gltf.scene;

      officeRoot.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });

      officeRoot.updateMatrixWorld(true);

      const bounds = new THREE.Box3().setFromObject(officeRoot);
      const center = bounds.getCenter(new THREE.Vector3());

      officeRoot.position.x -= center.x;
      officeRoot.position.y -= bounds.min.y;
      officeRoot.position.z -= center.z;

      scene.add(officeRoot);

      console.log(
        'Kantor GLB berhasil dimuat:',
        bounds.getSize(new THREE.Vector3())
      );
    },

    undefined,

    (error) => {
      console.error('Gagal memuat kantor GLB:', error);
    }
  );

  // ==========================================
  // EMPLOYEE SYSTEM
  // ==========================================

  const pickables = [];
  const workerGroups = [];

  // ==========================================
  // MALE CHARACTER SETTINGS STORAGE
  // ==========================================

  const MALE_SETTINGS_KEY = 'wealdone_male_character_settings';

  const defaultMaleSettings = Array.from(
    { length: 5 },
    () => ({
      x: 0,
      z: 0,
      rotation: 180,
      scale: 1
    })
  );

  let maleCharacterSettings = defaultMaleSettings.map(
    (setting) => ({ ...setting })
  );

  try {
    const savedSettings = localStorage.getItem(MALE_SETTINGS_KEY);

    if (savedSettings) {
      const parsed = JSON.parse(savedSettings);

      if (Array.isArray(parsed)) {
        maleCharacterSettings = defaultMaleSettings.map(
          (defaults, index) => ({
            ...defaults,
            ...(parsed[index] || {})
          })
        );
      }
    }
  } catch (error) {
    console.warn(
      'Gagal membaca pengaturan karakter:',
      error
    );
  }

  function saveMaleCharacterSettings() {
    try {
      localStorage.setItem(
        MALE_SETTINGS_KEY,
        JSON.stringify(maleCharacterSettings)
      );
    } catch (error) {
      console.error(
        'Gagal menyimpan pengaturan karakter:',
        error
      );
    }
  }


const FEMALE_SETTINGS_KEY = 'wealdone_female_character_settings';

const defaultFemaleSettings = Array.from(
  { length: 5 },
  () => ({
    x: 0,
    z: 0,
    rotation: 180,
    scale: 1
  })
);

let femaleCharacterSettings = defaultFemaleSettings.map(
  (setting) => ({ ...setting })
);

try {
  const savedSettings = localStorage.getItem(FEMALE_SETTINGS_KEY);

  if (savedSettings) {
    const parsed = JSON.parse(savedSettings);

    if (Array.isArray(parsed)) {
      femaleCharacterSettings = defaultFemaleSettings.map(
        (defaults, index) => ({
          ...defaults,
          ...(parsed[index] || {})
        })
      );
    }
  }
} catch (error) {
  console.warn('Gagal membaca pengaturan karakter wanita:', error);
}

function saveFemaleCharacterSettings() {
  try {
    localStorage.setItem(
      FEMALE_SETTINGS_KEY,
      JSON.stringify(femaleCharacterSettings)
    );
  } catch (error) {
    console.error('Gagal menyimpan pengaturan wanita:', error);
  }
}


  // ==========================================
  // CHARACTER CONTROL SYSTEM
  // ==========================================

  
function updateCharacterSettings(worker, settings) {
  Object.assign(worker.settings, settings);

  worker.root.position.x =
    worker.baseX + worker.settings.x;

  worker.root.position.z =
    worker.baseZ + worker.settings.z;

  if (worker.character) {
    worker.character.rotation.y =
      THREE.MathUtils.degToRad(
        worker.settings.rotation
      );

    if (worker.baseScale) {
      worker.character.scale.setScalar(
        worker.baseScale * worker.settings.scale
      );
    }
  }

  const index = worker.root.userData.employeeIndex;

  if (index >= 0 && index < 5) {
    maleCharacterSettings[index] = {
      ...worker.settings
    };
  } else if (index >= 5 && index < 10) {
    femaleCharacterSettings[index - 5] = {
      ...worker.settings
    };
  }
}


  // ==========================================
  // EMPLOYEE STATION POSITIONS
  // ==========================================

  const stationPositions = [
    [-3.35, -4.63],
    [4.24, -4.15],
    [3.84, -2.61],
    [2.71, -3.62],
    [1.36, -4.17],
    [-0.02, -4.54],
    [-1.43, -1.06],
    [-3.18, -1.57],
    [-2.45, 0.06],
    [0.89, 0.40]
  ];

  // ==========================================
  // EMPLOYEE LABEL
  // ==========================================

  function createEmployeeLabel(name, role) {
    const canvas = document.createElement('canvas');

    canvas.width = 512;
    canvas.height = 128;

    const ctx = canvas.getContext('2d');

    ctx.fillStyle = 'rgba(10, 25, 40, 0.92)';
    ctx.beginPath();
    ctx.roundRect(8, 8, 496, 112, 18);
    ctx.fill();

    ctx.strokeStyle = 'rgba(120, 190, 255, 0.65)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = 'center';

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px Arial';
    ctx.fillText(String(name).toUpperCase(), 256, 52, 460);

    ctx.fillStyle = '#9bc8e9';
    ctx.font = '24px Arial';
    ctx.fillText(String(role), 256, 88, 460);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false
    });

    const sprite = new THREE.Sprite(material);

    sprite.scale.set(1.05, 0.26, 1);
    sprite.renderOrder = 10;

    return sprite;
  }

  // ==========================================
  // GENERIC FBX EMPLOYEE LOADER
  // ==========================================

  async function loadFBXWorker(
    index,
    employee,
    root,
    targetHeight,
    workerData,
    getAssets,
    groundOffset = 0.20
  ) {
    const name = employee[0] || `Employee ${index + 1}`;

    try {
      const typing = await getAssets('typing');

      // Gunakan model typing sebagai model utama
      const character = cloneSkeleton(typing);
      // ======================================
// PENGATURAN MATERIAL RAMBUT
// ======================================

character.traverse((child) => {
  if (!child.isMesh) return;

  if (child.name.toLowerCase().includes('hair')) {
    child.visible = true;

    if (Array.isArray(child.material)) {
      child.material = child.material.map((material) => {
        const clonedMaterial = material.clone();

        clonedMaterial.transparent = false;
        clonedMaterial.opacity = 1;
        clonedMaterial.depthWrite = true;
        clonedMaterial.needsUpdate = true;

        return clonedMaterial;
      });
    } else if (child.material) {
      child.material = child.material.clone();

      child.material.transparent = false;
      child.material.opacity = 1;
      child.material.depthWrite = true;
      child.material.needsUpdate = true;
    }
  }
});

      character.name = `fbx-character-${index}`;

      // ======================================
      // MODEL SETTINGS
      // ======================================

      character.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          obj.userData.employeeIndex = index;
        }

        if (obj.isSkinnedMesh) {
          obj.frustumCulled = false;
        }
      });

      // ======================================
      // HITUNG UKURAN KARAKTER
      // ======================================

      character.position.set(0, 0, 0);
      character.updateMatrixWorld(true);

      const originalBounds = new THREE.Box3()
        .setFromObject(character);

      const originalSize = originalBounds.getSize(
        new THREE.Vector3()
      );

      if (originalSize.y <= 0) {
        throw new Error('Ukuran model FBX tidak valid');
      }

      // ======================================
      // SKALA KARAKTER
      // ======================================

      const baseScale = targetHeight / originalSize.y;

      workerData.baseScale = baseScale;

      const settings = workerData.settings;

      character.scale.setScalar(
        baseScale * settings.scale
      );

      character.updateMatrixWorld(true);

      // ======================================
      // POSISI HORIZONTAL
      // ======================================

      const scaledBounds = new THREE.Box3()
        .setFromObject(character);

      const center = scaledBounds.getCenter(
        new THREE.Vector3()
      );

      character.position.x = -center.x;
      character.position.z = -center.z;

      character.updateMatrixWorld(true);

      // ======================================
      // POSISI KAKI
      // ======================================

      const groundBounds = new THREE.Box3()
        .setFromObject(character);

      character.position.y = -groundBounds.min.y + groundOffset + 0.05;

      character.updateMatrixWorld(true);

      // ======================================
      // ROTASI KARAKTER
      // ======================================

      character.rotation.y =
        THREE.MathUtils.degToRad(settings.rotation);

      // Masukkan karakter ke kantor
      root.add(character);

      root.updateMatrixWorld(true);

      
      // ======================================
      // INITIAL ANIMATION — TYPING
      // ======================================

      const typingClip = typing.animations[0];

      if (!typingClip) {
        throw new Error('Typing animation tidak ditemukan');
      }

      // ======================================
      // ANIMATION MIXER
      // ======================================

      const mixer = new THREE.AnimationMixer(character);

      const actions = {
        typing: mixer.clipAction(typingClip)
      };

      actions.typing.play();

      // ======================================
      // SIMPAN DATA KARAKTER
      // ======================================

      workerData.mixer = mixer;
      workerData.actions = actions;
      workerData.activeAnimation = 'typing';
      workerData.requestedAnimation = 'typing';
      workerData.character = character;
      workerData.loadingAnimations = {};

      // Muat animasi tambahan hanya saat diperlukan
      workerData.loadAnimation = async (animationName) => {
        const asset = await getAssets(animationName);
        const clip = asset.animations[0];

        if (!clip) {
          throw new Error(
            `${animationName} animation tidak ditemukan`
          );
        }

        return mixer.clipAction(clip);
      };

      root.updateMatrixWorld(true);
      
    } catch (error) {
      console.error(
        `Gagal memuat karakter ${name}:`,
        error
      );
    }
  }

  // ==========================================
  // CREATE FBX MALE EMPLOYEE
  // ==========================================

  function createFBXWorker(
    index,
    employee,
    root,
    targetHeight,
    workerData
  ) {
    return loadFBXWorker(
      index,
      employee,
      root,
      targetHeight,
      workerData,
      getFBXAssets,
      0.20
    );
  }

  // ==========================================
  // CREATE FBX FEMALE EMPLOYEE
  // ==========================================

  function createWomanFBXWorker(
    index,
    employee,
    root,
    targetHeight,
    workerData
  ) {
    return loadFBXWorker(
      index,
      employee,
      root,
      targetHeight,
      workerData,
      getWomanFBXAssets,
      0.20
    );
  }

  // ==========================================
  // CREATE EMPLOYEE
  // ==========================================

  function createWorker(index, employee, x, z) {
    const root = new THREE.Group();

    root.position.set(x, 0, z);
    root.userData.employeeIndex = index;

    const name = employee[0] || `Employee ${index + 1}`;
    const role = employee[1] || 'AI Employee';
    const accentColor = employee[2] || '#5b9bd5';

    const isFemale = index >= 5;
    const targetHeight = isFemale ? 1.68 : 1.75;

    // ========================================
    // MARKER
    // ========================================

    const marker = new THREE.Mesh(
      new THREE.TorusGeometry(0.25, 0.025, 8, 28),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(accentColor),
        transparent: true,
        opacity: 0.9
      })
    );

    marker.rotation.x = Math.PI / 2;
    marker.position.y = targetHeight + 0.08;

    root.add(marker);

    // ========================================
    // LABEL
    // ========================================

    const label = createEmployeeLabel(name, role);

    label.position.y = targetHeight + 0.32;

    root.add(label);

    // ========================================
    // ADD ROOT TO SCENE
    // ========================================

    scene.add(root);

    // ========================================
    // WORKER DATA
    // ========================================

    const workerData = {
      root,
      employeeId: employee[3] || null,
      marker,
      phase: index * 0.7,
      mixer: null,
      actions: null,
      activeAnimation: null,
      character: null,
      activity: 'idle',
      task: null,
      movementTarget: null,
      activityTimer: Math.random() * 10,

      baseX: x,
      baseZ: z,

      
settings: isFemale
  ? {
      ...femaleCharacterSettings[index - 5]
    }
  : {
      ...maleCharacterSettings[index]
    }

    };

    root.position.x = x + workerData.settings.x;
    root.position.z = z + workerData.settings.z;

    workerGroups.push(workerData);
    pickables.push(root);

    // ========================================
    // LOAD CHARACTER BASED ON GENDER
    // ========================================

    if (isFemale) {
  return createWomanFBXWorker(
    index,
    employee,
    root,
    targetHeight,
    workerData
  );
  }

  return createFBXWorker(
    index,
    employee,
    root,
    targetHeight,
    workerData
  );

  // ==========================================
  // CREATE 10 EMPLOYEES
  // ==========================================

  // ==========================================
// STAGGERED EMPLOYEE LOADING
// ==========================================

async function loadEmployeesSequentially() {
  const employeeList = employees.slice(0, 10);

  for (let index = 0; index < employeeList.length; index++) {
    const employee = employeeList[index];
    const position = stationPositions[index] || [0, 0];

    await createWorker(
      index,
      employee,
      position[0],
      position[1]
    );

    // Beri browser kesempatan menggambar frame berikutnya
    await new Promise((resolve) => {
      requestAnimationFrame(resolve);
    });
  }

  console.log('WEALDONE: 10 karyawan berhasil dimuat.');
}

loadEmployeesSequentially();

  // ==========================================
  // MALE CHARACTER CONTROL PANEL
  // ==========================================

  const panelStyle = document.createElement('style');

  panelStyle.textContent = `
    .wealdone-control-toggle {
      position: absolute;
      top: 16px;
      right: 16px;
      z-index: 20;
      padding: 6px 10px;
      border: 1px solid rgba(120,190,255,.5);
      border-radius: 7px;
      background: rgba(12,29,47,.95);
      color: white;
      font-size: 10px;
      font-weight: 700;
      cursor: pointer;
    }

    .wealdone-control-panel {
      position: absolute;
      top: 55px;
      right: 12px;
      z-index: 20;
      width: 215px;
      max-width: calc(100% - 24px);
      padding: 11px;
      border: 1px solid rgba(120,190,255,.35);
      border-radius: 10px;
      background: rgba(12,25,41,.97);
      color: white;
      font: 11px Arial, sans-serif;
      box-shadow: 0 8px 25px rgba(0,0,0,.35);
      display: none;
    }

    .wealdone-control-panel.open {
      display: block;
    }

    .wealdone-control-panel h3 {
      margin: 0 0 9px;
      font-size: 12px;
    }

    .wealdone-control-panel select {
      width: 100%;
      padding: 6px;
      margin-bottom: 7px;
      border-radius: 6px;
      background: #20364d;
      color: white;
      border: 1px solid #496681;
      font-size: 11px;
    }

    .wealdone-control-panel .control-row {
      margin: 7px 0;
    }

    .wealdone-control-panel .control-heading {
      display: flex;
      justify-content: space-between;
      margin-bottom: 3px;
      font-size: 10px;
    }

    .wealdone-control-panel input[type=range] {
      width: 100%;
      height: 14px;
      margin: 0;
      cursor: pointer;
    }

    .wealdone-control-panel .control-buttons {
      display: flex;
      gap: 6px;
      margin-top: 10px;
    }

    .wealdone-control-panel button.action {
      flex: 1;
      padding: 7px 4px;
      border: 0;
      border-radius: 6px;
      background: #2879c7;
      color: white;
      font-size: 10px;
      font-weight: 700;
      cursor: pointer;
    }

    .wealdone-control-panel button.reset {
      background: #475569;
    }

    .wealdone-control-panel .saved-message {
      margin-top: 6px;
      color: #86efac;
      font-size: 9px;
      min-height: 11px;
    }
  `;

  container.appendChild(panelStyle);

  const controlToggle = document.createElement('button');
  controlToggle.className = 'wealdone-control-toggle';
  controlToggle.textContent = '⚙ Atur Karakter';

  const controlPanel = document.createElement('div');
  controlPanel.className = 'wealdone-control-panel';

  controlPanel.innerHTML = `
    <h3>PENGATURAN KARAKTER</h3>

    
<select id="maleWorkerSelect">
  ${employees.slice(0, 10).map((employee, index) => `
    <option value="${index}">
      ${index < 5 ? '♂' : '♀'}
      ${employee[0] || `Karakter ${index + 1}`}
    </option>
  `).join('')}
</select>


    <div class="control-row">
      <div class="control-heading">
        <span>Posisi X</span>
        <span id="valueX">0</span>
      </div>
      <input id="controlX" type="range"
        min="-2" max="2" step="0.05" value="0">
    </div>

    <div class="control-row">
      <div class="control-heading">
        <span>Posisi Z</span>
        <span id="valueZ">0</span>
      </div>
      <input id="controlZ" type="range"
        min="-2" max="2" step="0.05" value="0">
    </div>

    <div class="control-row">
      <div class="control-heading">
        <span>Arah Hadap</span>
        <span id="valueRotation">180°</span>
      </div>
      <input id="controlRotation" type="range"
        min="0" max="360" step="1" value="180">
    </div>

    <div class="control-row">
      <div class="control-heading">
        <span>Ukuran Karakter</span>
        <span id="valueScale">1.00</span>
      </div>
      <input id="controlScale" type="range"
        min="0.5" max="1.5" step="0.01" value="1">
    </div>

    <div class="control-buttons">
      <button class="action reset" id="resetWorker">
        Reset
      </button>
      <button class="action" id="saveWorker">
        Simpan
      </button>
    </div>

    <div class="saved-message" id="savedMessage"></div>
  `;

  container.appendChild(controlToggle);
  container.appendChild(controlPanel);

  // ==========================================
  // PANEL ELEMENTS
  // ==========================================

  const workerSelect =
    controlPanel.querySelector('#maleWorkerSelect');

  const inputX =
    controlPanel.querySelector('#controlX');

  const inputZ =
    controlPanel.querySelector('#controlZ');

  const inputRotation =
    controlPanel.querySelector('#controlRotation');

  const inputScale =
    controlPanel.querySelector('#controlScale');

  const savedMessage =
    controlPanel.querySelector('#savedMessage');

  let selectedWorkerIndex = 0;

  // ==========================================
  // LOAD SELECTED CHARACTER SETTINGS
  // ==========================================

  function loadSelectedWorkerSettings() {
  const settings = selectedWorkerIndex < 5
    ? maleCharacterSettings[selectedWorkerIndex]
    : femaleCharacterSettings[selectedWorkerIndex - 5];

  if (!settings) return;

  inputX.value = settings.x;
  inputZ.value = settings.z;
  inputRotation.value = settings.rotation;
  inputScale.value = settings.scale;

  updateControlLabels();
  savedMessage.textContent = '';
  }

  // ==========================================
  // UPDATE CONTROL LABELS
  // ==========================================

  function updateControlLabels() {
    controlPanel.querySelector('#valueX').textContent =
      Number(inputX.value).toFixed(2);

    controlPanel.querySelector('#valueZ').textContent =
      Number(inputZ.value).toFixed(2);

    controlPanel.querySelector('#valueRotation').textContent =
      `${inputRotation.value}°`;

    controlPanel.querySelector('#valueScale').textContent =
      Number(inputScale.value).toFixed(2);
  }

  // ==========================================
  // APPLY SETTINGS TO CHARACTER
  // ==========================================

  function applySelectedWorkerSettings() {
  const worker = workerGroups[selectedWorkerIndex];

  const settings = {
    x: Number(inputX.value),
    z: Number(inputZ.value),
    rotation: Number(inputRotation.value),
    scale: Number(inputScale.value)
  };

  if (worker) {
    updateCharacterSettings(worker, settings);
  }

  updateControlLabels();
  savedMessage.textContent = '';
}

  // ==========================================
  // PANEL EVENTS
  // ==========================================

  controlToggle.addEventListener('click', () => {
    controlPanel.classList.toggle('open');
  });

  workerSelect.addEventListener('change', () => {
  selectedWorkerIndex = Number(workerSelect.value);
  loadSelectedWorkerSettings();
  });

  [inputX, inputZ, inputRotation, inputScale]
    .forEach((input) => {
      input.addEventListener(
        'input',
        applySelectedWorkerSettings
      );
    });

  // ==========================================
  // RESET CHARACTER
  // ==========================================

  controlPanel.querySelector('#resetWorker')
    .addEventListener('click', () => {
      inputX.value = 0;
      inputZ.value = 0;
      inputRotation.value = 180;
      inputScale.value = 1;

      applySelectedWorkerSettings();

      savedMessage.textContent =
        'Posisi awal diterapkan.';
    });

  // ==========================================
  // SAVE CHARACTER SETTINGS
  // ==========================================

  
controlPanel.querySelector('#saveWorker')
  .addEventListener('click', () => {
    saveMaleCharacterSettings();
    saveFemaleCharacterSettings();

    savedMessage.textContent =
      '✓ Pengaturan berhasil disimpan.';
  });


  loadSelectedWorkerSettings();

  // ==========================================
  // CLICK EMPLOYEE
  // ==========================================

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  renderer.domElement.addEventListener(
    'pointerdown',
    (event) => {
      const rect =
        renderer.domElement.getBoundingClientRect();

      pointer.x =
        ((event.clientX - rect.left) / rect.width) * 2 - 1;

      pointer.y =
        -((event.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);

      const hits = raycaster.intersectObjects(
        pickables,
        true
      );

      if (!hits.length) return;

      let target = hits[0].object;

      while (
        target &&
        target.userData.employeeIndex === undefined
      ) {
        target = target.parent;
      }

      if (target) {
        onSelect(target.userData.employeeIndex);
      }
    }
  );

  // ==========================================
  // RESIZE
  // ==========================================

  function resize() {
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    renderer.setSize(width, height);
  }

  const observer = new ResizeObserver(resize);

  observer.observe(container);

  resize();

  // ==========================================
  // ANIMATION LOOP
  // ==========================================

  const clock = new THREE.Clock();

  let frame = 0;


// ========================================
// EMPLOYEE ACTIVITY SYSTEM
// ========================================


function setWorkerAnimation(worker, animationName) {
  if (!worker || !worker.actions || !worker.mixer) return;

  worker.requestedAnimation = animationName;

  if (worker.activeAnimation === animationName) return;

  const activateAnimation = (next) => {
    if (worker.requestedAnimation !== animationName) return;
    if (worker.activeAnimation === animationName) return;

    const current = worker.actions[worker.activeAnimation];

    next.reset();
    next.fadeIn(0.3);
    next.play();

    if (current && current !== next) {
      current.fadeOut(0.3);
    }

    worker.actions[animationName] = next;
    worker.activeAnimation = animationName;
  };

  // Animasi sudah pernah dimuat
  const existingAction = worker.actions[animationName];

  if (existingAction) {
    activateAnimation(existingAction);
    return;
  }

  // Cegah pemuatan ganda
  if (worker.loadingAnimations?.[animationName]) return;

  if (!worker.loadAnimation) return;

  worker.loadingAnimations[animationName] = worker
    .loadAnimation(animationName)
    .then((action) => {
      worker.actions[animationName] = action;
      activateAnimation(action);
    })
    .catch((error) => {
      console.error(
        `Gagal memuat animasi ${animationName}:`,
        error
      );
    })
    .finally(() => {
      delete worker.loadingAnimations[animationName];
    });
}

// CEO memberikan tugas kepada karyawan
function assignWorkerTask(index, task) {
  const worker = workerGroups[index];
  if (!worker || !task) return;

  // Jangan mengulang gerakan untuk tugas yang sama
  if (worker.task?.id === task.id) return;

  const targetX = worker.baseX + worker.settings.x;
  const targetZ = worker.baseZ + worker.settings.z;

  worker.movementTarget = {
    x: targetX,
    z: targetZ
  };

  const rotation = THREE.MathUtils.degToRad(
    worker.settings.rotation
  );

  const forwardX = Math.sin(rotation);
  const forwardZ = Math.cos(rotation);

  worker.root.position.x = targetX - forwardX * 0.8;
  worker.root.position.z = targetZ - forwardZ * 0.8;

  worker.task = task;
  worker.activity = 'walking_to_desk';
}


// CEO menyelesaikan tugas karyawan
function completeWorkerTask(index) {
  const worker = workerGroups[index];
  if (!worker) return;

  worker.task = null;
  worker.movementTarget = null;
  worker.activity = 'idle';
  worker.activityTimer = 0;

  setWorkerAnimation(worker, 'typing');
}

// ========================================
// SYNC SUPABASE TASKS TO 3D EMPLOYEES
// ========================================

function syncTasks(tasks = []) {
  const activeTasks = tasks.filter((task) =>
    task.status === 'in_progress' &&
    task.assigned_employee_id
  );

  // Ambil satu tugas aktif terbaru untuk setiap karyawan
  const taskByEmployee = new Map();

  activeTasks.forEach((task) => {
    if (!taskByEmployee.has(task.assigned_employee_id)) {
      taskByEmployee.set(task.assigned_employee_id, task);
    }
  });

  workerGroups.forEach((worker, index) => {
    if (!worker.employeeId) return;

    const assignedTask = taskByEmployee.get(worker.employeeId);

    if (assignedTask) {
      if (worker.task?.id !== assignedTask.id) {
        assignWorkerTask(index, assignedTask);
      }
    } else if (worker.task) {
      completeWorkerTask(index);
    }
  });
}

// ========================================
// EXPOSE CEO COMMANDS TO BROWSER CONSOLE
// ========================================

window.assignWorkerTask = assignWorkerTask;
window.completeWorkerTask = completeWorkerTask;


// Gerakan menuju meja
function moveWorkerToDesk(worker, delta) {
  if (!worker.movementTarget) return;

  const targetX = worker.movementTarget.x;
  const targetZ = worker.movementTarget.z;

  worker.root.position.x = THREE.MathUtils.damp(
    worker.root.position.x,
    targetX,
    2,
    delta
  );

  worker.root.position.z = THREE.MathUtils.damp(
    worker.root.position.z,
    targetZ,
    2,
    delta
  );

  const distance = Math.hypot(
    targetX - worker.root.position.x,
    targetZ - worker.root.position.z
  );

  if (distance < 0.08) {
    worker.root.position.x = targetX;
    worker.root.position.z = targetZ;

    worker.movementTarget = null;
    worker.activity = 'working';
  }
}



// Aktivitas seluruh karyawan
function updateWorkerActivities(elapsed, delta) {
  workerGroups.forEach((worker, index) => {

    // Karyawan mendapat tugas dari CEO
    if (worker.task) {

      if (worker.activity === 'walking_to_desk') {
        setWorkerAnimation(worker, 'walking');
        moveWorkerToDesk(worker, delta);
      }

      else if (worker.activity === 'working') {
        setWorkerAnimation(worker, 'typing');
      }

      return;
    }

    // Karyawan tanpa tugas: aktivitas kantor normal
    worker.activityTimer += delta;

    if (worker.activityTimer >= 20) {
      worker.activityTimer = 0;
      worker.activity = 'idle';
    }

    if (worker.activity === 'idle') {
      setWorkerAnimation(worker, 'typing');
    }

    if (worker.activity === 'idle') {
      setWorkerAnimation(worker, 'typing');
    }

  });
}


  function animate() {
    frame = requestAnimationFrame(animate);

    const delta = clock.getDelta();
    const elapsed = clock.elapsedTime;

    controls.update();

    workerGroups.forEach((worker) => {
      const { root, marker, phase, mixer } = worker;

      if (mixer) {
        mixer.update(delta);
      }

      root.position.y =
        Math.sin(elapsed * 1.5 + phase) * 0.012;

      marker.material.opacity =
        0.65 + Math.sin(elapsed * 2 + phase) * 0.25;
    });

    updateWorkerActivities(elapsed, delta);

    renderer.render(scene, camera);
  }

  animate();

  // ==========================================
  // RETURN CONTROLS
  // ==========================================

  return {
  syncTasks,

  reset() {
      camera.position.copy(initialPosition);

      controls.target.set(0, 0.8, 0);
      controls.update();
    },

    destroy() {
      cancelAnimationFrame(frame);

      controlToggle.remove();
      controlPanel.remove();
      panelStyle.remove();

      observer.disconnect();
      controls.dispose();

      scene.traverse((obj) => {
        if (obj.isSprite || obj.isMesh) {
          obj.geometry?.dispose();

          if (Array.isArray(obj.material)) {
            obj.material.forEach((material) => {
              material.map?.dispose();
              material.dispose();
            });
          } else if (obj.material) {
            obj.material.map?.dispose();
            obj.material.dispose();
          }
        }
      });

      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    }
  };
}
}
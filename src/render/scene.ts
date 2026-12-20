import * as THREE from 'three';
import { PALETTE, TOWERS_BY_ID } from '../game/config';
import { GRID_SIZE, TILE_GRID, gridToWorld } from '../game/map';
import type { GameSimulation } from '../game/simulation';
import type { EnemyInstance, GridCoord, TowerInstance, TowerTypeId } from '../game/types';

interface TowerVisual {
  group: THREE.Group;
  head: THREE.Object3D;
  level: number;
}

interface EnemyVisual {
  group: THREE.Group;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  hpBg: THREE.Mesh;
  hpFill: THREE.Mesh;
  baseColor: THREE.Color;
}

interface ProjectileVisual {
  mesh: THREE.Mesh;
  trails: THREE.Mesh[];
}

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface SplashRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  maxRadius: number;
  life: number;
  maxLife: number;
}

export class PastelScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;

  private tileMeshes: THREE.Mesh[] = [];
  private spireGroup = new THREE.Group();
  private spireCrown: THREE.Object3D | null = null;
  private renderedSpireTier = -1;

  private synergyGroup = new THREE.Group();
  private lastSynergySignature = '';

  private towerVisuals = new Map<number, TowerVisual>();
  private enemyVisuals = new Map<number, EnemyVisual>();
  private projectileVisuals = new Map<number, ProjectileVisual>();
  private particles: Particle[] = [];
  private splashRings: SplashRing[] = [];

  private hoverMesh: THREE.Mesh;
  private ghostGroup = new THREE.Group();
  private ghostType: TowerTypeId | null = null;
  private ghostValid = true;
  private rangeRing: THREE.Mesh;
  private rangeDisc: THREE.Mesh;
  private selectedRing: THREE.Mesh;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  // Camera pan/zoom state (shifted slightly up so bottom board corner clears dock)
  private frustumSize = 15.8;
  private zoom = 1;
  private panX = 0;
  private panZ = 0;

  // Pointer gesture tracking
  private activePointers = new Map<number, { x: number; y: number }>();
  private dragStart: { x: number; y: number } | null = null;
  private lastPanPoint: { x: number; y: number } | null = null;
  private pinchStartDist = 0;
  private pinchStartZoom = 1;
  private isDragging = false;

  // Shared geometries
  private projGeo = new THREE.SphereGeometry(0.11, 10, 10);
  private trailGeo = new THREE.SphereGeometry(0.055, 6, 6);
  private particleGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  private splashGeo = new THREE.RingGeometry(0.75, 1.0, 32);
  private cubeEnemyGeo = new THREE.BoxGeometry(0.44, 0.44, 0.44);
  private octaEnemyGeo = new THREE.OctahedronGeometry(0.3, 0);
  private dodecaEnemyGeo = new THREE.DodecahedronGeometry(0.34, 0);
  private cacheEnemyGeo = new THREE.OctahedronGeometry(0.36, 0);
  private bossEnemyGeo = new THREE.IcosahedronGeometry(0.52, 0);
  private hpBgGeo = new THREE.PlaneGeometry(0.62, 0.1);
  private hpFillGeo = new THREE.PlaneGeometry(0.56, 0.065);

  private onTileTap: (coord: GridCoord, pointerType: string) => void;
  private onTileHover: (coord: GridCoord | null) => void;

  constructor(
    container: HTMLElement,
    callbacks: {
      onTileTap: (coord: GridCoord, pointerType: string) => void;
      onTileHover: (coord: GridCoord | null) => void;
    }
  ) {
    this.container = container;
    this.onTileTap = callbacks.onTileTap;
    this.onTileHover = callbacks.onTileHover;

    this.splashGeo.rotateX(-Math.PI / 2);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PALETTE.bg);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const aspect = w / h;

    this.camera = new THREE.OrthographicCamera(
      (-this.frustumSize * aspect) / 2,
      (this.frustumSize * aspect) / 2,
      this.frustumSize / 2,
      -this.frustumSize / 2,
      0.1,
      100
    );
    this.resetCamera(false);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.setupLights();
    this.buildBoard();
    this.scene.add(this.spireGroup);
    this.scene.add(this.synergyGroup);
    this.rebuildSpire(1);

    // Hover tile indicator
    this.hoverMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.94, 0.05, 0.94),
      new THREE.MeshBasicMaterial({
        color: PALETTE.highlightValid,
        transparent: true,
        opacity: 0.5,
      })
    );
    this.hoverMesh.visible = false;
    this.scene.add(this.hoverMesh);

    this.ghostGroup.visible = false;
    this.scene.add(this.ghostGroup);

    // Soft range ring + subtle translucent disc
    const ringGeo = new THREE.RingGeometry(0.955, 1.0, 56);
    ringGeo.rotateX(-Math.PI / 2);
    this.rangeRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: '#7E9A84',
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
      })
    );
    this.rangeRing.position.y = 0.165;
    this.rangeRing.visible = false;
    this.scene.add(this.rangeRing);

    const discGeo = new THREE.CircleGeometry(0.96, 56);
    discGeo.rotateX(-Math.PI / 2);
    this.rangeDisc = new THREE.Mesh(
      discGeo,
      new THREE.MeshBasicMaterial({
        color: '#AEC7B1',
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.rangeDisc.position.y = 0.155;
    this.rangeDisc.visible = false;
    this.scene.add(this.rangeDisc);

    // Selected tile square ring
    const selGeo = new THREE.RingGeometry(0.43, 0.52, 4);
    selGeo.rotateX(-Math.PI / 2);
    selGeo.rotateY(Math.PI / 4);
    this.selectedRing = new THREE.Mesh(
      selGeo,
      new THREE.MeshBasicMaterial({
        color: '#D9866D',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      })
    );
    this.selectedRing.position.y = 0.175;
    this.selectedRing.visible = false;
    this.scene.add(this.selectedRing);

    this.bindEvents();
  }

  private setupLights(): void {
    // Warm cream hemisphere fill so shadows stay soft pastel instead of cool gray
    const hemi = new THREE.HemisphereLight('#FFFDF7', '#EADBC6', 1.25);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#FFF6E6', 1.25);
    sun.position.set(13, 24, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 50;
    const d = 10.5;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight('#F4ECE6', 0.35);
    rim.position.set(-12, 10, -14);
    this.scene.add(rim);
  }

  private buildBoard(): void {
    // Architectural ceramic base plinth
    const slabMat = new THREE.MeshStandardMaterial({
      color: PALETTE.tileSide,
      roughness: 0.9,
      metalness: 0.0,
    });
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(GRID_SIZE + 0.52, 0.72, GRID_SIZE + 0.52),
      slabMat
    );
    slab.position.set(0, -0.47, 0);
    slab.receiveShadow = true;
    this.scene.add(slab);

    const tileTopMat = new THREE.MeshStandardMaterial({
      color: PALETTE.tileTop,
      roughness: 0.82,
      metalness: 0.0,
    });
    const tileAltMat = new THREE.MeshStandardMaterial({
      color: PALETTE.tileAlt,
      roughness: 0.82,
      metalness: 0.0,
    });
    const laneMat = new THREE.MeshStandardMaterial({
      color: PALETTE.laneTop,
      roughness: 0.94,
      metalness: 0.0,
    });
    const laneStripeMat = new THREE.MeshStandardMaterial({
      color: PALETTE.laneBorder,
      roughness: 0.92,
      metalness: 0.0,
    });

    const raisedGeo = new THREE.BoxGeometry(0.945, 0.26, 0.945);
    const laneGeo = new THREE.BoxGeometry(0.96, 0.09, 0.96);
    const dotGeo = new THREE.BoxGeometry(0.16, 0.02, 0.16);

    for (let z = 0; z < GRID_SIZE; z++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const kind = TILE_GRID[z][x];
        const { wx, wz } = gridToWorld(x, z);

        if (kind === 'lane') {
          const tile = new THREE.Mesh(laneGeo, laneMat);
          tile.position.set(wx, -0.075, wz);
          tile.receiveShadow = true;
          tile.userData = { gridX: x, gridZ: z, kind };
          this.scene.add(tile);
          this.tileMeshes.push(tile);

          // Subtle recessed stepping stone detail down the center of each lane tile
          const dot = new THREE.Mesh(dotGeo, laneStripeMat);
          dot.position.set(wx, -0.025, wz);
          dot.receiveShadow = true;
          this.scene.add(dot);
        } else {
          const mat = (x + z) % 2 === 0 ? tileTopMat : tileAltMat;
          const tile = new THREE.Mesh(raisedGeo, mat);
          tile.position.set(wx, 0.01, wz);
          tile.receiveShadow = true;
          tile.castShadow = kind !== 'spire';
          tile.userData = { gridX: x, gridZ: z, kind };
          this.scene.add(tile);
          this.tileMeshes.push(tile);

          if (kind === 'decor') {
            this.addPastelTree(wx, wz, (x * 7 + z * 13) % 3);
          }
        }
      }
    }
  }

  private addPastelTree(wx: number, wz: number, variant: number): void {
    const group = new THREE.Group();
    group.position.set(wx, 0.14, wz);

    const trunkMat = new THREE.MeshStandardMaterial({ color: PALETTE.treeTrunk, roughness: 0.9 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.3, 7), trunkMat);
    trunk.position.y = 0.15;
    trunk.castShadow = true;
    group.add(trunk);

    const canopyColor =
      variant === 0 ? PALETTE.treeSage : variant === 1 ? PALETTE.treeClay : '#B8CEB6';
    const canopyMat = new THREE.MeshStandardMaterial({ color: canopyColor, roughness: 0.82 });

    if (variant === 0) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.56, 8), canopyMat);
      cone.position.y = 0.52;
      cone.castShadow = true;
      group.add(cone);
    } else {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 0), canopyMat);
      puff.position.y = 0.45;
      puff.castShadow = true;
      group.add(puff);
    }

    if (variant !== 1) {
      const mini = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 7), canopyMat);
      mini.position.set(0.23, 0.17, -0.18);
      mini.castShadow = true;
      group.add(mini);
    }

    this.scene.add(group);
  }

  public rebuildSpire(tier: number): void {
    if (tier === this.renderedSpireTier) return;
    this.renderedSpireTier = tier;

    while (this.spireGroup.children.length > 0) {
      this.spireGroup.remove(this.spireGroup.children[0]);
    }

    const ivory = new THREE.MeshStandardMaterial({ color: PALETTE.spireIvory, roughness: 0.8 });
    const clay = new THREE.MeshStandardMaterial({ color: PALETTE.spireTerracotta, roughness: 0.82 });
    const sage = new THREE.MeshStandardMaterial({ color: PALETTE.spireSage, roughness: 0.82 });
    const archDark = new THREE.MeshStandardMaterial({ color: '#9D8E7E', roughness: 0.92 });
    const gold = new THREE.MeshStandardMaterial({
      color: PALETTE.spireGold,
      roughness: 0.5,
      emissive: new THREE.Color('#D8A95A'),
      emissiveIntensity: 0.18,
    });

    // Stepped foundation terrace
    const foundation = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.32, 2.68), ivory);
    foundation.position.y = 0.29;
    foundation.castShadow = true;
    foundation.receiveShadow = true;
    this.spireGroup.add(foundation);

    // 4 grand miniature stairs leading UP into the 4 lane entrances
    const stairDirs = [
      [0, -1.48, Math.PI],
      [1.48, 0, Math.PI / 2],
      [0, 1.48, 0],
      [-1.48, 0, -Math.PI / 2],
    ];
    for (const [sx, sz, rot] of stairDirs) {
      const stepGroup = new THREE.Group();
      stepGroup.position.set(sx, 0.14, sz);
      stepGroup.rotation.y = rot;
      for (let s = 0; s < 4; s++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.09, 0.14), ivory);
        step.position.set(0, 0.045 + s * 0.08, 0.18 - s * 0.12);
        step.castShadow = true;
        step.receiveShadow = true;
        stepGroup.add(step);
      }
      this.spireGroup.add(stepGroup);
    }

    // Terracotta & sage corner bastions
    const corners = [
      [-1.0, -1.0],
      [1.0, -1.0],
      [1.0, 1.0],
      [-1.0, 1.0],
    ];
    for (const [cx, cz] of corners) {
      const baseC = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.44, 0.58), sage);
      baseC.position.set(cx, 0.36, cz);
      baseC.castShadow = true;
      baseC.receiveShadow = true;
      this.spireGroup.add(baseC);

      const capC = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.46), clay);
      capC.position.set(cx * 0.88, 0.72, cz * 0.88);
      capC.castShadow = true;
      capC.receiveShadow = true;
      this.spireGroup.add(capC);
    }

    // Main Sanctum block with 4 recessed arches (iconic Concept #5 architectural centerpiece)
    const sanctum = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.92, 1.78), ivory);
    sanctum.position.y = 0.91;
    sanctum.castShadow = true;
    sanctum.receiveShadow = true;
    this.spireGroup.add(sanctum);

    for (const [ax, az, rot] of [
      [0, -0.895, 0],
      [0.895, 0, Math.PI / 2],
      [0, 0.895, Math.PI],
      [-0.895, 0, -Math.PI / 2],
    ]) {
      const arch = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.06), archDark);
      arch.position.set(ax, 0.78, az);
      arch.rotation.y = rot;
      this.spireGroup.add(arch);
    }

    // Sage frieze band above sanctum
    const frieze = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.22, 1.88), sage);
    frieze.position.y = 1.48;
    frieze.castShadow = true;
    frieze.receiveShadow = true;
    this.spireGroup.add(frieze);

    // Tapered upper monument tiers — starts majestic at Tier 1 (4 upper tiers) and grows taller with upgrades!
    const extraTiers = Math.min(6, Math.floor((tier - 1) * 0.65));
    const upperCount = 3 + extraTiers;
    let y = 1.59;
    const upperMats = [ivory, clay, ivory, sage, clay, ivory, sage, clay, ivory];

    for (let i = 0; i < upperCount; i++) {
      const shrink = Math.max(0.34, 1.28 - i * 0.16);
      const h = Math.max(0.28, 0.52 - i * 0.03);
      const block = new THREE.Mesh(
        new THREE.BoxGeometry(shrink, h, shrink),
        upperMats[i % upperMats.length]
      );
      block.position.y = y + h / 2;
      block.castShadow = true;
      block.receiveShadow = true;
      this.spireGroup.add(block);

      // Small corner terracotta accents on the first upper tier
      if (i === 0) {
        for (const [bx, bz] of [
          [-0.58, -0.58],
          [0.58, -0.58],
          [0.58, 0.58],
          [-0.58, 0.58],
        ]) {
          const pil = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.44, 0.24), clay);
          pil.position.set(bx, y + 0.22, bz);
          pil.castShadow = true;
          this.spireGroup.add(pil);
        }
      }
      y += h;
    }

    // Tapered architectural finial + hovering sunlit prism crystal
    const finial = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.22), clay);
    finial.position.y = y + 0.14;
    finial.castShadow = true;
    this.spireGroup.add(finial);

    const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), gold);
    crown.position.y = y + 0.56;
    crown.castShadow = true;
    crown.userData.baseY = y + 0.56;
    this.spireGroup.add(crown);
    this.spireCrown = crown;
  }

  private createTowerVisual(tower: TowerInstance): TowerVisual {
    const def = TOWERS_BY_ID[tower.type];
    const group = new THREE.Group();
    const { wx, wz } = gridToWorld(tower.x, tower.z);
    group.position.set(wx, 0.14, wz);

    const baseMat = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.8 });
    const accentMat = new THREE.MeshStandardMaterial({ color: def.accentColor, roughness: 0.72 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: PALETTE.spireIvory, roughness: 0.85 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#DF957E', roughness: 0.8 });

    // Stepped ceramic plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.16, 0.72), stoneMat);
    plinth.position.y = 0.08;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    const extraH = Math.min(0.48, (tower.level - 1) * 0.1);
    const bodyH = 0.4 + extraH;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, bodyH, 0.52), baseMat);
    body.position.y = 0.16 + bodyH / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Architectural trim collar (and extra gold band for Lv 2+)
    const collar = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.075, 0.58),
      tower.type === 'dart' ? trimMat : accentMat
    );
    collar.position.y = 0.24;
    collar.castShadow = true;
    group.add(collar);

    if (tower.level > 1) {
      const lvBand = new THREE.Mesh(
        new THREE.BoxGeometry(0.58, 0.07, 0.58),
        new THREE.MeshStandardMaterial({ color: PALETTE.spireGold, roughness: 0.55 })
      );
      lvBand.position.y = 0.16 + bodyH - 0.06;
      lvBand.castShadow = true;
      group.add(lvBand);
    }

    // 4 miniature rook battlements on corners for Dart & Mortar
    if (tower.type === 'dart' || tower.type === 'mortar') {
      const topY = 0.16 + bodyH;
      for (const [cx, cz] of [
        [-0.2, -0.2],
        [0.2, -0.2],
        [0.2, 0.2],
        [-0.2, 0.2],
      ]) {
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 0.13), baseMat);
        merlon.position.set(cx, topY + 0.055, cz);
        merlon.castShadow = true;
        group.add(merlon);
      }
    }

    const head = new THREE.Group();
    head.position.y = 0.16 + bodyH;

    if (tower.type === 'dart') {
      const turret = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.28), accentMat);
      turret.position.y = 0.13;
      turret.castShadow = true;
      head.add(turret);

      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.42, 8), trimMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.15, 0.24);
      barrel.castShadow = true;
      head.add(barrel);
    } else if (tower.type === 'pulse') {
      // Sculptural amber ceramic lantern + floating horizontal shockwave halo ring
      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.2, 0.28, 8),
        new THREE.MeshStandardMaterial({
          color: def.accentColor,
          roughness: 0.45,
          emissive: new THREE.Color('#E6C27A'),
          emissiveIntensity: 0.25,
        })
      );
      core.position.y = 0.14;
      core.castShadow = true;
      head.add(core);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.18, 8), baseMat);
      cap.position.y = 0.35;
      cap.castShadow = true;
      head.add(cap);

      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.32, 0.045, 8, 20),
        new THREE.MeshStandardMaterial({
          color: '#E8C57B',
          roughness: 0.4,
          emissive: new THREE.Color('#E6C27A'),
          emissiveIntensity: 0.3,
        })
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 0.18;
      halo.castShadow = true;
      head.add(halo);
    } else if (tower.type === 'mortar') {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.42, 10), baseMat);
      tube.rotation.x = Math.PI / 4.2;
      tube.position.set(0, 0.18, 0.08);
      tube.castShadow = true;
      head.add(tube);

      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.07, 10), accentMat);
      rim.rotation.x = Math.PI / 4.2;
      rim.position.set(0, 0.31, 0.2);
      head.add(rim);
    } else if (tower.type === 'frost') {
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 0),
        new THREE.MeshStandardMaterial({
          color: def.accentColor,
          roughness: 0.35,
          emissive: new THREE.Color('#95AEC2'),
          emissiveIntensity: 0.22,
        })
      );
      crystal.position.y = 0.3;
      crystal.castShadow = true;
      head.add(crystal);
    } else {
      // Sage Prism obelisk
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.48, 6), baseMat);
      spire.position.y = 0.24;
      spire.castShadow = true;
      head.add(spire);

      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.14, 0),
        new THREE.MeshStandardMaterial({
          color: '#F2F7F2',
          roughness: 0.3,
          emissive: new THREE.Color('#9EB9A1'),
          emissiveIntensity: 0.25,
        })
      );
      orb.position.y = 0.56;
      orb.castShadow = true;
      head.add(orb);
    }

    group.add(head);
    this.scene.add(group);
    return { group, head, level: tower.level };
  }

  private createEnemyVisual(enemy: EnemyInstance): EnemyVisual {
    const group = new THREE.Group();
    const colorHex =
      enemy.type === 'boss'
        ? PALETTE.enemyBoss
        : enemy.type === 'cache'
        ? PALETTE.enemyCache
        : enemy.type === 'dodeca'
        ? PALETTE.enemyDodeca
        : enemy.type === 'octa'
        ? PALETTE.enemyOcta
        : PALETTE.enemyCube;

    const baseColor = new THREE.Color(colorHex);
    const mat = new THREE.MeshStandardMaterial({
      color: baseColor.clone(),
      roughness: enemy.type === 'cache' ? 0.38 : 0.72,
      metalness: enemy.type === 'cache' ? 0.18 : 0.02,
      emissive: enemy.type === 'cache' ? new THREE.Color('#E5C068') : new THREE.Color('#000000'),
      emissiveIntensity: enemy.type === 'cache' ? 0.22 : 0,
    });

    const geo =
      enemy.type === 'boss'
        ? this.bossEnemyGeo
        : enemy.type === 'cache'
        ? this.cacheEnemyGeo
        : enemy.type === 'dodeca'
        ? this.dodecaEnemyGeo
        : enemy.type === 'octa'
        ? this.octaEnemyGeo
        : this.cubeEnemyGeo;

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.y = enemy.type === 'boss' ? 0.5 : 0.25;
    group.add(mesh);

    // Crisp readable floating HP bar (shown only once damaged)
    const barY = enemy.type === 'boss' ? 1.24 : 0.78;
    const hpBg = new THREE.Mesh(
      this.hpBgGeo,
      new THREE.MeshBasicMaterial({ color: '#4A4239', side: THREE.DoubleSide })
    );
    hpBg.position.y = barY;
    hpBg.visible = false;
    group.add(hpBg);

    const hpFill = new THREE.Mesh(
      this.hpFillGeo,
      new THREE.MeshBasicMaterial({ color: '#E27D60', side: THREE.DoubleSide })
    );
    hpFill.position.set(0, barY, 0.012);
    hpFill.visible = false;
    group.add(hpFill);

    this.scene.add(group);
    return { group, mesh, mat, hpBg, hpFill, baseColor };
  }

  private rebuildSynergyLinks(sim: GameSimulation): void {
    const sig = sim.towers.map((t) => `${t.id}:${t.x},${t.z}`).join('|');
    if (sig === this.lastSynergySignature) return;
    this.lastSynergySignature = sig;

    while (this.synergyGroup.children.length > 0) {
      this.synergyGroup.remove(this.synergyGroup.children[0]);
    }

    const linkMat = new THREE.MeshBasicMaterial({
      color: '#DEC08A',
      transparent: true,
      opacity: 0.55,
    });

    for (let i = 0; i < sim.towers.length; i++) {
      for (let j = i + 1; j < sim.towers.length; j++) {
        const a = sim.towers[i];
        const b = sim.towers[j];
        if (Math.abs(a.x - b.x) <= 1 && Math.abs(a.z - b.z) <= 1) {
          const wa = gridToWorld(a.x, a.z);
          const wb = gridToWorld(b.x, b.z);
          const dx = wb.wx - wa.wx;
          const dz = wb.wz - wa.wz;
          const len = Math.hypot(dx, dz);
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, len), linkMat);
          bar.position.set((wa.wx + wb.wx) / 2, 0.16, (wa.wz + wb.wz) / 2);
          bar.rotation.y = Math.atan2(dx, dz);
          this.synergyGroup.add(bar);
        }
      }
    }
  }

  private rebuildGhost(type: TowerTypeId, valid: boolean): void {
    if (this.ghostType === type && this.ghostValid === valid && this.ghostGroup.children.length > 0) {
      return;
    }
    this.ghostType = type;
    this.ghostValid = valid;
    while (this.ghostGroup.children.length > 0) {
      this.ghostGroup.remove(this.ghostGroup.children[0]);
    }
    const mat = new THREE.MeshStandardMaterial({
      color: valid ? PALETTE.highlightValid : PALETTE.highlightInvalid,
      transparent: true,
      opacity: 0.58,
      roughness: 0.65,
      depthWrite: false,
    });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.16, 0.72), mat);
    plinth.position.y = 0.08;
    this.ghostGroup.add(plinth);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.4, 0.52), mat);
    body.position.y = 0.36;
    this.ghostGroup.add(body);

    if (type === 'dart') {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.42, 8), mat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.68, 0.22);
      this.ghostGroup.add(barrel);
    } else if (type === 'pulse') {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 8, 20), mat);
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 0.72;
      this.ghostGroup.add(halo);
    } else if (type === 'mortar') {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.42, 10), mat);
      tube.rotation.x = Math.PI / 4.2;
      tube.position.set(0, 0.72, 0.08);
      this.ghostGroup.add(tube);
    } else if (type === 'frost') {
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), mat);
      crystal.position.y = 0.86;
      this.ghostGroup.add(crystal);
    } else {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.48, 6), mat);
      spire.position.y = 0.8;
      this.ghostGroup.add(spire);
    }
  }

  public setHover(
    coord: GridCoord | null,
    selectedBuildType: TowerTypeId | null,
    canBuild: boolean
  ): void {
    if (!coord || !selectedBuildType) {
      this.hoverMesh.visible = false;
      this.ghostGroup.visible = false;
      return;
    }
    const { wx, wz } = gridToWorld(coord.x, coord.z);
    this.hoverMesh.position.set(wx, 0.155, wz);
    (this.hoverMesh.material as THREE.MeshBasicMaterial).color.set(
      canBuild ? PALETTE.highlightValid : PALETTE.highlightInvalid
    );
    this.hoverMesh.visible = true;

    this.rebuildGhost(selectedBuildType, canBuild);
    this.ghostGroup.position.set(wx, 0.14, wz);
    this.ghostGroup.visible = true;

    const def = TOWERS_BY_ID[selectedBuildType];
    this.showRangeRing(coord.x, coord.z, def.range);
  }

  public showRangeRing(gx: number, gz: number, radius: number): void {
    const { wx, wz } = gridToWorld(gx, gz);
    this.rangeRing.position.set(wx, 0.165, wz);
    this.rangeRing.scale.set(radius, 1, radius);
    this.rangeRing.visible = true;

    this.rangeDisc.position.set(wx, 0.155, wz);
    this.rangeDisc.scale.set(radius, 1, radius);
    this.rangeDisc.visible = true;
  }

  public hideRangeRing(): void {
    this.rangeRing.visible = false;
    this.rangeDisc.visible = false;
  }

  public setSelectedTile(coord: GridCoord | null): void {
    if (!coord) {
      this.selectedRing.visible = false;
      return;
    }
    const { wx, wz } = gridToWorld(coord.x, coord.z);
    this.selectedRing.position.set(wx, 0.175, wz);
    this.selectedRing.visible = true;
  }

  public sync(sim: GameSimulation, dt: number, elapsedSec: number): void {
    // 1. Spire height & gentle crown float
    this.rebuildSpire(sim.getSpireTier());
    if (this.spireCrown) {
      const baseY = (this.spireCrown.userData.baseY as number) ?? 3.0;
      this.spireCrown.position.y =
        baseY + Math.sin(elapsedSec * 2.4) * 0.08 + sim.spireRecoil * 0.12;
      this.spireCrown.rotation.y = elapsedSec * 1.1;
    }

    // 2. Sync towers & synergy links
    const liveTowerIds = new Set<number>();
    for (const t of sim.towers) {
      liveTowerIds.add(t.id);
      let vis = this.towerVisuals.get(t.id);
      if (!vis || vis.level !== t.level) {
        if (vis) this.scene.remove(vis.group);
        vis = this.createTowerVisual(t);
        this.towerVisuals.set(t.id, vis);
      }
      if (t.type === 'frost' || t.type === 'prism' || t.type === 'pulse') {
        vis.head.rotation.y = elapsedSec * (t.type === 'pulse' ? 2.0 : 1.5);
      } else {
        vis.head.rotation.y = t.aimAngle;
      }
      vis.head.scale.setScalar(1 + t.recoil * (t.type === 'pulse' ? 0.22 : 0.09));
    }
    for (const [id, vis] of this.towerVisuals) {
      if (!liveTowerIds.has(id)) {
        this.scene.remove(vis.group);
        this.towerVisuals.delete(id);
      }
    }
    this.rebuildSynergyLinks(sim);

    // 3. Sync enemies
    const liveEnemyIds = new Set<number>();
    const chillTint = new THREE.Color('#95AEC2');
    const flashTint = new THREE.Color('#FFFFFF');

    for (const e of sim.enemies) {
      liveEnemyIds.add(e.id);
      let vis = this.enemyVisuals.get(e.id);
      if (!vis) {
        vis = this.createEnemyVisual(e);
        this.enemyVisuals.set(e.id, vis);
      }
      const { wx, wz } = gridToWorld(e.x, e.z);
      vis.group.position.set(wx, -0.02, wz);
      vis.mesh.rotation.y = e.rotation;
      if (e.type === 'octa' || e.type === 'boss' || e.type === 'cache') {
        vis.mesh.position.y =
          (e.type === 'boss' ? 0.54 : 0.34) + Math.sin(elapsedSec * 4.5 + e.id) * 0.06;
      }

      vis.mat.color.copy(vis.baseColor);
      if (e.slowTimer > 0) vis.mat.color.lerp(chillTint, 0.52);
      if (e.hitFlash > 0) vis.mat.color.lerp(flashTint, e.hitFlash * 0.65);

      const damaged = e.hp < e.maxHp;
      vis.hpBg.visible = damaged;
      vis.hpFill.visible = damaged;
      if (damaged) {
        const ratio = Math.max(0.03, e.hp / e.maxHp);
        vis.hpBg.quaternion.copy(this.camera.quaternion);
        vis.hpFill.quaternion.copy(this.camera.quaternion);
        vis.hpFill.scale.set(ratio, 1, 1);
      }
    }
    for (const [id, vis] of this.enemyVisuals) {
      if (!liveEnemyIds.has(id)) {
        this.scene.remove(vis.group);
        this.enemyVisuals.delete(id);
      }
    }

    // 4. Sync projectiles + soft pastel arc trail beads
    const liveProjIds = new Set<number>();
    for (const p of sim.projectiles) {
      liveProjIds.add(p.id);
      let vis = this.projectileVisuals.get(p.id);
      if (!vis) {
        const mat = new THREE.MeshStandardMaterial({
          color: p.color,
          roughness: 0.4,
          emissive: p.fromSpire ? new THREE.Color('#E8C57B') : new THREE.Color('#000000'),
          emissiveIntensity: p.fromSpire ? 0.35 : 0,
        });
        const mesh = new THREE.Mesh(this.projGeo, mat);
        mesh.castShadow = true;
        this.scene.add(mesh);

        const trailMat = new THREE.MeshBasicMaterial({
          color: p.color,
          transparent: true,
          opacity: 0.45,
        });
        const trails: THREE.Mesh[] = [];
        for (let k = 0; k < 3; k++) {
          const dot = new THREE.Mesh(this.trailGeo, trailMat);
          dot.scale.setScalar(0.85 - k * 0.22);
          this.scene.add(dot);
          trails.push(dot);
        }
        vis = { mesh, trails };
        this.projectileVisuals.set(p.id, vis);
      }

      const from = gridToWorld(p.fromX, p.fromZ);
      const to = gridToWorld(p.targetX, p.targetZ);
      const placeAt = (obj: THREE.Object3D, tVal: number) => {
        const clamped = Math.max(0, Math.min(1, tVal));
        const px = from.wx + (to.wx - from.wx) * clamped;
        const pz = from.wz + (to.wz - from.wz) * clamped;
        const py = p.fromY + (0.28 - p.fromY) * clamped + Math.sin(clamped * Math.PI) * p.arcHeight;
        obj.position.set(px, py, pz);
      };

      placeAt(vis.mesh, p.progress);
      for (let k = 0; k < vis.trails.length; k++) {
        const tTrail = p.progress - (k + 1) * 0.085;
        vis.trails[k].visible = tTrail > 0;
        if (tTrail > 0) placeAt(vis.trails[k], tTrail);
      }
    }
    for (const [id, vis] of this.projectileVisuals) {
      if (!liveProjIds.has(id)) {
        this.scene.remove(vis.mesh);
        for (const tr of vis.trails) this.scene.remove(tr);
        this.projectileVisuals.delete(id);
      }
    }

    // 5. Splash impact rings
    while (sim.splashQueue.length > 0) {
      const evt = sim.splashQueue.shift()!;
      const { wx, wz } = gridToWorld(evt.x, evt.z);
      const mat = new THREE.MeshBasicMaterial({
        color: evt.color,
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.splashGeo, mat);
      mesh.position.set(wx, 0.16, wz);
      mesh.scale.setScalar(0.15);
      this.scene.add(mesh);
      this.splashRings.push({
        mesh,
        mat,
        maxRadius: evt.radius,
        life: 0,
        maxLife: 0.34,
      });
    }

    for (let i = this.splashRings.length - 1; i >= 0; i--) {
      const sr = this.splashRings[i];
      sr.life += dt;
      if (sr.life >= sr.maxLife) {
        this.scene.remove(sr.mesh);
        this.splashRings.splice(i, 1);
        continue;
      }
      const p = sr.life / sr.maxLife;
      const eased = 1 - Math.pow(1 - p, 2);
      sr.mesh.scale.setScalar(0.15 + sr.maxRadius * eased);
      sr.mat.opacity = 0.58 * (1 - p);
    }

    // 6. Spawn & update particles
    while (sim.particleQueue.length > 0) {
      const evt = sim.particleQueue.shift()!;
      const { wx, wz } = gridToWorld(evt.x, evt.z);
      const mat = new THREE.MeshStandardMaterial({ color: evt.color, roughness: 0.7 });
      for (let i = 0; i < evt.count; i++) {
        const m = new THREE.Mesh(this.particleGeo, mat);
        m.position.set(wx, evt.y, wz);
        const s = (evt.scale ?? 1) * (0.65 + Math.random() * 0.7);
        m.scale.setScalar(s);
        const angle = Math.random() * Math.PI * 2;
        const spd = 0.8 + Math.random() * 2.1;
        this.scene.add(m);
        this.particles.push({
          mesh: m,
          vx: Math.cos(angle) * spd,
          vy: 1.4 + Math.random() * 2.2,
          vz: Math.sin(angle) * spd,
          life: 0,
          maxLife: 0.35 + Math.random() * 0.28,
        });
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        this.scene.remove(pt.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy -= 7.5 * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y = Math.max(0.05, pt.mesh.position.y + pt.vy * dt);
      pt.mesh.position.z += pt.vz * dt;
      pt.mesh.rotation.x += dt * 4;
      pt.mesh.rotation.y += dt * 3;
      const shrink = 1 - pt.life / pt.maxLife;
      pt.mesh.scale.setScalar(Math.max(0.01, shrink));
    }

    this.renderer.render(this.scene, this.camera);
  }

  public resetCamera(updateProj = true): void {
    // Shift camera slightly toward bottom-right (+0.45, +0.45) so board sits cleanly above bottom dock
    this.panX = 0.45;
    this.panZ = 0.45;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.zoom = w < h ? 0.74 : 0.96;
    this.applyCameraTransform();
    if (updateProj) this.updateProjection();
  }

  private applyCameraTransform(): void {
    const dist = 20;
    this.camera.position.set(this.panX + dist, dist * 0.92, this.panZ + dist);
    this.camera.lookAt(this.panX, 0.25, this.panZ);
  }

  private updateProjection(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / h;
    const f = this.frustumSize / this.zoom;
    this.camera.left = (-f * aspect) / 2;
    this.camera.right = (f * aspect) / 2;
    this.camera.top = f / 2;
    this.camera.bottom = -f / 2;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private pickTile(clientX: number, clientY: number): GridCoord | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.tileMeshes, false);
    if (hits.length === 0) return null;
    const data = hits[0].object.userData as { gridX: number; gridZ: number };
    return { x: data.gridX, z: data.gridZ };
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;

    window.addEventListener('resize', () => this.updateProjection());

    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 0.92 : 1.08;
        this.zoom = Math.max(0.55, Math.min(2.2, this.zoom * factor));
        this.updateProjection();
      },
      { passive: false }
    );

    dom.addEventListener('pointerdown', (e) => {
      dom.setPointerCapture(e.pointerId);
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activePointers.size === 1) {
        this.dragStart = { x: e.clientX, y: e.clientY };
        this.lastPanPoint = { x: e.clientX, y: e.clientY };
        this.isDragging = false;
      } else if (this.activePointers.size === 2) {
        const pts = [...this.activePointers.values()];
        this.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.pinchStartZoom = this.zoom;
        this.isDragging = true;
      }
    });

    dom.addEventListener('pointermove', (e) => {
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (this.activePointers.size === 2) {
        const pts = [...this.activePointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.pinchStartDist > 0) {
          this.zoom = Math.max(
            0.55,
            Math.min(2.2, this.pinchStartZoom * (dist / this.pinchStartDist))
          );
          this.updateProjection();
        }
        return;
      }

      if (this.activePointers.size === 1 && this.dragStart && this.lastPanPoint) {
        const moved = Math.hypot(e.clientX - this.dragStart.x, e.clientY - this.dragStart.y);
        if (moved > 8) this.isDragging = true;
        if (this.isDragging) {
          const dx = e.clientX - this.lastPanPoint.x;
          const dy = e.clientY - this.lastPanPoint.y;
          this.lastPanPoint = { x: e.clientX, y: e.clientY };

          const scale = (this.frustumSize / this.zoom) / (this.container.clientHeight || 800);
          const isoX = (-dx * 0.707 - dy * 0.707) * scale * 1.15;
          const isoZ = (dx * 0.707 - dy * 0.707) * scale * 1.15;
          this.panX = Math.max(-6, Math.min(6, this.panX + isoX));
          this.panZ = Math.max(-6, Math.min(6, this.panZ + isoZ));
          this.applyCameraTransform();
          return;
        }
      }

      if (e.pointerType === 'mouse' && this.activePointers.size === 0) {
        const tile = this.pickTile(e.clientX, e.clientY);
        this.onTileHover(tile);
      }
    });

    const endPointer = (e: PointerEvent) => {
      const wasSingle = this.activePointers.size === 1;
      const wasTap = wasSingle && !this.isDragging;
      this.activePointers.delete(e.pointerId);

      if (wasTap) {
        const tile = this.pickTile(e.clientX, e.clientY);
        if (tile) this.onTileTap(tile, e.pointerType);
      }
      if (this.activePointers.size === 0) {
        this.dragStart = null;
        this.lastPanPoint = null;
        this.isDragging = false;
      }
    };

    dom.addEventListener('pointerup', endPointer);
    dom.addEventListener('pointercancel', endPointer);
    dom.addEventListener('pointerleave', () => this.onTileHover(null));
  }
}

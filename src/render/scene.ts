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

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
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

  private towerVisuals = new Map<number, TowerVisual>();
  private enemyVisuals = new Map<number, EnemyVisual>();
  private projectileMeshes = new Map<number, THREE.Mesh>();
  private particles: Particle[] = [];

  private hoverMesh: THREE.Mesh;
  private rangeRing: THREE.Mesh;
  private selectedRing: THREE.Mesh;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  // Camera pan/zoom state
  private frustumSize = 15.5;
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
  private unitBox = new THREE.BoxGeometry(1, 1, 1);
  private projGeo = new THREE.SphereGeometry(0.11, 10, 10);
  private particleGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  private cubeEnemyGeo = new THREE.BoxGeometry(0.42, 0.42, 0.42);
  private octaEnemyGeo = new THREE.OctahedronGeometry(0.28, 0);
  private dodecaEnemyGeo = new THREE.DodecahedronGeometry(0.32, 0);
  private bossEnemyGeo = new THREE.IcosahedronGeometry(0.48, 0);
  private hpBarGeo = new THREE.PlaneGeometry(0.55, 0.08);

  private onTileTap: (coord: GridCoord) => void;
  private onTileHover: (coord: GridCoord | null) => void;

  constructor(
    container: HTMLElement,
    callbacks: {
      onTileTap: (coord: GridCoord) => void;
      onTileHover: (coord: GridCoord | null) => void;
    }
  ) {
    this.container = container;
    this.onTileTap = callbacks.onTileTap;
    this.onTileHover = callbacks.onTileHover;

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
    this.renderer.toneMappingExposure = 1.04;
    container.appendChild(this.renderer.domElement);

    this.setupLights();
    this.buildBoard();
    this.scene.add(this.spireGroup);
    this.rebuildSpire(1);

    // Hover tile indicator
    this.hoverMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.05, 0.95),
      new THREE.MeshBasicMaterial({
        color: PALETTE.highlightValid,
        transparent: true,
        opacity: 0.48,
      })
    );
    this.hoverMesh.visible = false;
    this.scene.add(this.hoverMesh);

    // Range ring
    const ringGeo = new THREE.RingGeometry(0.96, 1.0, 48);
    ringGeo.rotateX(-Math.PI / 2);
    this.rangeRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: '#8DA392',
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      })
    );
    this.rangeRing.position.y = 0.16;
    this.rangeRing.visible = false;
    this.scene.add(this.rangeRing);

    // Selected tile ring
    const selGeo = new THREE.RingGeometry(0.42, 0.5, 4);
    selGeo.rotateX(-Math.PI / 2);
    selGeo.rotateY(Math.PI / 4);
    this.selectedRing = new THREE.Mesh(
      selGeo,
      new THREE.MeshBasicMaterial({
        color: '#C78570',
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      })
    );
    this.selectedRing.position.y = 0.17;
    this.selectedRing.visible = false;
    this.scene.add(this.selectedRing);

    this.bindEvents();
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight('#FFFDF8', '#E2D6C5', 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#FFF6EA', 1.05);
    sun.position.set(13, 22, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 48;
    const d = 10.5;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0006;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight('#ECE8F4', 0.35);
    rim.position.set(-12, 10, -14);
    this.scene.add(rim);
  }

  private buildBoard(): void {
    // Base architectural plinth slab
    const slabMat = new THREE.MeshStandardMaterial({
      color: PALETTE.tileSide,
      roughness: 0.92,
      metalness: 0.0,
    });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(GRID_SIZE + 0.5, 0.7, GRID_SIZE + 0.5), slabMat);
    slab.position.set(0, -0.45, 0);
    slab.receiveShadow = true;
    this.scene.add(slab);

    const tileTopMat = new THREE.MeshStandardMaterial({
      color: PALETTE.tileTop,
      roughness: 0.88,
      metalness: 0.0,
    });
    const tileAltMat = new THREE.MeshStandardMaterial({
      color: PALETTE.tileAlt,
      roughness: 0.88,
      metalness: 0.0,
    });
    const laneMat = new THREE.MeshStandardMaterial({
      color: PALETTE.laneTop,
      roughness: 0.95,
      metalness: 0.0,
    });

    const raisedGeo = new THREE.BoxGeometry(0.94, 0.24, 0.94);
    const laneGeo = new THREE.BoxGeometry(0.96, 0.1, 0.96);

    for (let z = 0; z < GRID_SIZE; z++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const kind = TILE_GRID[z][x];
        const { wx, wz } = gridToWorld(x, z);

        if (kind === 'lane') {
          const tile = new THREE.Mesh(laneGeo, laneMat);
          tile.position.set(wx, -0.06, wz);
          tile.receiveShadow = true;
          tile.userData = { gridX: x, gridZ: z, kind };
          this.scene.add(tile);
          this.tileMeshes.push(tile);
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
    group.position.set(wx, 0.13, wz);

    const trunkMat = new THREE.MeshStandardMaterial({ color: PALETTE.treeTrunk, roughness: 0.9 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.28, 7), trunkMat);
    trunk.position.y = 0.14;
    trunk.castShadow = true;
    group.add(trunk);

    const canopyColor = variant === 0 ? PALETTE.treeSage : variant === 1 ? PALETTE.treeClay : '#C2D1BE';
    const canopyMat = new THREE.MeshStandardMaterial({ color: canopyColor, roughness: 0.85 });

    if (variant === 0) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.52, 8), canopyMat);
      cone.position.y = 0.48;
      cone.castShadow = true;
      group.add(cone);
    } else {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), canopyMat);
      puff.position.y = 0.42;
      puff.castShadow = true;
      group.add(puff);
    }

    // Small companion sprout on some tiles
    if (variant !== 1) {
      const mini = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 7), canopyMat);
      mini.position.set(0.22, 0.15, -0.18);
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

    const ivory = new THREE.MeshStandardMaterial({ color: PALETTE.spireIvory, roughness: 0.85 });
    const clay = new THREE.MeshStandardMaterial({ color: PALETTE.spireTerracotta, roughness: 0.85 });
    const sage = new THREE.MeshStandardMaterial({ color: PALETTE.spireSage, roughness: 0.85 });
    const gold = new THREE.MeshStandardMaterial({ color: PALETTE.spireGold, roughness: 0.65 });

    // Base plinth
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.38, 2.55), ivory);
    base.position.y = 0.32;
    base.castShadow = true;
    base.receiveShadow = true;
    this.spireGroup.add(base);

    // 4 miniature stairs facing the 4 lane gates
    const stairDirs = [
      [0, -1.42, 0],
      [1.42, 0, Math.PI / 2],
      [0, 1.42, Math.PI],
      [-1.42, 0, -Math.PI / 2],
    ];
    for (const [sx, sz, rot] of stairDirs) {
      const stepGroup = new THREE.Group();
      stepGroup.position.set(sx, 0.13, sz);
      stepGroup.rotation.y = rot;
      for (let s = 0; s < 3; s++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.16), ivory);
        step.position.set(0, 0.05 + s * 0.09, 0.16 - s * 0.14);
        step.castShadow = true;
        step.receiveShadow = true;
        stepGroup.add(step);
      }
      this.spireGroup.add(stepGroup);
    }

    // Corner accent blocks
    const corners = [
      [-0.95, -0.95],
      [0.95, -0.95],
      [0.95, 0.95],
      [-0.95, 0.95],
    ];
    for (const [cx, cz] of corners) {
      const cBlock = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 0.56), clay);
      cBlock.position.set(cx, 0.42, cz);
      cBlock.castShadow = true;
      cBlock.receiveShadow = true;
      this.spireGroup.add(cBlock);
    }

    // Stacked architectural tiers that grow with Spire Meta-Level!
    const visibleTiers = Math.min(8, 2 + Math.floor((tier - 1) * 0.75) + 1);
    let y = 0.52;
    const mats = [ivory, sage, ivory, clay, ivory, sage, clay, ivory];

    for (let i = 0; i < visibleTiers; i++) {
      const shrink = Math.max(0.42, 1.85 - i * 0.2);
      const h = i === 0 ? 0.58 : Math.max(0.28, 0.48 - i * 0.025);
      const block = new THREE.Mesh(new THREE.BoxGeometry(shrink, h, shrink), mats[i % mats.length]);
      block.position.y = y + h / 2;
      block.castShadow = true;
      block.receiveShadow = true;
      this.spireGroup.add(block);
      y += h;
    }

    // Floating rotating prism crown at top of Spire
    const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), gold);
    crown.position.y = y + 0.36;
    crown.castShadow = true;
    crown.userData.baseY = y + 0.36;
    this.spireGroup.add(crown);
    this.spireCrown = crown;
  }

  private createTowerVisual(tower: TowerInstance): TowerVisual {
    const def = TOWERS_BY_ID[tower.type];
    const group = new THREE.Group();
    const { wx, wz } = gridToWorld(tower.x, tower.z);
    group.position.set(wx, 0.13, wz);

    const baseMat = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.82 });
    const accentMat = new THREE.MeshStandardMaterial({ color: def.accentColor, roughness: 0.75 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: PALETTE.spireIvory, roughness: 0.88 });

    // Plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.68), stoneMat);
    plinth.position.y = 0.09;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    // Level accent bands (adds subtle height as turret levels up)
    const extraH = Math.min(0.45, (tower.level - 1) * 0.09);
    const bodyH = 0.34 + extraH;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, bodyH, 0.5), baseMat);
    body.position.y = 0.18 + bodyH / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Subtle level pips on tower collar
    if (tower.level > 1) {
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.07, 0.56), accentMat);
      collar.position.y = 0.18 + bodyH - 0.06;
      collar.castShadow = true;
      group.add(collar);
    }

    const head = new THREE.Group();
    head.position.y = 0.18 + bodyH;

    if (tower.type === 'dart') {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.18, 8), accentMat);
      cap.position.y = 0.09;
      cap.castShadow = true;
      head.add(cap);

      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.38, 8), baseMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.11, 0.22);
      barrel.castShadow = true;
      head.add(barrel);
    } else if (tower.type === 'mortar') {
      // Crenellated turret corners
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.36, 10), baseMat);
      tube.rotation.x = Math.PI / 4;
      tube.position.set(0, 0.14, 0.08);
      tube.castShadow = true;
      head.add(tube);

      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 10), accentMat);
      rim.rotation.x = Math.PI / 4;
      rim.position.set(0, 0.25, 0.19);
      head.add(rim);
    } else if (tower.type === 'frost') {
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), accentMat);
      crystal.position.y = 0.24;
      crystal.castShadow = true;
      head.add(crystal);
    } else {
      // Sage Prism
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.44, 6), baseMat);
      spire.position.y = 0.22;
      spire.castShadow = true;
      head.add(spire);

      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), accentMat);
      orb.position.y = 0.5;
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
        : enemy.type === 'dodeca'
        ? PALETTE.enemyDodeca
        : enemy.type === 'octa'
        ? PALETTE.enemyOcta
        : PALETTE.enemyCube;

    const baseColor = new THREE.Color(colorHex);
    const mat = new THREE.MeshStandardMaterial({
      color: baseColor.clone(),
      roughness: 0.78,
      metalness: 0.02,
    });

    const geo =
      enemy.type === 'boss'
        ? this.bossEnemyGeo
        : enemy.type === 'dodeca'
        ? this.dodecaEnemyGeo
        : enemy.type === 'octa'
        ? this.octaEnemyGeo
        : this.cubeEnemyGeo;

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.y = enemy.type === 'boss' ? 0.48 : 0.25;
    group.add(mesh);

    // Subtle floating HP bar (shown only once damaged)
    const barY = enemy.type === 'boss' ? 1.15 : 0.72;
    const hpBg = new THREE.Mesh(
      this.hpBarGeo,
      new THREE.MeshBasicMaterial({ color: '#E2D8CA', side: THREE.DoubleSide })
    );
    hpBg.position.y = barY;
    hpBg.visible = false;
    group.add(hpBg);

    const hpFill = new THREE.Mesh(
      this.hpBarGeo,
      new THREE.MeshBasicMaterial({ color: '#D78A76', side: THREE.DoubleSide })
    );
    hpFill.position.set(0, barY, 0.01);
    hpFill.visible = false;
    group.add(hpFill);

    this.scene.add(group);
    return { group, mesh, mat, hpBg, hpFill, baseColor };
  }

  public setHover(
    coord: GridCoord | null,
    selectedBuildType: TowerTypeId | null,
    canBuild: boolean
  ): void {
    if (!coord || !selectedBuildType) {
      this.hoverMesh.visible = false;
      return;
    }
    const { wx, wz } = gridToWorld(coord.x, coord.z);
    this.hoverMesh.position.set(wx, 0.145, wz);
    (this.hoverMesh.material as THREE.MeshBasicMaterial).color.set(
      canBuild ? PALETTE.highlightValid : PALETTE.highlightInvalid
    );
    this.hoverMesh.visible = true;

    if (canBuild) {
      const def = TOWERS_BY_ID[selectedBuildType];
      this.showRangeRing(coord.x, coord.z, def.range);
    }
  }

  public showRangeRing(gx: number, gz: number, radius: number): void {
    const { wx, wz } = gridToWorld(gx, gz);
    this.rangeRing.position.set(wx, 0.16, wz);
    this.rangeRing.scale.set(radius, 1, radius);
    this.rangeRing.visible = true;
  }

  public hideRangeRing(): void {
    this.rangeRing.visible = false;
  }

  public setSelectedTile(coord: GridCoord | null): void {
    if (!coord) {
      this.selectedRing.visible = false;
      return;
    }
    const { wx, wz } = gridToWorld(coord.x, coord.z);
    this.selectedRing.position.set(wx, 0.17, wz);
    this.selectedRing.visible = true;
  }

  public sync(sim: GameSimulation, dt: number, elapsedSec: number): void {
    // 1. Spire height & gentle crown float
    this.rebuildSpire(sim.getSpireTier());
    if (this.spireCrown) {
      const baseY = (this.spireCrown.userData.baseY as number) ?? 2.2;
      this.spireCrown.position.y = baseY + Math.sin(elapsedSec * 2.4) * 0.07 + sim.spireRecoil * 0.1;
      this.spireCrown.rotation.y = elapsedSec * 1.1;
    }

    // 2. Sync towers
    const liveTowerIds = new Set<number>();
    for (const t of sim.towers) {
      liveTowerIds.add(t.id);
      let vis = this.towerVisuals.get(t.id);
      if (!vis || vis.level !== t.level) {
        if (vis) this.scene.remove(vis.group);
        vis = this.createTowerVisual(t);
        this.towerVisuals.set(t.id, vis);
      }
      if (t.type === 'frost' || t.type === 'prism') {
        vis.head.rotation.y = elapsedSec * 1.5;
      } else {
        vis.head.rotation.y = t.aimAngle;
      }
      vis.head.scale.setScalar(1 + t.recoil * 0.08);
    }
    for (const [id, vis] of this.towerVisuals) {
      if (!liveTowerIds.has(id)) {
        this.scene.remove(vis.group);
        this.towerVisuals.delete(id);
      }
    }

    // 3. Sync enemies
    const liveEnemyIds = new Set<number>();
    const chillTint = new THREE.Color('#9CB3C5');
    const flashTint = new THREE.Color('#FFFFFF');

    for (const e of sim.enemies) {
      liveEnemyIds.add(e.id);
      let vis = this.enemyVisuals.get(e.id);
      if (!vis) {
        vis = this.createEnemyVisual(e);
        this.enemyVisuals.set(e.id, vis);
      }
      const { wx, wz } = gridToWorld(e.x, e.z);
      vis.group.position.set(wx, -0.01, wz);
      vis.mesh.rotation.y = e.rotation;
      if (e.type === 'octa' || e.type === 'boss') {
        vis.mesh.position.y =
          (e.type === 'boss' ? 0.52 : 0.28) + Math.sin(elapsedSec * 4 + e.id) * 0.05;
      }

      // Color tint for slow / hit flash
      vis.mat.color.copy(vis.baseColor);
      if (e.slowTimer > 0) vis.mat.color.lerp(chillTint, 0.52);
      if (e.hitFlash > 0) vis.mat.color.lerp(flashTint, e.hitFlash * 0.65);

      // HP bar billboard
      const damaged = e.hp < e.maxHp;
      vis.hpBg.visible = damaged;
      vis.hpFill.visible = damaged;
      if (damaged) {
        const ratio = Math.max(0.02, e.hp / e.maxHp);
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

    // 4. Sync projectiles
    const liveProjIds = new Set<number>();
    for (const p of sim.projectiles) {
      liveProjIds.add(p.id);
      let mesh = this.projectileMeshes.get(p.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          this.projGeo,
          new THREE.MeshStandardMaterial({
            color: p.color,
            roughness: 0.4,
            emissive: p.fromSpire ? new THREE.Color('#E6C78A') : new THREE.Color('#000000'),
            emissiveIntensity: p.fromSpire ? 0.35 : 0,
          })
        );
        mesh.castShadow = true;
        this.scene.add(mesh);
        this.projectileMeshes.set(p.id, mesh);
      }
      const from = gridToWorld(p.fromX, p.fromZ);
      const to = gridToWorld(p.targetX, p.targetZ);
      const t = Math.min(1, p.progress);
      const px = from.wx + (to.wx - from.wx) * t;
      const pz = from.wz + (to.wz - from.wz) * t;
      const py = p.fromY + (0.28 - p.fromY) * t + Math.sin(t * Math.PI) * p.arcHeight;
      mesh.position.set(px, py, pz);
    }
    for (const [id, mesh] of this.projectileMeshes) {
      if (!liveProjIds.has(id)) {
        this.scene.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }

    // 5. Spawn & update particles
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
    this.panX = 0;
    this.panZ = 0;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    // Slightly zoom out on narrow portrait phones so the full isometric board fits comfortably
    this.zoom = w < h ? 0.78 : 1.05;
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
        this.zoom = Math.max(0.58, Math.min(2.2, this.zoom * factor));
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
            0.58,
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

          // Convert screen delta to isometric XZ pan
          const scale = (this.frustumSize / this.zoom) / (this.container.clientHeight || 800);
          const isoX = (-dx * 0.707 - dy * 0.707) * scale * 1.15;
          const isoZ = (dx * 0.707 - dy * 0.707) * scale * 1.15;
          this.panX = Math.max(-6, Math.min(6, this.panX + isoX));
          this.panZ = Math.max(-6, Math.min(6, this.panZ + isoZ));
          this.applyCameraTransform();
          return;
        }
      }

      // Desktop hover preview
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
        if (tile) this.onTileTap(tile);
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

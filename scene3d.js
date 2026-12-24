(() => {
  class ShelterScene {
    constructor(canvas) {
      this.canvas = canvas;
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x05070b);
      this.scene.fog = new THREE.FogExp2(0x05070b, 0.055);

      this.camera = new THREE.PerspectiveCamera(
        62,
        Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight),
        0.1,
        100
      );

      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

      this.cameraPresets = {
        center: { pos: [0, 2.2, 6.2], look: [0, 1.6, -2] },
        left: { pos: [-3.6, 2.1, 2.2], look: [-7.5, 1.5, -2.5] },
        right: { pos: [3.6, 2.1, 2.2], look: [7.5, 1.5, -2.5] },
        vent: { pos: [0, 3.5, 1.5], look: [0, 3.7, -4.5] }
      };
      this.targetCam = { ...this.cameraPresets.center };
      this.currentLook = new THREE.Vector3(0, 1.6, -2);

      this.buildWorld();
      this.bindResize();
      this.resize();
      this.animate();
    }

    buildWorld() {
      // نور محیطی و جهت‌دار
      this.ambientLight = new THREE.AmbientLight(0x273449, 1.1);
      this.scene.add(this.ambientLight);

      this.emergencyLight = new THREE.PointLight(0xffb703, 0.4, 18);
      this.emergencyLight.position.set(0, 4.3, 1.5);
      this.scene.add(this.emergencyLight);

      this.alertLight = new THREE.PointLight(0xef4444, 0, 14);
      this.alertLight.position.set(0, 3.2, -2);
      this.scene.add(this.alertLight);

      // کف و سقف اتاق فرمان
      const floorGeo = new THREE.BoxGeometry(12, 0.4, 14);
      const floorMat = new THREE.MeshStandardMaterial({ color: 0x111722, roughness: 0.8 });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.position.set(0, -0.2, 0);
      this.scene.add(floor);

      const ceiling = new THREE.Mesh(floorGeo, floorMat);
      ceiling.position.set(0, 4.8, 0);
      this.scene.add(ceiling);

      // دیوار پشتی و کنسول فرمان
      const wallMat = new THREE.MeshStandardMaterial({ color: 0x172030, roughness: 0.75 });
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 0.4), wallMat);
      backWall.position.set(0, 2.3, -6.5);
      this.scene.add(backWall);

      const desk = new THREE.Mesh(
        new THREE.BoxGeometry(4.6, 0.9, 1.4),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.3, roughness: 0.5 })
      );
      desk.position.set(0, 0.45, 2.8);
      this.scene.add(desk);

      // درهای چپ و راست
      const doorGeo = new THREE.BoxGeometry(0.35, 3.6, 2.8);
      const doorMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.4 });

      this.leftDoor = new THREE.Mesh(doorGeo, doorMat);
      this.leftDoor.position.set(-5.7, 1.8, -1.5);
      this.scene.add(this.leftDoor);

      this.rightDoor = new THREE.Mesh(doorGeo, doorMat);
      this.rightDoor.position.set(5.7, 1.8, -1.5);
      this.scene.add(this.rightDoor);

      // نشانگرهای سه‌بعدی تهدیدها در راهروها
      const stalkerGeo = new THREE.OctahedronGeometry(0.65, 1);
      const stalkerMat = new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0x881337,
        roughness: 0.35
      });
      this.stalkerMesh = new THREE.Mesh(stalkerGeo, stalkerMat);
      this.stalkerMesh.position.set(-4.5, 1.5, -2.5);
      this.scene.add(this.stalkerMesh);

      const phantomGeo = new THREE.ConeGeometry(0.6, 1.4, 6);
      const phantomMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0369a1,
        roughness: 0.35
      });
      this.phantomMesh = new THREE.Mesh(phantomGeo, phantomMat);
      this.phantomMesh.position.set(4.5, 1.6, -2.5);
      this.scene.add(this.phantomMesh);

      const ventGeo = new THREE.DodecahedronGeometry(0.55, 0);
      const ventMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0x92400e,
        roughness: 0.4
      });
      this.ventMesh = new THREE.Mesh(ventGeo, ventMat);
      this.ventMesh.position.set(0, 3.7, -4.5);
      this.scene.add(this.ventMesh);
    }

    setCameraView(viewName) {
      const preset = this.cameraPresets[viewName] || this.cameraPresets.center;
      this.targetCam = preset;
    }

    syncState(state) {
      // ارتفاع درها (بسته = پایین، باز = بالا)
      const leftTargetY = state.leftDoorClosed ? 1.8 : 4.2;
      const rightTargetY = state.rightDoorClosed ? 1.8 : 4.2;
      this.leftDoor.position.y += (leftTargetY - this.leftDoor.position.y) * 0.2;
      this.rightDoor.position.y += (rightTargetY - this.rightDoor.position.y) * 0.2;

      // نور اضطراری و هشدار
      const hasPower = state.power > 0;
      this.emergencyLight.intensity = !hasPower
        ? 0.05
        : state.emergencyLight
        ? 2.2
        : 0.45;

      const anyDanger = state.threats.some((t) => t.danger >= 70);
      this.alertLight.intensity = anyDanger ? 1.8 : 0;

      // موقعیت تهدیدها بر اساس میزان خطر (0 تا 100)
      const tLeft = state.threats.find((t) => t.id === "stalker");
      const tRight = state.threats.find((t) => t.id === "phantom");
      const tVent = state.threats.find((t) => t.id === "crawler");

      if (tLeft) {
        const p = tLeft.danger / 100;
        this.stalkerMesh.position.x = -5.4 + p * 3.8;
        this.stalkerMesh.visible = p > 0.12;
      }
      if (tRight) {
        const p = tRight.danger / 100;
        this.phantomMesh.position.x = 5.4 - p * 3.8;
        this.phantomMesh.visible = p > 0.12;
      }
      if (tVent) {
        const p = tVent.danger / 100;
        this.ventMesh.position.z = -5.2 + p * 3.4;
        this.ventMesh.visible = p > 0.15;
      }
    }

    bindResize() {
      window.addEventListener("resize", () => this.resize());
    }

    resize() {
      const w = Math.max(1, this.canvas.clientWidth);
      const h = Math.max(1, this.canvas.clientHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    }

    animate() {
      requestAnimationFrame(() => this.animate());

      const t = performance.now() * 0.002;
      this.stalkerMesh.rotation.y = t * 1.4;
      this.phantomMesh.rotation.y = -t * 1.6;
      this.ventMesh.rotation.z = t * 1.8;

      this.camera.position.x += (this.targetCam.pos[0] - this.camera.position.x) * 0.08;
      this.camera.position.y += (this.targetCam.pos[1] - this.camera.position.y) * 0.08;
      this.camera.position.z += (this.targetCam.pos[2] - this.camera.position.z) * 0.08;

      const desiredLook = new THREE.Vector3(...this.targetCam.look);
      this.currentLook.lerp(desiredLook, 0.08);
      this.camera.lookAt(this.currentLook);

      this.renderer.render(this.scene, this.camera);
    }
  }

  window.ShelterScene = ShelterScene;
})();
'use client';
import { useEffect, useRef } from 'react';

// Ask TAG: TAG CRM's own 3D robot, built from simple shapes with Three.js.
// mood: 'idle' | 'thinking' | 'happy'. The robot watches the mouse, blinks, floats and waves.
// If WebGL is not available the box stays empty and the page still works.
export default function Robot({ mood = 'idle', className = '', showRing = true, wave = true, label = 'Ask TAG, the TAG CRM robot' }) {
  const box = useRef(null);
  const moodRef = useRef(mood);
  moodRef.current = mood;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let stop = () => {};
    let cancelled = false;

    import('three').then(THREE => {
      if (cancelled) return;
      let renderer;
      try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { return; }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      el.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
      camera.position.set(0, -0.25, 9.6);

      scene.add(new THREE.HemisphereLight(0xfff4dc, 0x0a1828, 1.4));
      const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 5); scene.add(key);
      const rim = new THREE.PointLight(0xf0b429, 30, 12); rim.position.set(-3, 1, -2); scene.add(rim);
      const fill = new THREE.PointLight(0xc9ced6, 18, 12); fill.position.set(3, -2, 2); scene.add(fill);

      const shell = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, metalness: 0.35, roughness: 0.28 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x0b1626, metalness: 0.6, roughness: 0.25 });
      const teal = new THREE.MeshStandardMaterial({ color: 0xf0b429, emissive: 0xf0b429, emissiveIntensity: 1.6 });
      const glow = new THREE.MeshBasicMaterial({ color: 0xffd666 });
      const joint = new THREE.MeshStandardMaterial({ color: 0x8aa0b6, metalness: 0.8, roughness: 0.3 });

      const robot = new THREE.Group();
      scene.add(robot);

      // Body: a rounded capsule with the TAG logo on a dark chest badge.
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.78, 0.55, 12, 32), shell);
      body.scale.set(1, 1, 0.86);
      body.position.y = -0.95;
      robot.add(body);
      const badgeShape = new THREE.Shape();
      const bw = 1.0, bh = 0.5, br = 0.14;
      badgeShape.moveTo(-bw / 2 + br, -bh / 2);
      badgeShape.lineTo(bw / 2 - br, -bh / 2); badgeShape.quadraticCurveTo(bw / 2, -bh / 2, bw / 2, -bh / 2 + br);
      badgeShape.lineTo(bw / 2, bh / 2 - br); badgeShape.quadraticCurveTo(bw / 2, bh / 2, bw / 2 - br, bh / 2);
      badgeShape.lineTo(-bw / 2 + br, bh / 2); badgeShape.quadraticCurveTo(-bw / 2, bh / 2, -bw / 2, bh / 2 - br);
      badgeShape.lineTo(-bw / 2, -bh / 2 + br); badgeShape.quadraticCurveTo(-bw / 2, -bh / 2, -bw / 2 + br, -bh / 2);
      const badge = new THREE.Mesh(new THREE.ShapeGeometry(badgeShape), dark);
      badge.position.set(0, -0.82, 0.69);
      robot.add(badge);
      const logoTexture = new THREE.TextureLoader().load('/brand/logo-mark.png');
      logoTexture.colorSpace = THREE.SRGBColorSpace;
      logoTexture.anisotropy = 4;
      const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.84 * 232 / 520), new THREE.MeshBasicMaterial({ map: logoTexture, transparent: true }));
      logo.position.set(0, -0.82, 0.695);
      robot.add(logo);
      const belt = new THREE.Mesh(new THREE.TorusGeometry(0.79, 0.04, 12, 64), dark);
      belt.rotation.x = Math.PI / 2; belt.scale.set(1, 0.86, 1); belt.position.y = -1.3;
      robot.add(belt);

      // Neck and head.
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.25, 24), joint);
      neck.position.y = -0.1;
      robot.add(neck);
      const head = new THREE.Group();
      head.position.y = 0.72;
      robot.add(head);
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.95, 48, 48), shell);
      skull.scale.set(1.12, 0.9, 0.95);
      head.add(skull);
      const visor = new THREE.Mesh(new THREE.SphereGeometry(0.9, 48, 48, Math.PI * 0.14, Math.PI * 0.72, Math.PI * 0.3, Math.PI * 0.4), dark);
      visor.scale.set(1.1, 0.9, 0.98);
      visor.position.z = 0.04;
      head.add(visor);

      const eyes = new THREE.Group();
      eyes.position.set(0, 0.02, 0.9);
      head.add(eyes);
      const eyeGeo = new THREE.CapsuleGeometry(0.09, 0.12, 8, 16);
      const leftEye = new THREE.Mesh(eyeGeo, glow);
      const rightEye = new THREE.Mesh(eyeGeo, glow);
      leftEye.position.x = -0.3; rightEye.position.x = 0.3;
      eyes.add(leftEye, rightEye);
      const smile = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 8, 32, Math.PI), glow);
      smile.rotation.z = Math.PI;
      smile.position.set(0, -0.24, 0.02);
      smile.visible = false;
      eyes.add(smile);

      // Ears and antenna.
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 32), dark);
        ear.rotation.z = Math.PI / 2;
        ear.position.set(side * 1.06, 0, 0);
        head.add(ear);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 12, 32), teal);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(side * 1.15, 0, 0);
        head.add(ring);
      }
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.45, 12), joint);
      stalk.position.y = 1.0;
      head.add(stalk);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 24), teal);
      bulb.position.y = 1.27;
      head.add(bulb);

      // Arms: shoulder pivot, upper arm, ball hand.
      const arms = [-1, 1].map(side => {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.86, -0.55, 0);
        robot.add(pivot);
        const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 24), joint);
        pivot.add(shoulder);
        const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.55, 8, 16), shell);
        arm.position.y = -0.42;
        pivot.add(arm);
        const hand = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 24), dark);
        hand.position.y = -0.82;
        pivot.add(hand);
        pivot.rotation.z = side * 0.18;
        return pivot;
      });

      // Hover jet glow and a holographic ring underneath.
      const jet = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.6, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd666, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
      jet.rotation.x = Math.PI;
      jet.position.y = -2.05;
      robot.add(jet);
      const rings = [];
      if (showRing) {
        for (let i = 0; i < 3; i++) {
          const r = new THREE.Mesh(new THREE.TorusGeometry(1.1 + i * 0.35, 0.012, 8, 96), new THREE.MeshBasicMaterial({ color: i === 1 ? 0xc9ced6 : 0xf0b429, transparent: true, opacity: 0.5 - i * 0.12 }));
          r.rotation.x = Math.PI / 2;
          r.position.y = -2.45;
          scene.add(r);
          rings.push(r);
        }
      }

      // Floating data particles.
      const count = 70;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2, r = 1.8 + Math.random() * 1.6;
        positions.set([Math.cos(a) * r, -2.4 + Math.random() * 4.6, Math.sin(a) * r - 0.5], i * 3);
      }
      const dotsGeo = new THREE.BufferGeometry();
      dotsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const dots = new THREE.Points(dotsGeo, new THREE.PointsMaterial({ color: 0xffd666, size: 0.05, transparent: true, opacity: 0.8 }));
      scene.add(dots);

      const pointer = { x: 0, y: 0 };
      const onMove = e => {
        const rect = el.getBoundingClientRect();
        pointer.x = Math.max(-1, Math.min(1, (e.clientX - (rect.left + rect.width / 2)) / (window.innerWidth / 2)));
        pointer.y = Math.max(-1, Math.min(1, (e.clientY - (rect.top + rect.height / 2)) / (window.innerHeight / 2)));
      };
      window.addEventListener('pointermove', onMove);

      const resize = () => {
        const w = el.clientWidth || 1, h = el.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };
      const observer = new ResizeObserver(resize);
      observer.observe(el);
      resize();

      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const clock = new THREE.Clock();
      let nextBlink = 2, frame = 0, visible = true;
      const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
      io.observe(el);

      const tick = () => {
        frame = requestAnimationFrame(tick);
        if (!visible) return;
        const t = clock.getElapsedTime();
        const m = moodRef.current;
        const speed = reduced ? 0.2 : 1;

        robot.position.y = Math.sin(t * 1.6 * speed) * 0.12;
        robot.rotation.y += ((pointer.x * 0.5) - robot.rotation.y) * 0.05;
        head.rotation.y += ((pointer.x * 0.45) - head.rotation.y) * 0.08;
        head.rotation.x += ((pointer.y * 0.3) - head.rotation.x) * 0.08;
        head.rotation.z = m === 'thinking' ? Math.sin(t * 2) * 0.12 : head.rotation.z * 0.9;

        // Blink every few seconds.
        const blinking = t > nextBlink && t < nextBlink + 0.14;
        if (t > nextBlink + 0.14) nextBlink = t + 2 + Math.random() * 3;
        const happy = m === 'happy';
        leftEye.scale.y = rightEye.scale.y = blinking ? 0.1 : happy ? 0.45 : 1;
        smile.visible = happy;

        // Eye and light colour follows the mood.
        const colour = m === 'thinking' ? 0xffffff : 0xffd666;
        glow.color.setHex(colour);
        teal.emissiveIntensity = 1.2 + Math.sin(t * (m === 'thinking' ? 8 : 3)) * 0.6;
        bulb.scale.setScalar(1 + Math.sin(t * (m === 'thinking' ? 10 : 4)) * 0.15);

        // Right arm waves now and then; left arm sways.
        const waveOn = wave && !reduced && (m === 'happy' || (t % 9) < 1.6);
        arms[1].rotation.z += ((waveOn ? 2.5 + Math.sin(t * 12) * 0.35 : 0.18) - arms[1].rotation.z) * 0.12;
        arms[0].rotation.z = -0.18 - Math.sin(t * 1.6) * 0.06;
        if (m === 'thinking') arms[0].rotation.x = -0.9; else arms[0].rotation.x *= 0.9;

        jet.scale.y = 0.85 + Math.sin(t * 20) * 0.15;
        rings.forEach((r, i) => { r.rotation.z = t * (0.2 + i * 0.15) * (i % 2 ? -1 : 1); r.scale.setScalar(1 + Math.sin(t * 2 + i) * 0.03); });
        dots.rotation.y = t * 0.08;

        renderer.render(scene, camera);
      };
      tick();

      stop = () => {
        cancelAnimationFrame(frame);
        window.removeEventListener('pointermove', onMove);
        observer.disconnect();
        io.disconnect();
        scene.traverse(o => { o.geometry?.dispose?.(); });
        logoTexture.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    }).catch(() => {});

    return () => { cancelled = true; stop(); };
  }, [showRing, wave]);

  return <div ref={box} className={'robot3d ' + className} role="img" aria-label={label} />;
}

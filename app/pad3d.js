// The controller is a single articulated mesh. Mapping, input meters and
// Windows output run independently of graphics support.
const { mountPad3D, updatePad3D } = (() => {
  let host,
    tools,
    api,
    loading,
    unavailable = false;
  let pose = {};
  const names = {
    south: 'a',
    east: 'b',
    west: 'x',
    north: 'y',
    start: 'start',
    select: 'back',
    'left-stick': 'ls',
    'right-stick': 'rs',
    'left-bumper': 'lb',
    'right-bumper': 'rb',
    'left-trigger': 'lt',
    'right-trigger': 'rt',
    dpad: 'dpad',
  };
  const masks = {
    up: 1,
    down: 2,
    left: 4,
    right: 8,
    start: 16,
    back: 32,
    ls: 64,
    rs: 128,
    lb: 256,
    rb: 512,
    a: 4096,
    b: 8192,
    x: 16384,
    y: 32768,
  };
  const cameraButtons =
    '<div class="pad-3d-tools" role="group" aria-label="Controller view">' +
    '<button type="button" data-padview="reset" title="Reset view" aria-label="Reset controller view">' +
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11a9 9 0 1 1 2.64 7M3 4v7h7"/></svg></button>' +
    '<button type="button" data-padview="top" title="View bumpers and triggers" aria-label="View bumpers and triggers">' +
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 10 5v10l-10 5-10-5V7L12 2Zm0 10v10"/><path d="m2 7 10 5 10-5-10-5Z" fill="currentColor" fill-opacity=".55"/></svg></button>' +
    '</div>';
  function sync() {
    if (!host?.isConnected) return;
    tools.hidden = !api || unavailable;
    if (unavailable) {
      host.innerHTML =
        '<div class="pad-3d-message" role="status"><strong>3D preview unavailable</strong><span>Reload this page to try loading the model again. Key mapping is still available.</span></div>';
      return;
    }
    if (api) api.attach();
  }
  function fail(reason) {
    console.warn("Opentility 3D preview", reason);
    unavailable = true;
    api?.detach();
    sync();
  }
  function prepare() {
    if (api || loading || unavailable) return;
    if (!window.A3D?.loadGLB) return fail();
    loading = window.A3D.loadGLB('pad')
      .then(({ scene }) => {
        api = create(scene);
        sync();
      })
      .catch(fail);
  }
  function mountPad3D() {
    const next = document.getElementById('pad-model');
    if (!next || host === next) return;
    host = next;
    tools = host.parentElement.querySelector('.pad-3d-nav');
    tools.innerHTML = cameraButtons;
    tools.addEventListener('click', (e) => {
      const cmd = e.target.closest('[data-padview]')?.dataset.padview;
      if (cmd === 'top' || cmd === 'reset') api?.orient(cmd === 'top');
    });
    pose = { ...padSession.pose, ...padSession.demo };
    sync();
    prepare();
  }
  function updatePad3D(v) {
    pose = v;
    if (!unavailable) api?.request();
  }
  function create(mesh) {
    const T = window.A3D.THREE;
    const canvas = document.createElement('canvas');
    canvas.className = 'pad-3d-canvas';
    canvas.setAttribute(
      'aria-label',
      '3D controller preview. Drag to rotate or move a stick. Click a button to assign a key. Use the controls in Gamepad Mapping for keyboard access.',
    );
    const tip = document.createElement('div');
    tip.className = 'pad-3d-tip';
    tip.hidden = true;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    });
    if (gl) canvas.addEventListener('webglcontextlost', fail);
    const renderer = gl
      ? new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
      : softwarePadRenderer(canvas, T);
    renderer.setClearColor(0, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.setPixelRatio(Math.min(2, Math.max(1.25, devicePixelRatio)));
    const camera = new T.PerspectiveCamera(21, 1, 0.3, 5);
    const scene = new T.Scene(),
      root = new T.Group();
    const bounds = new T.Box3().setFromObject(mesh);
    root.add(mesh);
    mesh.position.sub(bounds.getCenter(new T.Vector3()));
    scene.add(root);
    // Light the moulded shell from broad, opposing angles, retaining the
    // original sRGB albedo and separate surface finishes for each part.
    scene.add(new T.HemisphereLight(0xe4edff, 0xa3a2ac, 1.32));
    const light = (col, p, x, y, z) => {
      const lamp = new T.DirectionalLight(col, p);
      lamp.position.set(x, y, z);
      scene.add(lamp);
      return lamp;
    };
    const keyLight = light(0xfff7ea, 2.22, -4, 6, -1);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(768, 768);
    Object.assign(keyLight.shadow.camera, {
      top: 0.56,
      bottom: -0.56,
      left: -0.56,
      right: 0.56,
      near: 6,
      far: 8.5,
    });
    keyLight.shadow.camera.updateProjectionMatrix();
    keyLight.shadow.normalBias = 0.0035;
    keyLight.shadow.bias = -0.00023;
    keyLight.shadow.radius = 2.7;
    light(0xb7cfff, 1.28, 1, 2, -4);
    light(0xd3e7ff, 1.05, 3, 1, 1.6);
    light(0xe1e9ff, 2.8, -1, -2, 2.1);
    const active = {},
      keys = [],
      ray = new T.Raycaster(),
      pointer = new T.Vector2();
    for (const name of ['body', 'home', ...Object.keys(names)]) {
      const node = mesh.getObjectByName(name);
      if (!node) continue;
      const key = names[name] || name;
      const m = node.isMesh ? node : node.children.find((n) => n.isMesh);
      if (!m || !m.material) continue;
      const gloss = ['a', 'b', 'x', 'y', 'home'].includes(key);
      const material = new T.MeshStandardMaterial({
        map: m.material.map,
        metalness: key === 'dpad' ? 0.2 : 0.01,
        roughness: gloss ? 0.33 : ['ls', 'rs'].includes(key) ? 0.76 : key === 'body' ? 0.67 : 0.53,
        side: T.DoubleSide,
      });
      m.material = material;
      m.castShadow = true;
      m.receiveShadow = true;
      keys.push(m);
      m.userData.part = names[name] || null;
      active[key] = { node, material, rest: node.position.clone(), level: 0 };
    }
    // A sampled surface envelope keeps every viewing angle in the frame.
    const envelope = [],
      tmp = new T.Vector3();
    mesh.updateMatrixWorld(true);
    for (const obj of keys) {
      const positions = obj.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i += Math.max(1, Math.floor(positions.count / 250))) {
        envelope.push(new T.Vector3().fromBufferAttribute(positions, i).applyMatrix4(obj.matrixWorld));
      }
    }
    const axis = new T.Vector3(),
      accent = new T.Color(),
      targets = {};
    let hovered = null,
      drag = null,
      requestId = 0,
      lastTime = 0,
      ready = false;
    const initial = { yaw: 0, pitch: -0.5 };
    let previousYaw, previousPitch, previousAspect;
    let yaw = initial.yaw,
      pitch = initial.pitch,
      goal = { ...initial },
      lastAccent = '';
    const normal = (x) => Math.max(-1, Math.min(1, x || 0));
    function request() {
      if (!requestId && canvas.isConnected && !unavailable) requestId = requestAnimationFrame(render);
    }
    function render(now) {
      requestId = 0;
      if (!canvas.isConnected || unavailable) return;
      const dt = lastTime ? Math.min(40, now - lastTime) : 16;
      lastTime = now;
      let moving = false;
      const step = (a, b, t = 42) => {
        if (!prefs.motion || Math.abs(a - b) < 0.001) return b;
        moving = true;
        return a + (b - a) * (1 - Math.exp(-dt / t));
      };
      yaw = step(yaw, goal.yaw, 75);
      pitch = step(pitch, goal.pitch, 75);
      if (previousYaw !== yaw || previousPitch !== pitch || previousAspect !== camera.aspect) {
        previousYaw = yaw;
        previousPitch = pitch;
        previousAspect = camera.aspect;
        root.rotation.set(-pitch, 0, -yaw, 'ZXY');
        let distance = 1.54;
        const halfHeight = Math.tan((camera.fov * Math.PI) / 360) * 0.915;
        for (const sample of envelope) {
          const v = tmp.copy(sample).applyQuaternion(root.quaternion);
          distance = Math.max(
            distance,
            v.y + Math.max(Math.abs(v.z), Math.abs(v.x) / camera.aspect) / halfHeight,
          );
        }
        camera.position.set(0, distance, 0);
        camera.up.set(0, 0, -1);
        camera.lookAt(0, 0, 0);
      }
      const bits = pose.buttons || 0;
      for (const [k, b] of Object.entries(masks)) targets[k] = +!!(bits & b);
      targets.lt = normal(pose.lt);
      targets.rt = normal(pose.rt);
      targets.dpad = Math.max(targets.up, targets.down, targets.left, targets.right);
      for (const [k, obj] of Object.entries(active)) {
        if (k === 'body' || k === 'home') continue;
        const { node, rest, material } = obj;
        const held =
          drag?.key === k || (k === 'dpad' && ['left', 'right', 'up', 'down'].includes(drag?.key));
        const amount = (obj.level = step(obj.level, held ? 1 : targets[k] || 0, 28));
        node.position.copy(rest);
        let level = amount;
        if (k === 'ls' || k === 'rs') {
          const x = normal(pose[k[0] + 'x']),
            y = normal(pose[k[0] + 'y']);
          axis.set(-y, 0, -x);
          const len = axis.length();
          node.quaternion.setFromAxisAngle(axis.normalize(), len * 0.37);
          node.position.y -= amount * 0.006;
          level = Math.max(level, len * 0.65);
        } else if (k === 'lt' || k === 'rt') node.rotation.x = -amount * 0.32;
        else if (k === 'lb' || k === 'rb') node.position.z += amount * 0.007;
        else if (k === 'dpad') {
          node.rotation.x = step(node.rotation.x, (targets.down - targets.up) * 0.14, 26);
          node.rotation.z = step(node.rotation.z, (targets.left - targets.right) * 0.14, 26);
        } else node.position.y -= amount * 0.009;
        const lit = hovered === k || (k === 'dpad' && ['left', 'right', 'up', 'down'].includes(hovered));
        const pending = PadMath.codes[padSession.listen];
        const focused =
          pending === k || (k === 'dpad' && ['left', 'right', 'up', 'down'].includes(pending));
        material.emissive.copy(accent);
        material.emissiveIntensity = Math.max(0.85 * level, focused ? 0.44 : lit ? 0.24 : 0);
      }
      try {
        renderer.render(scene, camera);
      } catch (error) {
        fail(error);
        return;
      }
      ready = true;
      if (!canvas.dataset.ready) canvas.dataset.ready = 'true';
      if (moving) request();
    }
    function resize() {
      if (!canvas.isConnected) return;
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      request();
    }
    function hit(e) {
      if (!ready) return null;
      const rect = canvas.getBoundingClientRect();
      pointer.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        1 - (2 * (e.clientY - rect.top)) / rect.height,
      );
      ray.setFromCamera(pointer, camera);
      const first = ray.intersectObjects(keys, false)[0];
      if (!first) return null;
      const k = first.object.userData.part;
      if (k === 'dpad') {
        const p = first.object.worldToLocal(first.point);
        return Math.abs(p.x) > Math.abs(p.z) ? (p.x < 0 ? 'left' : 'right') : p.z < 0 ? 'up' : 'down';
      }
      return k;
    }
    function hover(k, e) {
      if (hovered !== k) {
        hovered = k;
        request();
      }
      canvas.style.cursor = drag ? 'grabbing' : k && !padLock() ? 'pointer' : 'grab';
      canvas.title = k || drag ? '' : 'Drag to rotate · Double-click to reset';
      if (!k || !e || drag) {
        tip.hidden = true;
        return;
      }
      const n = PadMath.codes.indexOf(k);
      const rect = canvas.getBoundingClientRect();
      tip.textContent = PadMath.name(n,padCfg()) + ' · ' + (padKeyName(padCfg().binds[n]) || '—');
      tip.hidden = false;
      const side = tip.offsetWidth / 2 + 3;
      tip.style.left = Math.min(rect.width - side, Math.max(side, e.clientX - rect.left)) + 'px';
      tip.style.top = Math.max(0, e.clientY - rect.top - 38) + 'px';
    }
    function orient(edge = false) {
      goal = { pitch: edge ? -1.34 : initial.pitch, yaw: 0 };
      yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      pitch = Math.atan2(Math.sin(pitch), Math.cos(pitch));
      request();
    }
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || drag || busy || dlg.open) return;
      const key = padLock() ? null : hit(e);
      drag = {
        key,
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        yaw,
        pitch,
        moved: false,
        stick: key === 'ls' || key === 'rs',
      };
      canvas.setPointerCapture(e.pointerId);
      e.preventDefault();
      hover(key);
      request();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) {
        hover(hit(e), e);
        return;
      }
      if (drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      drag.moved = true;
      if (drag.stick) {
        const s = drag.key[0],
          scale = Math.max(canvas.clientWidth * 0.074, Math.hypot(dx, dy));
        padSession.demo = { [s + 'x']: dx / scale, [s + 'y']: -dy / scale };
      } else {
        drag.key = null;
        hovered = null;
        yaw = goal.yaw = drag.yaw + (dx * 4) / canvas.clientWidth;
        pitch = goal.pitch = drag.pitch - (dy * 3.9) / canvas.clientHeight;
      }
      request();
    });
    function clear() {
      if (drag?.stick) padSession.demo = null;
      drag = null;
      hover(null);
      request();
    }
    canvas.addEventListener('pointerup', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { key, moved } = drag;
      clear();
      if (!moved && key && !padLock() && !busy && !dlg.open) padPick(key);
    });
    canvas.addEventListener('lostpointercapture', () => {
      if (drag) clear();
    });
    canvas.addEventListener('pointercancel', clear);
    canvas.addEventListener('pointerleave', () => {
      if (!drag) hover(null);
    });
    canvas.addEventListener('dblclick', () => orient());
    window.addEventListener('blur', clear);
    const observer = new ResizeObserver(resize);
    function attach() {
      clear();
      observer.disconnect();
      if (canvas.parentElement !== host) host.replaceChildren(canvas, tip);
      const next = getComputedStyle(host).getPropertyValue('--hot').trim() || '#ffd160';
      if (next !== lastAccent) {
        accent.set(next);
        lastAccent = next;
      }
      observer.observe(canvas);
      resize();
    }
    function detach() {
      observer.disconnect();
      clear();
      canvas.remove();
      tip.remove();
      if (requestId) cancelAnimationFrame(requestId);
      requestId = 0;
    }
    return { attach, detach, request, orient };
  }
  return { mountPad3D, updatePad3D };
})();

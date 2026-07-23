/* =====================================================================
   Sonnenfinsternis 12. August 2026 — 3D-Widget
   Data & Earth texture: NASA / F. Espenak (GSFC), public domain.
   Three.js r160 (MIT). Fonts/logo: 20 Minuten.
   ===================================================================== */
(function () {
  "use strict";

  var DEG = Math.PI / 180;
  var R = 1;                       // earth radius (scene units)
  var START_ABS = 17 * 60 + 2;     // 17:02 UT, minutes since 00:00
  var PLAY_SECONDS = 26;           // real seconds to play the full ~90 min
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Cities to highlight (German labels). tot=true → inside path of totality.
  var CITIES = [
    { name: "Grönland",  lat: 70.48, lon: -21.97, tot: true,  ut: "17:33" },
    { name: "Reykjavík", lat: 64.15, lon: -21.94, tot: true,  ut: "17:48" },
    { name: "Bilbao",    lat: 43.26, lon:  -2.93, tot: true,  ut: "18:27" },
    { name: "Saragossa", lat: 41.65, lon:  -0.89, tot: true,  ut: "18:28" },
    { name: "Valencia",  lat: 39.47, lon:  -0.38, tot: true,  ut: "18:30", ty: 7 },
    { name: "Palma",     lat: 39.57, lon:   2.65, tot: true,  ut: "18:31", ty: -8 },
    { name: "Zürich",    lat: 47.37, lon:   8.54, tot: false, ut: "18:38" }
  ];

  var els = {
    widget: document.getElementById("eclipse-widget"),
    labels: document.getElementById("ewLabels"),
    overlay: document.getElementById("ewOverlay"),
    loadTxt: document.getElementById("ewLoadTxt"),
    spin: document.getElementById("ewSpin"),
    play: document.getElementById("ewPlay"),
    range: document.getElementById("ewRange"),
    fill: document.getElementById("ewFill"),
    local: document.getElementById("ewLocal"),
    utc: document.getElementById("ewUtc"),
    place: document.getElementById("ewPlace"),
    meta: document.getElementById("ewMeta")
  };

  var ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
  var ICON_PAUSE = '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
  var ICON_REPLAY = '<svg viewBox="0 0 24 24"><path d="M12 5V1L7 6l5 5V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg>';

  if (!hasWebGL()) { showFallback(); return; }

  // --- load path json + Earth texture, then build ---
  var loaded = { path: null, day: null };
  function withPath(data) {
    if (!data) { showFallback(); return; }
    loaded.path = prepPath(data);
    new THREE.TextureLoader().load(window.ECLIPSE_TEXTURE_URL, function (tex) {
      loaded.day = tex;
      try { init(); } catch (e) { console.error(e); showFallback(); }
    }, undefined, function () { showFallback(); });
  }
  if (window.ECLIPSE_PATH_DATA) {           // inlined (self-contained build)
    withPath(window.ECLIPSE_PATH_DATA);
  } else {                                    // dev: fetch from file
    fetchJSON(window.ECLIPSE_PATH_URL, function (err, data) {
      withPath(err ? null : data);
    });
  }

  // ---------------------------------------------------------------
  function prepPath(data) {
    var pts = data.points.map(function (p) {
      return {
        t: utMin(p.ut) - START_ABS,
        c: p.c, n: p.n, s: p.s, dur: p.dur, alt: p.alt, ut: p.ut
      };
    });
    return { pts: pts, tMax: pts[pts.length - 1].t, greatest: data.greatest, src: data.source };
  }

  function utMin(s) { var a = s.split(":"); return (+a[0]) * 60 + (+a[1]); }

  function latLonToVec(lat, lon, r) {
    var phi = (90 - lat) * DEG, theta = (lon + 180) * DEG;
    return new THREE.Vector3(
      -r * Math.sin(phi) * Math.cos(theta),
       r * Math.cos(phi),
       r * Math.sin(phi) * Math.sin(theta)
    );
  }

  // =============================================================
  var scene, camera, renderer, tiltGroup, earthGroup;
  var earthMat, earthUniforms, hereDot, centerBright, centerDim, pathCurve;
  var markers = [];
  var state = { min: 0, playing: false, autoFollow: true, camDist: 2.7, ended: false, frames: 0 };
  var raycastTmp = new THREE.Vector3();
  var lastFrame = 0;

  function init() {
    hideOverlay();
    var W = els.widget.clientWidth, H = els.widget.clientHeight;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(38, W / H, 0.1, 200);
    camera.position.set(0, 0, state.camDist);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(W, H);
    renderer.setClearColor(0x02040c, 1);
    els.widget.appendChild(renderer.domElement);

    tiltGroup = new THREE.Group();
    earthGroup = new THREE.Group();
    tiltGroup.add(earthGroup);
    scene.add(tiltGroup);

    // The earth uses a custom self-lit shader (day/night/clouds + obscuration),
    // so no scene lights are needed. Other meshes are MeshBasic/Shader.

    buildStars();
    buildEarth();
    buildAtmosphere();
    buildPath(loaded.path);
    buildMarkers();

    bindControls();
    onResize();
    window.addEventListener("resize", onResize);

    setTime(0);
    // orient immediately on the start point so the first paint shows the Arctic
    var s0 = sampleAt(0);
    earthGroup.rotation.y = targetYaw(s0.lon);
    tiltGroup.rotation.x = targetTilt(s0.lat);
    if (!reduceMotion) setPlaying(true);
    lastFrame = performance.now();
    requestAnimationFrame(loop);

    if (!/[?&]debug/.test(location.search)) return;
    window.__ECL = {
      state: state,
      eg: earthGroup, tg: tiltGroup, cam: camera,
      sampleAt: sampleAt, latLonToVec: latLonToVec,
      targetYaw: targetYaw, targetTilt: targetTilt, DEG: DEG,
      renderer: renderer, scene: scene,
      updateLabels: updateLabels, setTime: setTime,
      // advance the simulation by dtSec as if RAF ran (for headless/bg testing)
      step: function (dtSec, steps) {
        steps = steps || 1;
        for (var k = 0; k < steps; k++) {
          if (state.playing) {
            state.min += dtSec * (loaded.path.tMax / PLAY_SECONDS);
            if (state.min >= loaded.path.tMax) { state.min = loaded.path.tMax; setPlaying(false); state.ended = true; }
            setTime(state.min);
          }
          if (state.autoFollow) {
            var s = sampleAt(state.min);
            earthGroup.rotation.y += angleLerp(earthGroup.rotation.y, targetYaw(s.lon), 0.2);
            tiltGroup.rotation.x += (targetTilt(s.lat) - tiltGroup.rotation.x) * 0.2;
            tiltGroup.rotation.y += (0 - tiltGroup.rotation.y) * 0.2;
          }
        }
        updateLabels();
        renderer.render(scene, camera);
        return { min: state.min, egY: earthGroup.rotation.y, tgX: tiltGroup.rotation.x };
      }
    };
  }

  function buildEarth() {
    var tex = loaded.day;
    if ("SRGBColorSpace" in THREE) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1;

    earthUniforms = {
      uDay:    { value: tex },
      uSunDir: { value: new THREE.Vector3(0.25, 0.35, 1).normalize() } // WORLD: light the front
    };

    var geo = new THREE.SphereGeometry(R, 128, 80);
    earthMat = new THREE.ShaderMaterial({
      uniforms: earthUniforms,
      vertexShader:
        "varying vec2 vUv; varying vec3 vWN;" +
        "void main(){ vUv = uv;" +
        "vWN = normalize(mat3(modelMatrix) * normal);" +      // world normal for front-lighting
        "gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
      fragmentShader: [
        "precision highp float;",
        "varying vec2 vUv; varying vec3 vWN;",
        "uniform sampler2D uDay;",
        "uniform vec3 uSunDir;",
        "void main(){",
        "  vec3 col = texture2D(uDay, vUv).rgb;",              // light Natural-Earth map
        "  float sun = dot(vWN, uSunDir);",
        "  float shade = mix(0.72, 1.05, smoothstep(-0.55, 0.45, sun));", // gentle 3D shading, stays light
        "  gl_FragColor = vec4(col * shade, 1.0);",
        "}"
      ].join("\n")
    });
    earthGroup.add(new THREE.Mesh(geo, earthMat));
  }

  function buildAtmosphere() {
    var geo = new THREE.SphereGeometry(R * 1.02, 64, 48);
    var mat = new THREE.ShaderMaterial({
      transparent: true, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(0x2b6bff) } },
      vertexShader:
        "varying vec3 vN; void main(){ vN = normalize(normalMatrix*normal);" +
        "gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
      fragmentShader:
        "varying vec3 vN; uniform vec3 uColor;" +
        "void main(){ float i = pow(0.72 - dot(vN, vec3(0.0,0.0,1.0)), 3.0);" +
        "i = clamp(i,0.0,1.0); gl_FragColor = vec4(uColor, i*0.9);}"
    });
    tiltGroup.add(new THREE.Mesh(geo, mat)); // atmosphere fixed to view, not spun
  }

  function buildStars() {
    var n = 1400, pos = new Float32Array(n * 3);
    var seed = 7;
    function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    for (var i = 0; i < n; i++) {
      var u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = 60 + rnd() * 20;
      var s = Math.sqrt(1 - u * u);
      pos[i * 3] = r * s * Math.cos(a); pos[i * 3 + 1] = r * u; pos[i * 3 + 2] = r * s * Math.sin(a);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    var m = new THREE.PointsMaterial({ color: 0x9fb4d8, size: 0.35, sizeAttenuation: true, transparent: true, opacity: 0.85 });
    scene.add(new THREE.Points(g, m));
  }

  function buildPath(path) {
    var M = 260;

    // Totality band as a SMOOTH ribbon around the centerline (offset by the real
    // half-width), instead of connecting the raw N/S limit points — the raw limits
    // near the pole swing wildly and produce a jagged/zig-zag strip.
    var samp = [];
    for (var k = 0; k < M; k++) {
      var frac = k / (M - 1);
      var s = sampleAt(frac * path.tMax);
      var pc = latLonToVec(s.lat, s.lon, 1);
      var hw = 0.02;
      if (s.n && s.s) {
        var vn = latLonToVec(s.n[0], s.n[1], 1), vs = latLonToVec(s.s[0], s.s[1], 1);
        hw = Math.acos(Math.max(-1, Math.min(1, vn.dot(vs)))) / 2;
      }
      hw = Math.max(0.010, Math.min(hw, 0.05));          // clamp → clean ribbon, no polar blow-up
      // taper thin at the polar start (tight hairpin turn) so the band doesn't kink there
      hw *= 0.16 + 0.84 * Math.min(1, frac / 0.14);
      samp.push({ p: pc, hw: hw });
    }
    var verts = [], idx = [];
    var tan = new THREE.Vector3(), rgt = new THREE.Vector3(), eL = new THREE.Vector3(), eR = new THREE.Vector3();
    for (var k2 = 0; k2 < M; k2++) {
      var p = samp[k2].p, hw2 = samp[k2].hw;
      var a0 = samp[Math.max(0, k2 - 1)].p, b0 = samp[Math.min(M - 1, k2 + 1)].p;
      tan.copy(b0).sub(a0).normalize();                   // tangent along the path
      rgt.copy(p).cross(tan).normalize();                 // perpendicular, along the surface
      eL.copy(p).multiplyScalar(Math.cos(hw2)).addScaledVector(rgt, Math.sin(hw2)).normalize().multiplyScalar(R * 1.004);
      eR.copy(p).multiplyScalar(Math.cos(hw2)).addScaledVector(rgt, -Math.sin(hw2)).normalize().multiplyScalar(R * 1.004);
      verts.push(eL.x, eL.y, eL.z, eR.x, eR.y, eR.z);
    }
    for (var j = 0; j < M - 1; j++) {
      var a = j * 2, b = j * 2 + 1, c = (j + 1) * 2, d = (j + 1) * 2 + 1;
      idx.push(a, b, c, b, d, c);
    }
    var bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    bg.setIndex(idx); bg.computeVertexNormals();
    var bandMat = new THREE.MeshBasicMaterial({           // path of totality (data-based)
      color: 0x2f6bff, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false
    });
    earthGroup.add(new THREE.Mesh(bg, bandMat));

    // centerline as a smooth curve (densified in time)
    var curvePts = [];
    for (var k3 = 0; k3 < M; k3++) {
      var s3 = sampleAt((k3 / (M - 1)) * path.tMax);
      curvePts.push(latLonToVec(s3.lat, s3.lon, R * 1.008));
    }
    pathCurve = new THREE.CatmullRomCurve3(curvePts);
    pathCurve.arcLengthDivisions = 600;

    // full-route centerline — brighter so the path reads even over the blue ocean
    centerDim = new THREE.Mesh(
      new THREE.TubeGeometry(pathCurve, 260, 0.0026, 6, false),
      new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.7, depthWrite: false })
    );
    earthGroup.add(centerDim);

    // comet trail — a fine, bright tube behind the dot, fading from the tail.
    // TubeGeometry spaces rings by ARC-LENGTH, but the dot moves by TIME; remap each
    // ring's uv.x to its TIME parameter so the trail head sits exactly on the dot.
    var T = 340, RS = 8;
    var trailGeo = new THREE.TubeGeometry(pathCurve, T, 0.0021, RS, false);
    var uv = trailGeo.attributes.uv;
    for (var ti = 0; ti <= T; ti++) {
      var tt = pathCurve.getUtoTmapping(ti / T);        // arc-length frac → time frac
      for (var rj = 0; rj <= RS; rj++) uv.setX(ti * (RS + 1) + rj, tt);
    }
    uv.needsUpdate = true;

    var trailMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        uHead: { value: 0 },
        uTrail: { value: 0.34 },               // trail length (fraction of path)
        uColor: { value: new THREE.Color(0x35d5ff) }
      },
      vertexShader:
        "varying float vP; void main(){ vP = uv.x;" +    // vP is now TIME progress
        "gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
      fragmentShader:
        "varying float vP; uniform float uHead, uTrail; uniform vec3 uColor;" +
        "void main(){ float d = uHead - vP;" +
        "if(d < 0.0 || d > uTrail) discard;" +           // nothing ahead of the dot; tail vanishes
        "float a = pow(1.0 - d/uTrail, 0.9);" +          // strong near head, gentle fade to tail
        "gl_FragColor = vec4(uColor, a);}"
    });
    centerBright = new THREE.Mesh(trailGeo, trailMat);
    centerBright.renderOrder = 8;
    earthGroup.add(centerBright);

    // "you-are-here" dot on the centerline (softer glow)
    hereDot = new THREE.Sprite(new THREE.SpriteMaterial({
      map: dotTexture(), transparent: true, depthWrite: false, depthTest: false, opacity: 0.85
    }));
    hereDot.scale.set(0.058, 0.058, 0.058);
    hereDot.renderOrder = 10;
    earthGroup.add(hereDot);
  }

  function dotTexture() {
    var c = document.createElement("canvas"); c.width = c.height = 64;
    var g = c.getContext("2d");
    var grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(210,245,255,0.95)");
    grd.addColorStop(0.4, "rgba(0,208,255,0.75)");
    grd.addColorStop(0.7, "rgba(0,208,255,0.22)");
    grd.addColorStop(1, "rgba(0,208,255,0)");
    g.fillStyle = grd; g.beginPath(); g.arc(32, 32, 32, 0, 7); g.fill();
    return new THREE.CanvasTexture(c);
  }

  function buildMarkers() {
    CITIES.forEach(function (city) {
      var v = latLonToVec(city.lat, city.lon, R * 1.012);
      var o = new THREE.Object3D(); o.position.copy(v); earthGroup.add(o);
      var el = document.createElement("div");
      el.className = "ew-label" + (city.tot ? "" : " partial");
      var txtStyle = city.ty ? ' style="top:' + (city.ty - 6) + 'px"' : '';
      el.innerHTML = '<span class="dot"></span><span class="txt"' + txtStyle + '>' + city.name + '</span>';
      els.labels.appendChild(el);
      markers.push({ obj: o, el: el, city: city });
    });
  }

  // ---------------- interpolation ----------------
  function sampleAt(min) {
    var pts = loaded.path.pts;
    if (min <= pts[0].t) return interp(pts[0], pts[0], 0);
    if (min >= pts[pts.length - 1].t) return interp(pts[pts.length - 1], pts[pts.length - 1], 0);
    for (var i = 0; i < pts.length - 1; i++) {
      if (min >= pts[i].t && min <= pts[i + 1].t) {
        var f = (min - pts[i].t) / (pts[i + 1].t - pts[i].t);
        return interp(pts[i], pts[i + 1], f);
      }
    }
    return interp(pts[0], pts[0], 0);
  }
  function lerp(a, b, f) { return a + (b - a) * f; }
  function interp(p, q, f) {
    return {
      lat: lerp(p.c[0], q.c[0], f),
      lon: lerp(p.c[1], q.c[1], f),
      dur: lerp(p.dur, q.dur, f),
      n: p.n, s: p.s
    };
  }

  // ---------------- time / readout ----------------
  function fmtHM(min, off) {   // off in minutes (0 = UTC, 120 = MESZ)
    var t = START_ABS + min + off, h = Math.floor(t / 60) % 24, m = Math.round(t % 60);
    if (m === 60) { m = 0; h = (h + 1) % 24; }
    return pad(h) + ":" + pad(m);
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function regionFor(min, s) {
    var lat = s.lat;
    if (min < 12) return "Arktis";
    if (lat >= 68) return "Ostgrönland";
    if (lat >= 62 && s.lon > -28 && s.lon < -12) return "Island";
    if (lat >= 47) return "Nordatlantik";
    return "Spanien";
  }

  function setTime(min) {
    state.min = Math.max(0, Math.min(loaded.path.tMax, min));
    var s = sampleAt(state.min);
    els.local.textContent = fmtHM(state.min, 120);   // MESZ (primary)
    els.utc.textContent = fmtHM(state.min, 0);        // UTC (secondary)
    els.place.textContent = regionFor(state.min, s);
    els.meta.textContent = "Totalität dauert maximal " + fmtDur(s.dur);
    var frac = state.min / loaded.path.tMax;
    els.range.value = Math.round(frac * 1000);
    els.fill.style.width = (frac * 100) + "%";
    positionShadow(s);
  }
  function fmtDur(sec) {
    var m = Math.floor(sec / 60), s = Math.round(sec % 60);
    return m + " Min " + pad(s) + " Sek";
  }

  function positionShadow(s) {
    var frac = state.min / loaded.path.tMax;
    // dot + trail head both come from the same curve at the same time param → exact sync
    if (hereDot && pathCurve) hereDot.position.copy(pathCurve.getPoint(frac)).setLength(R * 1.014);
    if (centerBright) centerBright.material.uniforms.uHead.value = frac;
  }

  // ---------------- orientation (follow) ----------------
  function targetYaw(lon) { return (-90 - lon) * DEG; }
  function targetTilt(lat) { return Math.max(-0.2, Math.min(1.2, lat * DEG * 0.62)); }

  function loop(now) {
    state.frames++;
    var dt = Math.min((now - lastFrame) / 1000, 0.05); lastFrame = now;

    if (state.playing) {
      state.min += dt * (loaded.path.tMax / PLAY_SECONDS);
      if (state.min >= loaded.path.tMax) {
        state.min = loaded.path.tMax; setPlaying(false); state.ended = true;
        if (!reduceMotion) {                        // auto-replay 5 s after the end
          clearTimeout(state.restartTimer);
          state.restartTimer = setTimeout(function () {
            if (state.ended) { state.min = 0; state.ended = false; setPlaying(true); }
          }, 5000);
        }
      }
      setTime(state.min);
    }

    if (state.autoFollow) {
      var s = sampleAt(state.min);
      var ease = 0.045;                                    // gentle, cinematic follow
      earthGroup.rotation.y += angleLerp(earthGroup.rotation.y, targetYaw(s.lon), ease);
      tiltGroup.rotation.x += (targetTilt(s.lat) - tiltGroup.rotation.x) * ease;
      tiltGroup.rotation.y += (0 - tiltGroup.rotation.y) * ease;
    }

    updateLabels();
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  function angleLerp(a, b, f) {
    var d = ((b - a) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
    return d * f;
  }

  function updateLabels() {
    var wp = new THREE.Vector3();
    for (var i = 0; i < markers.length; i++) {
      var mk = markers[i];
      mk.obj.getWorldPosition(wp);
      var toCam = camera.position.clone().sub(wp).normalize();
      var nrml = wp.clone().normalize();
      var facing = nrml.dot(toCam);
      raycastTmp.copy(wp).project(camera);
      var x = (raycastTmp.x * 0.5 + 0.5) * renderer.domElement.clientWidth;
      var y = (-raycastTmp.y * 0.5 + 0.5) * renderer.domElement.clientHeight;
      mk.el.style.left = x + "px";       // dot anchored exactly on the coordinate
      mk.el.style.top = y + "px";
      mk.el.style.opacity = facing > 0.15 ? "1" : "0";
    }
  }

  // ---------------- controls ----------------
  function setPlaying(p) {
    if (p && state.ended) { state.min = 0; state.ended = false; }
    state.playing = p;
    els.play.innerHTML = p ? ICON_PAUSE : (state.ended ? ICON_REPLAY : ICON_PLAY);
    els.play.setAttribute("aria-label", p ? "Pause" : "Abspielen");
  }

  function bindControls() {
    // The view follows the eclipse automatically — the user cannot move the globe.
    state.autoFollow = true;

    els.play.innerHTML = ICON_PLAY;
    els.play.addEventListener("click", function () { clearTimeout(state.restartTimer); setPlaying(!state.playing); });

    els.range.addEventListener("input", function () {
      clearTimeout(state.restartTimer);            // user is scrubbing → cancel auto-replay
      setPlaying(false); state.ended = false;
      setTime((els.range.value / 1000) * loaded.path.tMax);
    });
  }

  function onResize() {
    var W = els.widget.clientWidth, H = els.widget.clientHeight;
    camera.aspect = W / H; camera.updateProjectionMatrix();
    renderer.setSize(W, H);
    // zoom the globe out on narrow / portrait screens so the top (Arctic start)
    // isn't hidden behind the title
    var a = W / H;
    var dist = a >= 1.3 ? 2.6 : (a >= 1.0 ? 2.85 : 3.15 + (1.0 - a) * 1.5);
    state.camDist = dist;
    camera.position.z = dist;
  }

  // ---------------- overlay / fallback / webgl ----------------
  function hideOverlay() { els.overlay.classList.add("hidden"); }
  function showFallback() {
    els.spin.style.display = "none";
    els.loadTxt.innerHTML =
      '<div class="ew-fallback"><strong>Sonnenfinsternis am 12. August 2026</strong><br>' +
      'Der Mondschatten zieht über Grönland, Island und Nordspanien. ' +
      'Ihr Browser unterstützt keine 3D-Darstellung (WebGL).</div>';
    els.overlay.classList.remove("hidden");
  }
  function hasWebGL() {
    try { var c = document.createElement("canvas");
      return !!(window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl")));
    } catch (e) { return false; }
  }

  function fetchJSON(url, cb) {
    try {
      var x = new XMLHttpRequest(); x.open("GET", url, true);
      x.onreadystatechange = function () {
        if (x.readyState === 4) {
          if (x.status >= 200 && x.status < 300 || x.status === 0 && x.responseText) {
            try { cb(null, JSON.parse(x.responseText)); } catch (e) { cb(e); }
          } else cb(new Error("HTTP " + x.status));
        }
      };
      x.send();
    } catch (e) { cb(e); }
  }
})();

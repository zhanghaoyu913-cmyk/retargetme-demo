// Zero-dependency WebGL Interactive CAD Viewer (Z-up CAD convention)
(function () {
  "use strict";

  function mat4Identity() {
    return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
  }
  function mat4Mul(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }
  function mat4Translate(x, y, z) {
    const m = mat4Identity();
    m[12] = x; m[13] = y; m[14] = z;
    return m;
  }
  function mat4Perspective(fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad / 2);
    const nf = 1.0 / (near - far);
    const out = new Float32Array(16);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
    return out;
  }
  function mat4Ortho(l, r, b, t, n, f) {
    const out = new Float32Array(16);
    out[0] = 2 / (r - l);
    out[5] = 2 / (t - b);
    out[10] = -2 / (f - n);
    out[12] = -(r + l) / (r - l);
    out[13] = -(t + b) / (t - b);
    out[14] = -(f + n) / (f - n);
    out[15] = 1;
    return out;
  }
  function vecSub(a, b) { return [a[0]-b[0], a[1]-b[1], a[2]-b[2]]; }
  function vecCross(a, b) {
    return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  }
  function vecDot(a, b) { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]; }
  function vecNorm(a) {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0]/l, a[1]/l, a[2]/l];
  }
  function mat4LookAt(eye, target, up) {
    const z = vecNorm(vecSub(eye, target));
    const x = vecNorm(vecCross(up, z));
    const y = vecCross(z, x);
    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -vecDot(x, eye), -vecDot(y, eye), -vecDot(z, eye), 1
    ]);
  }

  const VS_SOLID = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    uniform mat4 uMVP;
    uniform mat4 uModel;
    varying vec3 vNorm;
    varying vec3 vWorldPos;
    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      vNorm = mat3(uModel) * aNorm;
      gl_Position = uMVP * vec4(aPos, 1.0);
    }
  `;
  const FS_SOLID = `
    precision mediump float;
    varying vec3 vNorm;
    varying vec3 vWorldPos;
    uniform vec3 uColor;
    uniform float uAlpha;
    uniform vec3 uCamPos;
    void main() {
      vec3 n = normalize(vNorm);
      if (!gl_FrontFacing) n = -n;
      vec3 v = normalize(uCamPos - vWorldPos);
      vec3 l1 = normalize(vec3(0.55, -0.75, 0.90));
      vec3 l2 = normalize(vec3(-0.70, 0.45, 0.35));
      float d1 = max(dot(n, l1), 0.0);
      float d2 = max(dot(n, l2), 0.0);
      float hemi = 0.5 + 0.5 * n.z;
      vec3 h1 = normalize(l1 + v);
      float spec = pow(max(dot(n, h1), 0.0), 42.0) * 0.24;
      vec3 ambient = mix(vec3(0.24, 0.27, 0.32), vec3(0.42, 0.45, 0.50), hemi);
      vec3 lit = uColor * (ambient + d1 * 0.62 + d2 * 0.24) + vec3(spec);
      gl_FragColor = vec4(lit, uAlpha);
    }
  `;
  const VS_LINE = `
    attribute vec3 aPos;
    uniform mat4 uMVP;
    void main() {
      gl_Position = uMVP * vec4(aPos, 1.0);
    }
  `;
  const FS_LINE = `
    precision mediump float;
    uniform vec4 uLineColor;
    void main() {
      gl_FragColor = uLineColor;
    }
  `;

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s));
    }
    return s;
  }
  function createProgram(gl, vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(p));
    }
    return p;
  }

  class CadViewer {
    constructor(container, modelKey, options) {
      this.container = container;
      this.options = options || {};
      this.modelKey = modelKey;
      this.model = window.CAD_MESHES[modelKey];
      this.yaw = -Math.PI / 4;
      this.pitch = 0.52;
      this.ortho = false;
      this.shadeMode = "solid"; // solid | xray | wire
      this.autoSpin = false;
      this.showGrid = true;
      this.explode = 0.0;
      this.pan = [0, 0, 0];
      this.partVisible = [];
      this.animTarget = null;
      this.destroyed = false;

      this._buildDOM();
      this._initGL();
      this.loadModel(modelKey);
      this._bindEvents();
      this._loop();
    }

    _buildDOM() {
      this.container.innerHTML = "";
      this.container.classList.add("cad3d-shell");

      const bar = document.createElement("div");
      bar.className = "cad3d-toolbar";

      const modelSelectWrap = document.createElement("div");
      modelSelectWrap.className = "cad3d-group";
      if (this.options.choices && this.options.choices.length > 1) {
        this.options.choices.forEach(ch => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "cad3d-btn" + (ch.key === this.modelKey ? " active" : "");
          b.textContent = ch.label;
          b.dataset.modelChoice = ch.key;
          b.addEventListener("click", () => {
            modelSelectWrap.querySelectorAll("[data-model-choice]").forEach(x => x.classList.remove("active"));
            b.classList.add("active");
            this.loadModel(ch.key);
          });
          modelSelectWrap.appendChild(b);
        });
        bar.appendChild(modelSelectWrap);
      }

      const views = [
        { id: "iso", label: "等轴测", yaw: -Math.PI / 4, pitch: 0.52, ortho: false },
        { id: "front", label: "正视 (-Y)", yaw: -Math.PI / 2, pitch: 0.0, ortho: true },
        { id: "side", label: "侧视 (+X)", yaw: 0.0, pitch: 0.0, ortho: true },
        { id: "top", label: "俯视 (+Z)", yaw: -Math.PI / 2, pitch: Math.PI / 2 - 0.002, ortho: true },
        { id: "bottom", label: "仰视 (-Z)", yaw: -Math.PI / 2, pitch: -Math.PI / 2 + 0.002, ortho: true },
      ];
      const viewGroup = document.createElement("div");
      viewGroup.className = "cad3d-group";
      views.forEach(v => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "cad3d-btn";
        b.textContent = v.label;
        b.addEventListener("click", () => {
          this.ortho = v.ortho;
          this._syncProjBtn();
          this._animateTo(v.yaw, v.pitch, [0, 0, 0], this.defaultDist);
        });
        viewGroup.appendChild(b);
      });
      bar.appendChild(viewGroup);

      const modeGroup = document.createElement("div");
      modeGroup.className = "cad3d-group";

      this.projBtn = document.createElement("button");
      this.projBtn.type = "button";
      this.projBtn.className = "cad3d-btn";
      this.projBtn.textContent = "透视";
      this.projBtn.addEventListener("click", () => {
        this.ortho = !this.ortho;
        this._syncProjBtn();
      });
      modeGroup.appendChild(this.projBtn);

      this.shadeBtn = document.createElement("button");
      this.shadeBtn.type = "button";
      this.shadeBtn.className = "cad3d-btn";
      this.shadeBtn.textContent = "实体+棱边";
      this.shadeBtn.addEventListener("click", () => {
        const order = ["solid", "xray", "wire"];
        const labels = { solid: "实体+棱边", xray: "半透明 X-Ray", wire: "纯线框" };
        this.shadeMode = order[(order.indexOf(this.shadeMode) + 1) % order.length];
        this.shadeBtn.textContent = labels[this.shadeMode];
        this.shadeBtn.classList.toggle("active", this.shadeMode !== "solid");
      });
      modeGroup.appendChild(this.shadeBtn);

      this.spinBtn = document.createElement("button");
      this.spinBtn.type = "button";
      this.spinBtn.className = "cad3d-btn";
      this.spinBtn.textContent = "自动旋转";
      this.spinBtn.addEventListener("click", () => {
        this.autoSpin = !this.autoSpin;
        this.spinBtn.classList.toggle("active", this.autoSpin);
      });
      modeGroup.appendChild(this.spinBtn);

      this.gridBtn = document.createElement("button");
      this.gridBtn.type = "button";
      this.gridBtn.className = "cad3d-btn active";
      this.gridBtn.textContent = "网格";
      this.gridBtn.addEventListener("click", () => {
        this.showGrid = !this.showGrid;
        this.gridBtn.classList.toggle("active", this.showGrid);
      });
      modeGroup.appendChild(this.gridBtn);

      bar.appendChild(modeGroup);
      this.container.appendChild(bar);

      const stageWrap = document.createElement("div");
      stageWrap.className = "cad3d-body";

      const vp = document.createElement("div");
      vp.className = "cad3d-viewport";

      this.canvas = document.createElement("canvas");
      this.canvas.className = "cad3d-canvas";
      vp.appendChild(this.canvas);

      this.gizmoCanvas = document.createElement("canvas");
      this.gizmoCanvas.className = "cad3d-gizmo";
      this.gizmoCanvas.width = 88;
      this.gizmoCanvas.height = 88;
      vp.appendChild(this.gizmoCanvas);

      this.hud = document.createElement("div");
      this.hud.className = "cad3d-hud";
      vp.appendChild(this.hud);

      const hint = document.createElement("div");
      hint.className = "cad3d-hint";
      hint.textContent = "左键拖动旋转 · 滚轮缩放 · 右键/Shift拖动平移 · 双击复位";
      vp.appendChild(hint);

      stageWrap.appendChild(vp);

      this.sidePanel = document.createElement("div");
      this.sidePanel.className = "cad3d-sidebar";
      stageWrap.appendChild(this.sidePanel);

      this.container.appendChild(stageWrap);
      this._syncProjBtn();
    }

    _syncProjBtn() {
      this.projBtn.textContent = this.ortho ? "正交投影" : "透视投影";
      this.projBtn.classList.toggle("active", this.ortho);
    }

    _initGL() {
      const gl = this.canvas.getContext("webgl", { antialias: true, alpha: true, preserveDrawingBuffer: true });
      if (!gl) {
        this.hud.textContent = "WebGL 不可用";
        return;
      }
      this.gl = gl;
      this.progSolid = createProgram(gl, VS_SOLID, FS_SOLID);
      this.progLine = createProgram(gl, VS_LINE, FS_LINE);

      this.locSolid = {
        aPos: gl.getAttribLocation(this.progSolid, "aPos"),
        aNorm: gl.getAttribLocation(this.progSolid, "aNorm"),
        uMVP: gl.getUniformLocation(this.progSolid, "uMVP"),
        uModel: gl.getUniformLocation(this.progSolid, "uModel"),
        uColor: gl.getUniformLocation(this.progSolid, "uColor"),
        uAlpha: gl.getUniformLocation(this.progSolid, "uAlpha"),
        uCamPos: gl.getUniformLocation(this.progSolid, "uCamPos"),
      };
      this.locLine = {
        aPos: gl.getAttribLocation(this.progLine, "aPos"),
        uMVP: gl.getUniformLocation(this.progLine, "uMVP"),
        uLineColor: gl.getUniformLocation(this.progLine, "uLineColor"),
      };
    }

    loadModel(modelKey) {
      const gl = this.gl;
      this.modelKey = modelKey;
      this.model = window.CAD_MESHES[modelKey];
      const bb = this.model.bbox;
      this.center = [
        (bb.min[0] + bb.max[0]) * 0.5,
        (bb.min[1] + bb.max[1]) * 0.5,
        (bb.min[2] + bb.max[2]) * 0.5,
      ];
      this.radius = Math.max(10, Math.hypot(bb.size[0], bb.size[1], bb.size[2]) * 0.55);
      this.defaultDist = this.radius * 3.0;
      this.dist = this.defaultDist;
      this.pan = [0, 0, 0];
      this.yaw = -Math.PI / 4;
      this.pitch = 0.50;
      this.explode = 0.0;
      this.partVisible = this.model.parts.map(() => true);

      // Build GPU buffers per part
      this.gpuParts = [];
      if (gl) {
        this.model.parts.forEach(p => {
          const posArr = new Float32Array(p.positions);
          const normArr = new Float32Array(p.normals);
          const edgeArr = new Float32Array(p.edges);

          // Part centroid for exploded view offset
          let cx = 0, cy = 0, cz = 0;
          const nv = posArr.length / 3;
          for (let i = 0; i < posArr.length; i += 3) {
            cx += posArr[i]; cy += posArr[i+1]; cz += posArr[i+2];
          }
          cx /= nv; cy /= nv; cz /= nv;
          const dir = vecSub([cx, cy, cz], this.center);
          const dl = Math.hypot(dir[0], dir[1], dir[2]);
          const explodeVec = dl > 1e-3 ? [dir[0]/dl, dir[1]/dl, dir[2]/dl] : [0, 0, 1];

          const posBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
          gl.bufferData(gl.ARRAY_BUFFER, posArr, gl.STATIC_DRAW);

          const normBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
          gl.bufferData(gl.ARRAY_BUFFER, normArr, gl.STATIC_DRAW);

          const edgeBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, edgeBuf);
          gl.bufferData(gl.ARRAY_BUFFER, edgeArr, gl.STATIC_DRAW);

          this.gpuParts.push({
            meta: p,
            posBuf, normBuf, edgeBuf,
            vertCount: nv,
            edgeVertCount: edgeArr.length / 3,
            explodeVec,
          });
        });

        // Build mm floor grid buffer
        const span = Math.ceil(this.radius * 2.2 / 10) * 10;
        const step = span > 140 ? 20 : 10;
        const z0 = bb.min[2];
        const gridVerts = [];
        for (let g = -span; g <= span; g += step) {
          gridVerts.push(this.center[0] + g, this.center[1] - span, z0,
                         this.center[0] + g, this.center[1] + span, z0);
          gridVerts.push(this.center[0] - span, this.center[1] + g, z0,
                         this.center[0] + span, this.center[1] + g, z0);
        }
        this.gridBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.gridBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(gridVerts), gl.STATIC_DRAW);
        this.gridVertCount = gridVerts.length / 3;
        this.gridStep = step;
      }

      this._renderSidebar();
      this._updateHud();
    }

    _renderSidebar() {
      const m = this.model;
      const bb = m.bbox.size;
      const totalTris = m.parts.reduce((s, p) => s + p.triCount, 0);
      this.sidePanel.innerHTML = "";

      const title = document.createElement("div");
      title.className = "cad3d-side-title";
      title.textContent = "零件结构树 & 剖视控制";
      this.sidePanel.appendChild(title);

      const dims = document.createElement("div");
      dims.className = "cad3d-dims";
      dims.innerHTML = `
        <div><span>X 宽</span><strong>${bb[0].toFixed(1)} mm</strong></div>
        <div><span>Y 深</span><strong>${bb[1].toFixed(1)} mm</strong></div>
        <div><span>Z 高</span><strong>${bb[2].toFixed(1)} mm</strong></div>
        <div><span>三角面</span><strong>${totalTris}</strong></div>
      `;
      this.sidePanel.appendChild(dims);

      if (m.parts.length > 1) {
        const expWrap = document.createElement("div");
        expWrap.className = "cad3d-explode";
        expWrap.innerHTML = `<div class="cad3d-explode-head"><span>爆炸装配展开</span><strong id="exp-val">0%</strong></div>`;
        const slider = document.createElement("input");
        slider.type = "range";
        slider.min = "0";
        slider.max = "100";
        slider.value = "0";
        slider.addEventListener("input", () => {
          this.explode = Number(slider.value) / 100.0;
          expWrap.querySelector("#exp-val").textContent = slider.value + "%";
        });
        expWrap.appendChild(slider);
        this.sidePanel.appendChild(expWrap);
      }

      const list = document.createElement("div");
      list.className = "cad3d-part-list";
      m.parts.forEach((p, idx) => {
        const row = document.createElement("label");
        row.className = "cad3d-part-row";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = true;
        cb.addEventListener("change", () => {
          this.partVisible[idx] = cb.checked;
        });
        const sw = document.createElement("span");
        sw.className = "cad3d-swatch";
        sw.style.background = `rgb(${Math.round(p.color[0]*255)}, ${Math.round(p.color[1]*255)}, ${Math.round(p.color[2]*255)})`;
        const nm = document.createElement("span");
        nm.className = "cad3d-part-name";
        nm.textContent = p.name;
        row.appendChild(cb);
        row.appendChild(sw);
        row.appendChild(nm);
        list.appendChild(row);
      });
      this.sidePanel.appendChild(list);
    }

    _updateHud() {
      const bb = this.model.bbox.size;
      this.hud.innerHTML = `<strong>${this.model.title}</strong><br/>包络: ${bb[0].toFixed(1)} × ${bb[1].toFixed(1)} × ${bb[2].toFixed(1)} mm · 网格间距 ${this.gridStep || 10} mm`;
    }

    _animateTo(yaw, pitch, pan, dist) {
      this.animTarget = {
        startYaw: this.yaw, startPitch: this.pitch,
        startPan: [...this.pan], startDist: this.dist,
        yaw, pitch, pan, dist,
        t0: performance.now(), dur: 260
      };
    }

    _bindEvents() {
      let dragging = false;
      let mode = "orbit";
      let lx = 0, ly = 0;

      this.canvas.addEventListener("contextmenu", e => e.preventDefault());
      this.canvas.addEventListener("pointerdown", e => {
        dragging = true;
        this.animTarget = null;
        mode = (e.button === 2 || e.shiftKey) ? "pan" : "orbit";
        lx = e.clientX; ly = e.clientY;
        this.canvas.setPointerCapture(e.pointerId);
      });
      this.canvas.addEventListener("pointermove", e => {
        if (!dragging) return;
        const dx = e.clientX - lx;
        const dy = e.clientY - ly;
        lx = e.clientX; ly = e.clientY;
        if (mode === "orbit") {
          this.yaw -= dx * 0.0085;
          this.pitch = Math.max(-Math.PI/2 + 0.01, Math.min(Math.PI/2 - 0.01, this.pitch + dy * 0.0085));
        } else {
          const scale = this.dist * 0.0016;
          const rx = -Math.sin(this.yaw), ry = Math.cos(this.yaw);
          const ux = -Math.cos(this.yaw) * Math.sin(this.pitch);
          const uy = -Math.sin(this.yaw) * Math.sin(this.pitch);
          const uz = Math.cos(this.pitch);
          this.pan[0] += (-dx * rx + dy * ux) * scale;
          this.pan[1] += (-dx * ry + dy * uy) * scale;
          this.pan[2] += (dy * uz) * scale;
        }
      });
      this.canvas.addEventListener("pointerup", e => {
        dragging = false;
        try { this.canvas.releasePointerCapture(e.pointerId); } catch (_) {}
      });
      this.canvas.addEventListener("wheel", e => {
        e.preventDefault();
        this.animTarget = null;
        const factor = Math.exp(e.deltaY * 0.0012);
        this.dist = Math.max(this.radius * 0.7, Math.min(this.radius * 12.0, this.dist * factor));
      }, { passive: false });
      this.canvas.addEventListener("dblclick", () => {
        this.ortho = false;
        this._syncProjBtn();
        this._animateTo(-Math.PI / 4, 0.50, [0, 0, 0], this.defaultDist);
      });
    }

    _drawGizmo() {
      const ctx = this.gizmoCanvas.getContext("2d");
      const w = this.gizmoCanvas.width, h = this.gizmoCanvas.height;
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2, len = 28;
      // Camera basis matching mat4LookAt
      const eye = [
        Math.cos(this.pitch) * Math.cos(this.yaw),
        Math.cos(this.pitch) * Math.sin(this.yaw),
        Math.sin(this.pitch)
      ];
      const z = vecNorm(eye);
      const x = vecNorm(vecCross([0, 0, 1], z));
      const y = vecCross(z, x);

      const axes = [
        { v: [1, 0, 0], label: "X", col: "#ef4444" },
        { v: [0, 1, 0], label: "Y", col: "#22c55e" },
        { v: [0, 0, 1], label: "Z", col: "#3b82f6" },
      ].map(a => ({
        ...a,
        sx: vecDot(a.v, x),
        sy: vecDot(a.v, y),
        sz: vecDot(a.v, z),
      })).sort((a, b) => a.sz - b.sz);

      ctx.beginPath();
      ctx.arc(cx, cy, 38, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.82)";
      ctx.fill();
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.stroke();

      axes.forEach(a => {
        const ex = cx + a.sx * len;
        const ey = cy - a.sy * len;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ex, ey);
        ctx.strokeStyle = a.col;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = a.col;
        ctx.fill();

        ctx.font = "bold 11px ui-monospace, monospace";
        ctx.fillStyle = a.col;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(a.label, cx + a.sx * (len + 9), cy - a.sy * (len + 9));
      });
    }

    _render() {
      const gl = this.gl;
      if (!gl) return;
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.round(rect.width * dpr);
      const ch = Math.round(rect.height * dpr);
      if (this.canvas.width !== cw || this.canvas.height !== ch) {
        this.canvas.width = cw;
        this.canvas.height = ch;
      }

      if (this.animTarget) {
        const u = Math.min(1, (performance.now() - this.animTarget.t0) / this.animTarget.dur);
        const e = 1 - Math.pow(1 - u, 3);
        this.yaw = this.animTarget.startYaw + (this.animTarget.yaw - this.animTarget.startYaw) * e;
        this.pitch = this.animTarget.startPitch + (this.animTarget.pitch - this.animTarget.startPitch) * e;
        this.dist = this.animTarget.startDist + (this.animTarget.dist - this.animTarget.startDist) * e;
        for (let i = 0; i < 3; i++) {
          this.pan[i] = this.animTarget.startPan[i] + (this.animTarget.pan[i] - this.animTarget.startPan[i]) * e;
        }
        if (u >= 1) this.animTarget = null;
      } else if (this.autoSpin) {
        this.yaw += 0.008;
      }

      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);

      const target = [
        this.center[0] + this.pan[0],
        this.center[1] + this.pan[1],
        this.center[2] + this.pan[2],
      ];
      const eye = [
        target[0] + this.dist * Math.cos(this.pitch) * Math.cos(this.yaw),
        target[1] + this.dist * Math.cos(this.pitch) * Math.sin(this.yaw),
        target[2] + this.dist * Math.sin(this.pitch),
      ];
      const view = mat4LookAt(eye, target, [0, 0, 1]);
      const aspect = cw / ch;
      let proj;
      if (this.ortho) {
        const halfH = this.dist * 0.34;
        const halfW = halfH * aspect;
        proj = mat4Ortho(-halfW, halfW, -halfH, halfH, -this.radius * 20, this.radius * 20);
      } else {
        proj = mat4Perspective(Math.PI / 5, aspect, Math.max(0.5, this.radius * 0.02), this.radius * 30);
      }
      const vp = mat4Mul(proj, view);

      // Floor grid
      if (this.showGrid && this.gridBuf) {
        gl.useProgram(this.progLine);
        gl.uniformMatrix4fv(this.locLine.uMVP, false, vp);
        gl.uniform4f(this.locLine.uLineColor, 0.78, 0.83, 0.89, 0.75);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.gridBuf);
        gl.enableVertexAttribArray(this.locLine.aPos);
        gl.vertexAttribPointer(this.locLine.aPos, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.LINES, 0, this.gridVertCount);
      }

      const expScale = this.explode * this.radius * 0.55;

      // Solid pass
      if (this.shadeMode !== "wire") {
        gl.useProgram(this.progSolid);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1.0, 1.0);
        if (this.shadeMode === "xray") {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
        } else {
          gl.disable(gl.BLEND);
          gl.depthMask(true);
        }
        gl.uniform3f(this.locSolid.uCamPos, eye[0], eye[1], eye[2]);
        const alpha = this.shadeMode === "xray" ? 0.38 : 1.0;

        this.gpuParts.forEach((gp, idx) => {
          if (!this.partVisible[idx]) return;
          const off = gp.meta.role === "sprung" ? expScale : 0;
          const modelMat = mat4Translate(gp.explodeVec[0]*off, gp.explodeVec[1]*off, gp.explodeVec[2]*off);
          const mvp = mat4Mul(vp, modelMat);

          gl.uniformMatrix4fv(this.locSolid.uMVP, false, mvp);
          gl.uniformMatrix4fv(this.locSolid.uModel, false, modelMat);
          gl.uniform3f(this.locSolid.uColor, gp.meta.color[0], gp.meta.color[1], gp.meta.color[2]);
          gl.uniform1f(this.locSolid.uAlpha, alpha);

          gl.bindBuffer(gl.ARRAY_BUFFER, gp.posBuf);
          gl.enableVertexAttribArray(this.locSolid.aPos);
          gl.vertexAttribPointer(this.locSolid.aPos, 3, gl.FLOAT, false, 0, 0);

          gl.bindBuffer(gl.ARRAY_BUFFER, gp.normBuf);
          gl.enableVertexAttribArray(this.locSolid.aNorm);
          gl.vertexAttribPointer(this.locSolid.aNorm, 3, gl.FLOAT, false, 0, 0);

          gl.drawArrays(gl.TRIANGLES, 0, gp.vertCount);
        });
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.disable(gl.POLYGON_OFFSET_FILL);
      }

      // Feature edge pass (sharp CAD lines)
      gl.useProgram(this.progLine);
      this.gpuParts.forEach((gp, idx) => {
        if (!this.partVisible[idx] || gp.edgeVertCount === 0) return;
        const off = gp.meta.role === "sprung" ? expScale : 0;
        const modelMat = mat4Translate(gp.explodeVec[0]*off, gp.explodeVec[1]*off, gp.explodeVec[2]*off);
        const mvp = mat4Mul(vp, modelMat);
        gl.uniformMatrix4fv(this.locLine.uMVP, false, mvp);
        if (this.shadeMode === "wire") {
          gl.uniform4f(this.locLine.uLineColor, gp.meta.color[0]*0.75, gp.meta.color[1]*0.75, gp.meta.color[2]*0.75, 1.0);
        } else {
          gl.uniform4f(this.locLine.uLineColor, 0.12, 0.16, 0.24, 0.85);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, gp.edgeBuf);
        gl.enableVertexAttribArray(this.locLine.aPos);
        gl.vertexAttribPointer(this.locLine.aPos, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.LINES, 0, gp.edgeVertCount);
      });

      this._drawGizmo();
    }

    _loop() {
      if (this.destroyed) return;
      this._render();
      requestAnimationFrame(() => this._loop());
    }
  }

  window.CadViewer = CadViewer;
})();

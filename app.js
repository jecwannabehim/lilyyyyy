(() => {
  "use strict";

  window.addEventListener("DOMContentLoaded", () => {
    try {
      initExperience();
    } catch (err) {
      console.error(err);
      document.body.innerHTML =
        '<div class="error-box">Gagal memuat WebGL: ' +
        String(err && err.message ? err.message : err) +
        "</div>";
    }
  });

  function initExperience() {
    const canvas = document.getElementById("glcanvas");
    const gl = canvas.getContext("webgl", {
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });

    if (!gl) {
      throw new Error("Browser atau perangkat ini tidak mendukung WebGL.");
    }

    // =========================================================================
    // 1. UTILITAS MATEMATIKA & PRNG DETERMINISTIK
    // =========================================================================
    let seed = 884219;
    function resetSeed(val = 884219) {
      seed = val >>> 0;
    }
    function rand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    function randRange(min, max) {
      return min + (max - min) * rand();
    }
    function clamp(x, lo, hi) {
      return Math.max(lo, Math.min(hi, x));
    }
    function lerp(a, b, t) {
      return a + (b - a) * t;
    }
    function lerp3(c1, c2, t) {
      return [
        lerp(c1[0], c2[0], t),
        lerp(c1[1], c2[1], t),
        lerp(c1[2], c2[2], t)
      ];
    }
    function smoothstep(edge0, edge1, x) {
      const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
      return t * t * (3 - 2 * t);
    }
    function easeInOutCubic(t) {
      const x = clamp(t, 0, 1);
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    }
    function easeOutCubic(t) {
      const x = clamp(t, 0, 1);
      return 1 - Math.pow(1 - x, 3);
    }
    function easeInQuad(t) {
      const x = clamp(t, 0, 1);
      return x * x;
    }

    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
    function norm(a) {
      const len = Math.hypot(a[0], a[1], a[2]) || 1e-8;
      return [a[0] / len, a[1] / len, a[2] / len];
    }
    function makeBasis(axis) {
      const z = norm(axis);
      const ref = Math.abs(z[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0];
      const x = norm(cross(ref, z));
      const y = norm(cross(z, x));
      return { x, y, z };
    }
    function cubicBezier(p0, p1, p2, p3, t) {
      const it = 1 - t;
      const b0 = it * it * it;
      const b1 = 3 * it * it * t;
      const b2 = 3 * it * t * t;
      const b3 = t * t * t;
      return [
        b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0],
        b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1],
        b0 * p0[2] + b1 * p1[2] + b2 * p2[2] + b3 * p3[2]
      ];
    }

    // =========================================================================
    // 2. PEMBUATAN TEKSTUR ATLAS ASCII (TANPA CDN EKSTERNAL)
    // =========================================================================
    const LILY_GLYPHS = [".", ":", "-", "~", "+", "*", "=", "v", "x", "o", "%", "#", "&", "@", "|", "/"];
    const COSMIC_GLYPHS = [".", ":", "-", "~", "+", "*", "=", "x", "o", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

    function createGlyphAtlasTexture(glyphs, fontPx, shadowBlurPx, glowAlpha) {
      const cellSize = 64;
      const count = glyphs.length;
      const atlas = document.createElement("canvas");
      atlas.width = cellSize * count;
      atlas.height = cellSize;
      const ctx = atlas.getContext("2d");

      ctx.clearRect(0, 0, atlas.width, atlas.height);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `700 ${fontPx}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Courier New", monospace`;

      for (let i = 0; i < count; i++) {
        const cx = i * cellSize + cellSize * 0.5;
        const cy = cellSize * 0.53;
        const ch = glyphs[i];

        ctx.save();
        ctx.shadowColor = "rgba(255, 255, 255, 0.95)";
        ctx.shadowBlur = shadowBlurPx;
        ctx.fillStyle = `rgba(255, 255, 255, ${glowAlpha})`;
        ctx.fillText(ch, cx, cy);
        ctx.restore();

        ctx.fillStyle = "rgba(255, 255, 255, 1.0)";
        ctx.fillText(ch, cx, cy);
      }

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    }

    const lilyAtlasTex = createGlyphAtlasTexture(LILY_GLYPHS, 44, 11, 0.42);
    const cosmicAtlasTex = createGlyphAtlasTexture(COSMIC_GLYPHS, 44, 10, 0.38);

    // =========================================================================
    // 3. GENERATOR SCENE 1: PINK ORIENTAL LILY ASCII + BENANG HORIZONTAL (CONN)
    // =========================================================================
    function buildLilyGeometry() {
      resetSeed(884219);

      const asciiPos = [];
      const asciiCol = [];
      const asciiSize = [];
      const asciiGlyph = [];
      const asciiPhase = [];
      const asciiGlow = [];
      const asciiScatter = [];

      const haloPos = [];
      const haloCol = [];
      const haloPhase = [];

      const connPos = [];
      const connCol = [];
      const connPhase = [];

      const surfSamples = [];

      function pushAscii(pos, col, size, glyphIdx, phase, glowWeight = 0.85) {
        asciiPos.push(pos[0], pos[1], pos[2]);
        asciiCol.push(col[0], col[1], col[2]);
        asciiSize.push(size);
        asciiGlyph.push(glyphIdx);
        asciiPhase.push(phase);
        asciiGlow.push(glowWeight);

        const radialDir = norm([
          pos[0] + randRange(-0.28, 0.28),
          pos[1] * 0.45 + randRange(-0.35, 0.35),
          pos[2] + randRange(-0.45, 0.45)
        ]);
        const speed = randRange(0.75, 2.35);
        asciiScatter.push(radialDir[0] * speed, radialDir[1] * speed, radialDir[2] * speed);
      }

      function pushLine(arrPos, arrCol, arrPhase, p1, p2, c1, c2, phase) {
        arrPos.push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
        arrCol.push(c1[0], c1[1], c1[2], c1[3], c2[0], c2[1], c2[2], c2[3]);
        arrPhase.push(phase, phase);
      }

      function addAsciiTube(curveFn, radiusFn, rings, around, colFn, glyphFn, sizeRange, phaseBase, phaseSpan) {
        const centers = [];
        const tangents = [];
        for (let i = 0; i <= rings; i++) {
          centers.push(curveFn(i / rings));
        }
        for (let i = 0; i <= rings; i++) {
          const p0 = centers[Math.max(0, i - 1)];
          const p1 = centers[Math.min(rings, i + 1)];
          tangents.push(norm(sub(p1, p0)));
        }

        const t0 = tangents[0];
        const ref = Math.abs(t0[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        let nPrev = norm(cross(ref, t0));

        for (let i = 0; i <= rings; i++) {
          const u = i / rings;
          const ti = tangents[i];
          const proj = sub(nPrev, scale(ti, dot(nPrev, ti)));
          const N = Math.hypot(proj[0], proj[1], proj[2]) > 1e-6 ? norm(proj) : nPrev;
          const B = norm(cross(ti, N));
          nPrev = N;

          const c = centers[i];
          const r = radiusFn(u);

          for (let j = 0; j < around; j++) {
            const jitterAng = (j + randRange(-0.22, 0.22)) * ((Math.PI * 2) / around);
            const outDir = norm(add(scale(N, Math.cos(jitterAng)), scale(B, Math.sin(jitterAng))));
            const pos = add(c, scale(outDir, r));

            const shade = 0.62 + 0.38 * clamp(outDir[0] * 0.45 + outDir[2] * 0.85 + 0.25, 0, 1);
            const baseCol = colFn(u, jitterAng);
            const col = [baseCol[0] * shade, baseCol[1] * shade, baseCol[2] * shade];
            const glyph = glyphFn(u, shade);

            pushAscii(
              pos,
              col,
              randRange(sizeRange[0], sizeRange[1]),
              glyph,
              phaseBase + u * phaseSpan,
              0.55
            );
          }
        }
      }

      function addAsciiLeaf(base, dir, length, width, arch = 0.24, phaseOffset = 0.12, phaseSpan = 0.13) {
        const basis = makeBasis(dir);
        const rows = 24;

        for (let i = 1; i <= rows; i++) {
          const u = clamp((i + randRange(-0.18, 0.18)) / rows, 0.02, 0.99);
          const taper = Math.sin(Math.pow(u, 0.72) * Math.PI);
          const halfW = taper * width * 0.5;
          const cols = Math.max(3, Math.round(taper * 9));

          for (let j = 0; j < cols; j++) {
            const vf = cols === 1 ? 0.5 : j / (cols - 1);
            const v = clamp(vf * 2 - 1 + randRange(-0.08, 0.08), -1, 1);
            const absV = Math.abs(v);

            const lx = v * halfW;
            const lz = u * length;
            const ly =
              Math.sin(u * Math.PI) * arch * length -
              Math.pow(u, 2.2) * arch * 0.75 * length -
              (1 - v * v) * 0.018;

            let p = add(base, scale(basis.z, lz));
            p = add(p, scale(basis.x, lx));
            p = add(p, scale(basis.y, ly));

            const midrib = Math.exp(-absV * 12.0);
            const baseCol = lerp3([0.14, 0.42, 0.17], [0.34, 0.68, 0.26], u * 0.7 + midrib * 0.45);
            const glyph = midrib > 0.45 ? 6 : absV > 0.78 ? 1 : (rand() < 0.5 ? 2 : 4);

            pushAscii(p, baseCol, randRange(2.1, 2.9), glyph, phaseOffset + u * phaseSpan, 0.50);

            if (absV > 0.85 && rand() < 0.35) {
              const outDir = norm(add(scale(basis.x, Math.sign(v || 1)), scale(basis.y, randRange(-0.1, 0.25))));
              const tip = add(p, scale(outDir, randRange(0.018, 0.042)));
              pushLine(
                haloPos, haloCol, haloPhase,
                p, tip,
                [0.52, 0.84, 0.52, 0.20],
                [0.52, 0.84, 0.52, 0.0],
                phaseOffset + u * phaseSpan
              );
            }
          }
        }
      }

      function addAsciiBud(center, axis, L = 0.56, phaseOffset = 0.40, phaseSpan = 0.13) {
        const basis = makeBasis(axis);
        const rows = 26;

        for (let i = 1; i < rows; i++) {
          const u = i / rows;
          const profile = Math.sin(Math.pow(u, 0.72) * Math.PI);
          const around = Math.max(7, Math.round(profile * 22));

          for (let j = 0; j < around; j++) {
            const theta = ((j + randRange(-0.2, 0.2)) / around) * Math.PI * 2;
            const rib = 1.0 + 0.095 * Math.cos(3.0 * theta);
            const rad = profile * 0.185 * L * rib;
            const bend = Math.sin(u * Math.PI) * 0.04 * L;

            let p = add(center, scale(basis.z, u * L));
            p = add(p, scale(basis.x, Math.cos(theta) * rad + bend));
            p = add(p, scale(basis.y, Math.sin(theta) * rad));

            const greenBud = [0.34, 0.66, 0.22];
            const creamBud = [0.98, 0.85, 0.90];
            const pinkBud  = [0.99, 0.42, 0.68];

            let col = u < 0.48
              ? lerp3(greenBud, creamBud, u / 0.48)
              : lerp3(creamBud, pinkBud, (u - 0.48) / 0.52);

            const seam = Math.pow(Math.max(0, Math.cos(3.0 * theta)), 6.0);
            col = lerp3(col, [1.0, 0.93, 0.97], seam * 0.30);

            const shade = 0.72 + 0.28 * Math.cos(theta - 0.7);
            col = [col[0] * shade, col[1] * shade, col[2] * shade];

            const glyph = seam > 0.4 ? 5 : (u > 0.6 ? (rand() < 0.5 ? 10 : 5) : (rand() < 0.5 ? 4 : 1));
            const ptPhase = phaseOffset + u * phaseSpan;
            pushAscii(p, col, randRange(2.2, 3.1), glyph, ptPhase, 0.75);

            if (rand() < 0.22) surfSamples.push({ p, phase: ptPhase });

            if (rand() < 0.22) {
              const outDir = norm(add(scale(basis.x, Math.cos(theta)), scale(basis.y, Math.sin(theta))));
              const tip = add(p, scale(outDir, randRange(0.022, 0.062)));
              const hCol = u > 0.5 ? [1.0, 0.84, 0.92] : [0.74, 0.94, 0.64];
              pushLine(
                haloPos, haloCol, haloPhase,
                p, tip,
                [hCol[0], hCol[1], hCol[2], 0.24],
                [hCol[0], hCol[1], hCol[2], 0.0],
                ptPhase
              );
            }
          }
        }
      }

      function addAsciiPinkLily(center, axis, L = 0.86, phaseOffset = 0.18, roll = 0.0) {
        const basis = makeBasis(axis);

        for (let k = 0; k < 6; k++) {
          const isInner = k % 2 === 0;
          const angle = roll + (k * Math.PI) / 3 + (isInner ? 0.04 : -0.04);
          const radial = add(scale(basis.x, Math.cos(angle)), scale(basis.y, Math.sin(angle)));
          const side = add(scale(basis.x, -Math.sin(angle)), scale(basis.y, Math.cos(angle)));

          const widthScale = isInner ? 0.30 : 0.25;
          const lengthScale = isInner ? 1.02 : 0.96;
          const recurve = isInner ? 0.42 : 0.50;
          const layerOffset = isInner ? 0.026 * L : -0.022 * L;
          const ruffleFreq = isInner ? 14.0 : 17.0;
          const rufflePhase = k * 2.1;

          const spots = [];
          const spotCount = 26;
          for (let s = 0; s < spotCount; s++) {
            spots.push({
              u: randRange(0.16, 0.70),
              v: randRange(-0.56, 0.56),
              ru: randRange(0.020, 0.036),
              rv: randRange(0.040, 0.072)
            });
          }

          function evalPetalPos(u, v) {
            const taper = Math.sin(Math.pow(u, 0.72) * Math.PI) * (1.0 - 0.18 * u);
            const halfW = taper * widthScale * L;
            const rDist = Math.pow(u, 0.88) * 0.92 * L * lengthScale;
            const axial =
              layerOffset +
              Math.sin(u * 1.48) * 0.44 * L -
              Math.pow(u, 2.45) * recurve * L;

            const cup = (1.0 - v * v) * 0.068 * L * Math.sin(u * Math.PI);
            const midGroove = -Math.exp(-Math.abs(v) * 10.0) * 0.022 * L * Math.sin(u * Math.PI);
            const ruffle =
              Math.sin(u * ruffleFreq + rufflePhase) *
              0.022 *
              L *
              Math.pow(Math.abs(v), 1.8) *
              Math.sin(u * Math.PI);

            let p = add(center, scale(radial, rDist));
            p = add(p, scale(side, v * halfW));
            p = add(p, scale(basis.z, axial + cup + midGroove + ruffle));
            return p;
          }

          const rows = 36;
          const maxCols = isInner ? 18 : 15;

          for (let i = 1; i <= rows; i++) {
            const u = clamp((i + randRange(-0.20, 0.20)) / (rows + 0.5), 0.02, 0.99);
            const taper = Math.sin(Math.pow(u, 0.72) * Math.PI) * (1.0 - 0.18 * u);
            const cols = Math.max(3, Math.round(taper * maxCols));

            for (let j = 0; j < cols; j++) {
              const vf = cols === 1 ? 0.5 : j / (cols - 1);
              const v = clamp(vf * 2 - 1 + randRange(-0.045, 0.045), -1, 1);
              const absV = Math.abs(v);
              const p = evalPetalPos(u, v);

              const throatGreen = [0.76, 0.96, 0.34];
              const midNectar   = [0.88, 0.96, 0.40];
              const deepRose    = [0.98, 0.26, 0.56];
              const sakuraPink  = [1.00, 0.54, 0.76];
              const edgeCream   = [1.00, 0.93, 0.97];
              const spotColor   = [0.58, 0.04, 0.26];

              let col = lerp3(deepRose, sakuraPink, clamp((absV - 0.08) / 0.66, 0, 1));
              const edgeMask = clamp(Math.pow(absV, 2.2) * 0.88 + Math.max(0, (u - 0.78) / 0.22) * 0.42, 0, 0.92);
              col = lerp3(col, edgeCream, edgeMask);

              const ray = Math.exp(-absV * 6.8) * clamp((0.56 - u) / 0.50, 0, 1);
              col = lerp3(col, midNectar, ray * 0.88);

              const throat = Math.exp(-u * 6.2);
              col = lerp3(col, throatGreen, throat * 0.92);

              let isSpot = false;
              if (u > 0.14 && u < 0.72 && absV < 0.62) {
                for (let s = 0; s < spotCount; s++) {
                  const sp = spots[s];
                  const du = (u - sp.u) / sp.ru;
                  const dv = (v - sp.v) / sp.rv;
                  if (du * du + dv * dv < 1.0) {
                    isSpot = true;
                    col = lerp3(col, spotColor, 0.90);
                    break;
                  }
                }
              }

              const depthLight = 0.78 + 0.24 * Math.sin(u * Math.PI) * (1.0 - 0.22 * absV);
              col = [
                clamp(col[0] * depthLight, 0, 1),
                clamp(col[1] * depthLight, 0, 1),
                clamp(col[2] * depthLight, 0, 1)
              ];

              let glyph;
              let glowWeight = 0.82;
              if (isSpot) {
                glyph = rand() < 0.55 ? 13 : 11;
                glowWeight = 0.25;
              } else if (absV > 0.84 || u > 0.88) {
                const rimPool = [5, 1, 3, 0];
                glyph = rimPool[(rand() * rimPool.length) | 0];
                glowWeight = 1.15;
              } else if (throat > 0.42 || ray > 0.45) {
                const corePool = [11, 10, 5, 4];
                glyph = corePool[(rand() * corePool.length) | 0];
                glowWeight = 1.05;
              } else if (absV < 0.30) {
                const midPool = [10, 11, 9, 8];
                glyph = midPool[(rand() * midPool.length) | 0];
                glowWeight = 0.88;
              } else {
                const bodyPool = [4, 5, 8, 9, 7, 10];
                glyph = bodyPool[(rand() * bodyPool.length) | 0];
                glowWeight = 0.78;
              }

              const ptSize = isSpot ? randRange(2.4, 3.2) : randRange(2.2, 3.25);
              const ptPhase = phaseOffset + u * 0.18;
              pushAscii(p, col, ptSize, glyph, ptPhase, glowWeight);

              if ((i % 2 === 0) && (j === 0 || j === cols - 1 || j === (cols >> 1)) && rand() < 0.65) {
                surfSamples.push({ p, phase: ptPhase });
              }
            }
          }

          const edgeSteps = 62;
          for (let e = 3; e < edgeSteps; e++) {
            const u = e / edgeSteps;
            for (const sideSign of [-1, 1]) {
              const pEdge = evalPetalPos(u, sideSign * 0.99);
              for (let h = 0; h < 2; h++) {
                const outDir = norm(
                  add(
                    add(
                      scale(side, sideSign * randRange(0.72, 1.0)),
                      scale(radial, u > 0.72 ? randRange(0.45, 0.95) : randRange(0.05, 0.35))
                    ),
                    scale(basis.z, randRange(-0.26, 0.32))
                  )
                );
                const len = randRange(0.026, 0.084) * L * (0.45 + 0.55 * Math.sin(u * Math.PI));
                const tip = add(pEdge, scale(outDir, len));
                pushLine(
                  haloPos, haloCol, haloPhase,
                  pEdge, tip,
                  [1.0, 0.88, 0.95, randRange(0.18, 0.34)],
                  [1.0, 0.70, 0.88, 0.0],
                  phaseOffset + 0.03 + u * 0.17
                );
              }
            }
          }
        }

        for (let s = 0; s < 6; s++) {
          const ang = roll + (s * Math.PI) / 3 + 0.28;
          const rad = add(scale(basis.x, Math.cos(ang)), scale(basis.y, Math.sin(ang)));
          const sideTan = add(scale(basis.x, -Math.sin(ang)), scale(basis.y, Math.cos(ang)));
          const filLen = 0.56 * L;

          const filCurve = (t) => {
            const spread = Math.sin(t * 1.45) * 0.22 * L;
            const lift = t * filLen + Math.sin(t * Math.PI) * 0.06 * L;
            return add(add(center, scale(basis.z, lift)), scale(rad, spread));
          };

          addAsciiTube(
            filCurve,
            (t) => lerp(0.011, 0.005, t) * L,
            16, 3,
            (u) => lerp3([0.74, 0.96, 0.36], [1.0, 0.82, 0.90], u),
            () => (rand() < 0.5 ? 14 : 1),
            [1.9, 2.5],
            phaseOffset + 0.07, 0.12
          );

          const tipCenter = filCurve(1.0);
          const antherTilt = norm(add(scale(sideTan, 0.92), scale(basis.z, 0.28 * Math.sin(s * 1.7))));
          const antherCurve = (t) => {
            const sVal = (t - 0.5) * 0.14 * L;
            const arch = (1 - Math.pow(t * 2 - 1, 2)) * 0.016 * L;
            return add(add(tipCenter, scale(antherTilt, sVal)), scale(rad, arch));
          };
          addAsciiTube(
            antherCurve,
            (t) => Math.sin(t * Math.PI) * 0.025 * L + 0.003,
            7, 5,
            () => [randRange(0.92, 1.0), randRange(0.46, 0.62), randRange(0.10, 0.20)],
            () => (rand() < 0.6 ? 13 : 11),
            [2.4, 3.2],
            phaseOffset + 0.17, 0.05
          );
        }

        const pistilLen = 0.66 * L;
        const pistilCurve = (t) => {
          const curve = Math.sin(t * Math.PI) * 0.05 * L;
          return add(add(center, scale(basis.z, t * pistilLen)), scale(basis.y, curve));
        };
        addAsciiTube(
          pistilCurve,
          (t) => lerp(0.014, 0.009, t) * L,
          18, 4,
          (u) => lerp3([0.72, 0.95, 0.36], [0.98, 0.72, 0.86], u),
          () => (rand() < 0.5 ? 14 : 4),
          [2.0, 2.6],
          phaseOffset + 0.06, 0.12
        );

        const stigmaBase = pistilCurve(1.0);
        for (let lobe = 0; lobe < 3; lobe++) {
          const lAng = roll + (lobe * Math.PI * 2) / 3;
          const lDir = add(scale(basis.x, Math.cos(lAng)), scale(basis.y, Math.sin(lAng)));
          for (let step = 0; step < 7; step++) {
            const t = step / 6;
            const p = add(
              stigmaBase,
              add(scale(lDir, t * 0.036 * L), scale(basis.z, Math.sin(t * Math.PI) * 0.022 * L))
            );
            pushAscii(p, [0.98, 0.60, 0.80], randRange(2.5, 3.2), 12, phaseOffset + 0.18, 1.0);
          }
        }
      }

      const stemPhase = (t) => 0.02 + t * 0.34;
      const mainStemCurve = (t) =>
        cubicBezier(
          [-0.02, -2.45, -0.18],
          [-0.06, -1.25, -0.16],
          [0.08, -0.05, -0.14],
          [0.14, 0.88, -0.12],
          t
        );

      addAsciiTube(
        mainStemCurve,
        (t) => lerp(0.044, 0.020, t),
        64, 7,
        (u) => lerp3([0.12, 0.36, 0.14], [0.28, 0.62, 0.22], u),
        (u, shade) => (shade > 0.85 ? 14 : (rand() < 0.5 ? 15 : 1)),
        [2.0, 2.8],
        0.02, 0.34
      );

      const blooms = [
        { c: [-0.34, -0.44, 0.22], a: [-0.22, -0.18, 0.96], L: 0.79, p: 0.55, roll: 0.36, attachT: 0.52 },
        { c: [0.58, 0.16, 0.16],  a: [0.36, 0.04, 0.93],  L: 0.83, p: 0.68, roll: -0.24, attachT: 0.66 },
        { c: [-0.58, 0.56, 0.16], a: [-0.34, 0.16, 0.92], L: 0.85, p: 0.80, roll: 0.18, attachT: 0.78 }
      ];

      const buds = [
        { c: [0.60, -0.60, 0.06], a: [0.44, -0.78, 0.44], L: 0.46, p: 0.34, span: 0.12, attachT: 0.48 },
        { c: [0.16, 0.92, -0.10], a: [0.16, 0.95, 0.26],  L: 0.56, p: 0.47, span: 0.11, attachT: 0.98 }
      ];

      const leafConfigs = [
        { t: 0.18, dir: [-0.72, -0.05, 0.36], len: 0.66, w: 0.16, arch: 0.24 },
        { t: 0.20, dir: [0.76, -0.02, 0.42],  len: 0.68, w: 0.16, arch: 0.24 },
        { t: 0.28, dir: [-0.84, 0.12, 0.22],  len: 0.74, w: 0.17, arch: 0.26 },
        { t: 0.32, dir: [0.86, 0.14, 0.20],   len: 0.76, w: 0.18, arch: 0.25 },
        { t: 0.40, dir: [-0.82, 0.26, 0.28],  len: 0.82, w: 0.19, arch: 0.24 },
        { t: 0.44, dir: [0.80, 0.32, 0.22],   len: 0.78, w: 0.18, arch: 0.22 },
        { t: 0.56, dir: [0.68, 0.46, -0.18],  len: 0.62, w: 0.15, arch: 0.18 },
        { t: 0.60, dir: [-0.66, 0.44, -0.16], len: 0.60, w: 0.14, arch: 0.18 }
      ];

      for (let i = 0; i < leafConfigs.length; i++) {
        const lf = leafConfigs[i];
        addAsciiLeaf(mainStemCurve(lf.t), lf.dir, lf.len, lf.w, lf.arch, stemPhase(lf.t) + 0.01, 0.13);
      }

      for (let i = 0; i < buds.length; i++) {
        const b = buds[i];
        const attachPt = mainStemCurve(b.attachT);
        const ctrl1 = add(attachPt, [b.c[0] * 0.35, b.attachT < 0.7 ? 0.12 : 0.08, 0.0]);
        const ctrl2 = sub(b.c, scale(norm(b.a), 0.16));
        const budBranch = (t) => cubicBezier(attachPt, ctrl1, ctrl2, b.c, t);

        addAsciiTube(
          budBranch,
          (t) => lerp(0.020, 0.022, t),
          18, 5,
          (u) => lerp3([0.18, 0.48, 0.18], [0.32, 0.64, 0.22], u),
          () => (rand() < 0.5 ? 14 : 1),
          [1.9, 2.5],
          stemPhase(b.attachT) + 0.04, 0.10
        );
        addAsciiBud(b.c, b.a, b.L, b.p, b.span);
      }

      for (let i = 0; i < blooms.length; i++) {
        const f = blooms[i];
        const attachPt = mainStemCurve(f.attachT);
        const backPt = sub(f.c, scale(norm(f.a), 0.05 * f.L));
        const ctrl1 = add(attachPt, [f.c[0] * 0.28, 0.18, 0.02]);
        const ctrl2 = sub(backPt, scale(norm(f.a), 0.26 * f.L));
        const branchCurve = (t) => cubicBezier(attachPt, ctrl1, ctrl2, backPt, t);

        addAsciiTube(
          branchCurve,
          (t) => lerp(0.024, 0.030, Math.pow(t, 3.0)),
          24, 5,
          (u) => lerp3([0.18, 0.48, 0.18], [0.34, 0.68, 0.24], u),
          () => (rand() < 0.5 ? 14 : 15),
          [1.9, 2.6],
          stemPhase(f.attachT) + 0.05, 0.12
        );
        addAsciiPinkLily(f.c, f.a, f.L, f.p, f.roll);
      }

      for (let i = 0; i < 200; i++) {
        const p = [randRange(-1.75, 1.75), randRange(-1.65, 1.65), randRange(-0.7, 0.7)];
        const isPink = rand() > 0.35;
        const col = isPink ? [1.0, 0.78, 0.90] : [0.78, 0.96, 0.80];
        const dustGlyphs = [0, 1, 5, 4];
        const yNorm = clamp((p[1] + 1.65) / 3.30, 0, 1);
        const dustPhase = clamp(0.10 + yNorm * 0.82 + randRange(-0.04, 0.06), 0.08, 1.02);
        pushAscii(
          p,
          col,
          randRange(1.5, 2.5),
          dustGlyphs[(rand() * dustGlyphs.length) | 0],
          dustPhase,
          1.15
        );
      }

      const bins = new Map();
      const bh = 0.022;
      surfSamples.forEach((s, idx) => {
        const k = Math.floor(s.p[1] / bh);
        if (!bins.has(k)) bins.set(k, []);
        bins.get(k).push(idx);
      });

      let made = 0;
      let guard = 0;
      while (made < 3400 && guard++ < 180000) {
        const sa = surfSamples[(rand() * surfSamples.length) | 0];
        const a = sa.p;
        const row = bins.get(Math.floor(a[1] / bh));
        if (!row || row.length < 2) continue;
        const sb = surfSamples[row[(rand() * row.length) | 0]];
        const b = sb.p;
        const dx = Math.abs(a[0] - b[0]);
        if (dx < 0.20 || dx > 1.38) continue;

        const z = Math.min(a[2], b[2]) - randRange(0.14, 0.32);
        const alpha = randRange(0.042, 0.115);
        const tint = [1.0, 0.89, 0.95, alpha];
        const linePhase = Math.max(sa.phase, sb.phase) + randRange(0.02, 0.07);
        pushLine(
          connPos, connCol, connPhase,
          [a[0], a[1], z],
          [b[0], b[1], z],
          tint,
          tint,
          linePhase
        );
        made++;
      }

      return {
        asciiPos,
        asciiCol,
        asciiSize,
        asciiGlyph,
        asciiPhase,
        asciiGlow,
        asciiScatter,
        asciiCount: asciiPos.length / 3,
        haloPos,
        haloCol,
        haloPhase,
        haloCount: haloPos.length / 3,
        connPos,
        connCol,
        connPhase,
        connCount: connPos.length / 3
      };
    }

    // =========================================================================
    // 4. KOMPILASI SHADER WEBGL 1.0 (LILY + GALAXY / EARTH / WARP MATRIX)
    // =========================================================================
    function createShader(type, src) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader));
      }
      return shader;
    }

    function createProgram(vsSrc, fsSrc, attribs) {
      const prog = gl.createProgram();
      gl.attachShader(prog, createShader(gl.VERTEX_SHADER, vsSrc));
      gl.attachShader(prog, createShader(gl.FRAGMENT_SHADER, fsSrc));
      attribs.forEach((name, idx) => gl.bindAttribLocation(prog, idx, name));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog));
      }
      return prog;
    }

    const windGLSL = `
      vec3 applyWind(vec3 pos, float t) {
        float h = clamp((pos.y + 2.35) * 0.32, 0.0, 1.35);
        float sway = h * h * 0.040;
        pos.x += sin(t * 0.95 + pos.y * 1.25 + pos.z * 0.80) * sway;
        pos.z += cos(t * 0.80 + pos.x * 1.10) * sway * 0.62;
        pos.y += sin(t * 0.70 + pos.x * 0.75) * sway * 0.14;
        return pos;
      }
    `;

    const lilyAsciiProg = createProgram(
      `
      attribute vec3 aPos;
      attribute vec3 aCol;
      attribute float aSize;
      attribute float aGlyph;
      attribute float aPhase;
      attribute float aGlow;
      attribute vec3 aScatter;

      uniform mat4 uMVP;
      uniform float uTime;
      uniform float uReveal;
      uniform float uDpr;
      uniform float uSizeScale;
      uniform float uSceneAlpha;
      uniform float uScatter;

      varying vec3 vCol;
      varying float vGlyph;
      varying float vAlpha;
      varying float vGlow;

      ${windGLSL}

      void main() {
        vec3 p = applyWind(aPos, uTime);
        // Drift & swirl lembut saat transisi antar scene
        float sw = uScatter * 0.55;
        float cs = cos(sw);
        float sn = sin(sw);
        p += aScatter * (uScatter * 1.45);
        p.xz = mat2(cs, -sn, sn, cs) * p.xz;

        float vis = smoothstep(aPhase - 0.025, aPhase + 0.055, uReveal);
        float frontPulse = smoothstep(aPhase - 0.025, aPhase + 0.025, uReveal)
                         * (1.0 - smoothstep(aPhase + 0.045, aPhase + 0.14, uReveal));
        float bottomFade = smoothstep(-2.46, -2.05, p.y);
        float twinkle = 0.90 + 0.10 * sin(uTime * 2.1 + aPos.x * 8.0 + aPos.y * 6.5 + aPhase * 12.0);

        gl_Position = uMVP * vec4(p, 1.0);
        float rawSize = (aSize * uDpr * 14.5 * uSizeScale) / max(gl_Position.w, 0.55);
        gl_PointSize = clamp(rawSize * (1.0 + frontPulse * 0.22 + uScatter * 0.20), 2.0, 56.0)
                     * vis * bottomFade * smoothstep(0.0, 0.15, uSceneAlpha);

        vCol = aCol * twinkle;
        vGlyph = aGlyph;
        vAlpha = vis * bottomFade * uSceneAlpha;
        vGlow = aGlow + frontPulse * 0.85;
      }
      `,
      `
      precision highp float;

      uniform sampler2D uAtlas;
      uniform float uGlyphCount;
      uniform float uPassMode;

      varying vec3 vCol;
      varying float vGlyph;
      varying float vAlpha;
      varying float vGlow;

      void main() {
        if (vAlpha < 0.015) discard;

        float idx = floor(vGlyph + 0.5);
        float u = (idx + mix(0.03, 0.97, gl_PointCoord.x)) / uGlyphCount;
        float v = mix(0.03, 0.97, gl_PointCoord.y);
        float sampleA = texture2D(uAtlas, vec2(u, v)).a;

        if (uPassMode < 0.5) {
          float crisp = smoothstep(0.28, 0.62, sampleA);
          if (crisp < 0.20) discard;
          vec3 coreCol = mix(vCol, vec3(1.0, 0.96, 0.98), crisp * 0.16 * vGlow);
          gl_FragColor = vec4(coreCol, crisp * vAlpha);
        } else {
          vec2 c = gl_PointCoord - 0.5;
          float radialGlow = exp(-dot(c, c) * 9.5);
          float halo = max(sampleA * 0.65, radialGlow * 0.52);
          float a = halo * vAlpha * vGlow * 0.24;
          if (a < 0.004) discard;
          gl_FragColor = vec4(vCol, a);
        }
      }
      `,
      ["aPos", "aCol", "aSize", "aGlyph", "aPhase", "aGlow", "aScatter"]
    );

    const lilyLineProg = createProgram(
      `
      attribute vec3 aPos;
      attribute vec4 aCol;
      attribute float aPhase;

      uniform mat4 uMVP;
      uniform float uTime;
      uniform float uReveal;
      uniform float uLineAlpha;

      varying vec4 vCol;

      ${windGLSL}

      void main() {
        vec3 p = applyWind(aPos, uTime);
        float vis = smoothstep(aPhase - 0.025, aPhase + 0.055, uReveal);
        float bottomFade = smoothstep(-2.46, -2.05, p.y);
        gl_Position = uMVP * vec4(p, 1.0);
        vCol = vec4(aCol.rgb, aCol.a * vis * bottomFade * uLineAlpha);
      }
      `,
      `
      precision mediump float;
      varying vec4 vCol;

      void main() {
        if (vCol.a < 0.004) discard;
        gl_FragColor = vCol;
      }
      `,
      ["aPos", "aCol", "aPhase"]
    );

    // =========================================================================
    // 4B. 3D NOISE & GENERATORS (GALAXY, EARTH 3-LAYER, MOON CRATERS, STARS)
    // =========================================================================
    function fract(x) {
      return x - Math.floor(x);
    }

    function hash31js(x, y, z) {
      const px = fract(x * 0.1031);
      const py = fract(y * 0.1030);
      const pz = fract(z * 0.0973);
      const d = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33);
      return fract((px + py + d) * (pz + d));
    }

    function valNoise3(x, y, z) {
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      const iz = Math.floor(z);
      let fx = x - ix;
      let fy = y - iy;
      let fz = z - iz;
      fx = fx * fx * (3.0 - 2.0 * fx);
      fy = fy * fy * (3.0 - 2.0 * fy);
      fz = fz * fz * (3.0 - 2.0 * fz);

      const n000 = hash31js(ix, iy, iz);
      const n100 = hash31js(ix + 1, iy, iz);
      const n010 = hash31js(ix, iy + 1, iz);
      const n110 = hash31js(ix + 1, iy + 1, iz);
      const n001 = hash31js(ix, iy, iz + 1);
      const n101 = hash31js(ix + 1, iy, iz + 1);
      const n011 = hash31js(ix, iy + 1, iz + 1);
      const n111 = hash31js(ix + 1, iy + 1, iz + 1);

      const nx00 = n000 + (n100 - n000) * fx;
      const nx10 = n010 + (n110 - n010) * fx;
      const nx01 = n001 + (n101 - n001) * fx;
      const nx11 = n011 + (n111 - n011) * fx;
      const nxy0 = nx00 + (nx10 - nx00) * fy;
      const nxy1 = nx01 + (nx11 - nx01) * fy;
      return nxy0 + (nxy1 - nxy0) * fz;
    }

    function fbm3(x, y, z, octaves) {
      let sum = 0.0;
      let amp = 0.5;
      let px = x;
      let py = y;
      let pz = z;
      const nOct = octaves || 4;
      for (let i = 0; i < nOct; i++) {
        sum += amp * valNoise3(px, py, pz);
        px = px * 2.04 + 1.7;
        py = py * 2.04 + 9.2;
        pz = pz * 2.04 + 4.3;
        amp *= 0.5;
      }
      return sum;
    }

    // Cosmic glyph index helper (COSMIC_GLYPHS = [".",":","-","~","+","*","=","x","o","0".."9"])
    // Digits 0-9 are at indices 9..18
    function digitGlyph(d) {
      return 9 + clamp(Math.round(d), 0, 9);
    }

    function buildStarfieldGeometry(densityScale) {
      resetSeed(441907);
      const count = Math.round(2100 * densityScale);
      const pos = [];
      const normArr = [];
      const col = [];
      const aux = [];
      const params = [];
      const meta = [];

      const glyphPool = [0, 1, 4, 5, 10, 11, 12, 13];
      for (let i = 0; i < count; i++) {
        const u = rand() * 2.0 - 1.0;
        const phi = rand() * Math.PI * 2.0;
        const s = Math.sqrt(Math.max(0.0, 1.0 - u * u));
        const rad = randRange(4.8, 17.5);
        const x = s * Math.cos(phi) * rad;
        const y = u * rad;
        const z = s * Math.sin(phi) * rad;

        const tint = rand();
        let c;
        if (tint < 0.45) {
          c = lerp3([0.36, 0.44, 0.92], [0.78, 0.84, 1.0], rand());
        } else if (tint < 0.82) {
          c = lerp3([0.85, 0.88, 1.0], [1.0, 0.95, 0.84], rand());
        } else {
          c = lerp3([0.55, 0.40, 0.92], [0.85, 0.50, 0.85], rand());
        }

        pos.push(x, y, z);
        normArr.push(-x / rad, -y / rad, -z / rad);
        col.push(c[0], c[1], c[2]);
        aux.push(0.90, 0.94, 1.0);
        params.push(randRange(1.3, 2.6), glyphPool[(rand() * glyphPool.length) | 0], randRange(0.55, 1.15), rand());
        meta.push(rad, randRange(0.6, 1.5), rand(), 0.0);
      }

      // 3D warp starfield streaks for Fase B zoom-in
      const lineCount = Math.round(240 * densityScale);
      const lPos = [];
      const lCol = [];
      const lMeta = [];
      for (let i = 0; i < lineCount; i++) {
        const ang = rand() * Math.PI * 2.0;
        const r = randRange(0.35, 3.6);
        const zBase = randRange(-12.0, 12.0);
        const len = randRange(0.65, 1.9);
        const x = Math.cos(ang) * r;
        const y = Math.sin(ang) * r;
        const c = lerp3([0.38, 0.48, 1.0], [0.92, 0.95, 1.0], rand());
        lPos.push(x, y, zBase, x, y, zBase - len);
        lCol.push(c[0], c[1], c[2], 0.0, c[0], c[1], c[2], 0.85);
        lMeta.push(r, randRange(0.8, 1.6), rand(), 0.0);
        lMeta.push(r, randRange(0.8, 1.6), rand(), 1.0);
      }

      return {
        pos, norm: normArr, col, aux, params, meta, count,
        linePos: lPos, lineCol: lCol, lineMeta: lMeta, lineCount: lPos.length / 3
      };
    }

    function buildGalaxyGeometry(densityScale) {
      resetSeed(771203);
      const totalPts = Math.round(17500 * densityScale);
      const pos = [];
      const normArr = [];
      const col = [];
      const aux = [];
      const params = [];
      const meta = [];

      const coreC1 = [1.000, 0.957, 0.800]; // #fff4cc
      const coreC2 = [1.000, 0.847, 0.541]; // #ffd88a
      const innerC = [0.839, 0.863, 1.000]; // #d6dcff
      const outerC1 = [0.369, 0.482, 1.000]; // #5e7bff
      const outerC2 = [0.486, 0.302, 1.000]; // #7c4dff
      const outerC3 = [0.784, 0.314, 0.753]; // #c850c0

      const bulgeCount = Math.round(totalPts * 0.24);
      const armCount = totalPts - bulgeCount;

      // 1. Dense 3D luminous ellipsoidal core bulge (real Y thickness)
      for (let i = 0; i < bulgeCount; i++) {
        const u = rand();
        const r = Math.pow(u, 1.75) * 0.58;
        const theta = rand() * Math.PI * 2.0;
        const cosPhi = rand() * 2.0 - 1.0;
        const sinPhi = Math.sqrt(Math.max(0.0, 1.0 - cosPhi * cosPhi));

        const x = r * sinPhi * Math.cos(theta);
        const y = r * cosPhi * 0.56;
        const z = r * sinPhi * Math.sin(theta);

        const coreT = clamp(r / 0.58, 0.0, 1.0);
        const c = lerp3(coreC1, coreC2, coreT * 0.85);
        const glyph = coreT < 0.35
          ? (rand() < 0.65 ? digitGlyph(9) : 5)
          : (rand() < 0.65 ? digitGlyph(8) : (rand() < 0.5 ? 5 : 4));
        const angSpeed = 0.28 + 0.14 / (0.20 + r);

        pos.push(x, y, z);
        normArr.push(0.0, 1.0, 0.0);
        col.push(c[0], c[1], c[2]);
        aux.push(1.0, 0.96, 0.84);
        params.push(randRange(2.1, 3.2), glyph, randRange(0.95, 1.35), rand());
        meta.push(r, angSpeed, randRange(0.9, 1.6), 1.0);
      }

      // 2. Volumetric 3D logarithmic spiral arms + nebula dust with real Y thickness
      for (let i = 0; i < armCount; i++) {
        const armIdx = i % 4;
        const isPrimary = armIdx < 2;
        const r = 0.16 + Math.pow(rand(), 1.18) * 2.38;
        const rNorm = clamp(r / 2.54, 0.0, 1.0);

        const baseArmAng = (armIdx * Math.PI) * 0.5 + (isPrimary ? 0.0 : 0.24);
        const twist = 2.65 * Math.log(r + 0.14);
        const spread = (rand() + rand() + rand() - 1.5) * (0.14 + 0.24 * rNorm) * (isPrimary ? 1.0 : 1.35);
        const theta = baseArmAng + twist + spread;

        // Real 3D Y thickness (flatter toward outer edge, thicker near core)
        const thick = (0.14 * Math.exp(-r * 0.65) + 0.055) * (rand() + rand() - 1.0);
        const x = Math.cos(theta) * r;
        const y = thick;
        const z = Math.sin(theta) * r;

        const densityBias = 1.0 - clamp(Math.abs(spread) / 0.38, 0.0, 1.0);
        let c;
        if (rNorm < 0.26) {
          c = lerp3(coreC2, innerC, rNorm / 0.26);
        } else if (rNorm < 0.58) {
          c = lerp3(innerC, outerC1, (rNorm - 0.26) / 0.32);
        } else {
          const accent = rand();
          const outerMix = accent < 0.45 ? outerC1 : (accent < 0.78 ? outerC2 : outerC3);
          c = lerp3(outerC1, outerMix, (rNorm - 0.58) / 0.42);
        }

        const shade = (0.68 + 0.36 * densityBias) * (isPrimary ? 1.0 : 0.84);
        c = [clamp(c[0] * shade, 0, 1), clamp(c[1] * shade, 0, 1), clamp(c[2] * shade, 0, 1)];

        let glyph;
        const roll = rand();
        if (rNorm < 0.30) {
          glyph = roll < 0.5 ? digitGlyph(7 + ((rand() * 2) | 0)) : (roll < 0.78 ? 5 : 4);
        } else if (rNorm < 0.68) {
          glyph = roll < 0.45 ? digitGlyph(4 + ((rand() * 3) | 0)) : (roll < 0.72 ? 5 : (roll < 0.88 ? 4 : 8));
        } else {
          glyph = roll < 0.40 ? digitGlyph(1 + ((rand() * 3) | 0)) : (roll < 0.68 ? 1 : (roll < 0.86 ? 0 : 3));
        }

        const angSpeed = 0.16 + 0.12 / (0.22 + r);
        const glowW = (0.65 + 0.55 * densityBias) * (1.15 - 0.35 * rNorm);
        pos.push(x, y, z);
        normArr.push(0.0, 1.0, 0.0);
        col.push(c[0], c[1], c[2]);
        aux.push(innerC[0], innerC[1], innerC[2]);
        params.push(randRange(1.7, 2.95) * (isPrimary ? 1.0 : 0.88), glyph, glowW, rand());
        meta.push(r, angSpeed, randRange(1.1, 2.4), 1.0 - rNorm);
      }

      // 3. Curved spiral gravity filaments along primary & secondary arms
      const filPos = [];
      const filCol = [];
      const filMeta = [];
      const nFilaments = Math.round(44 * densityScale);
      const segs = 28;
      for (let f = 0; f < nFilaments; f++) {
        const armIdx = f % 4;
        const offAng = (armIdx * Math.PI) * 0.5 + randRange(-0.22, 0.22);
        const yOff = randRange(-0.07, 0.07);
        const rStart = randRange(0.22, 0.55);
        const rEnd = randRange(1.45, 2.45);
        const tint = f % 3 === 0 ? outerC3 : (f % 2 === 0 ? outerC2 : outerC1);

        for (let s = 0; s < segs; s++) {
          const t0 = s / segs;
          const t1 = (s + 1) / segs;
          const r0 = lerp(rStart, rEnd, t0);
          const r1 = lerp(rStart, rEnd, t1);
          const a0 = offAng + 2.65 * Math.log(r0 + 0.14);
          const a1 = offAng + 2.65 * Math.log(r1 + 0.14);

          const x0 = Math.cos(a0) * r0;
          const z0 = Math.sin(a0) * r0;
          const x1 = Math.cos(a1) * r1;
          const z1 = Math.sin(a1) * r1;

          const al0 = Math.sin(t0 * Math.PI) * 0.24;
          const al1 = Math.sin(t1 * Math.PI) * 0.24;
          const c0 = lerp3(innerC, tint, t0);
          const c1 = lerp3(innerC, tint, t1);

          filPos.push(x0, yOff * (1.0 - t0), z0, x1, yOff * (1.0 - t1), z1);
          filCol.push(c0[0], c0[1], c0[2], al0, c1[0], c1[1], c1[2], al1);
          filMeta.push(r0, 0.16 + 0.12 / (0.22 + r0), randRange(1.2, 2.2), t0);
          filMeta.push(r1, 0.16 + 0.12 / (0.22 + r1), randRange(1.2, 2.2), t1);
        }
      }

      return {
        pos, norm: normArr, col, aux, params, meta, count: pos.length / 3,
        linePos: filPos, lineCol: filCol, lineMeta: filMeta, lineCount: filPos.length / 3
      };
    }

    function buildPlanetGeometry(densityScale) {
      resetSeed(339105);
      const pos = [];
      const moonNormDisp = [];
      const earthCol = [];
      const moonCol = [];
      const glyphMeta = [];
      const extra = [];

      // Earth palette
      const oceanDeep   = [0.071, 0.208, 0.592]; // #123597
      const oceanBright = [0.220, 0.486, 1.000]; // #387cff
      const greenDeep   = [0.149, 0.651, 0.357]; // #26a65b
      const greenOlive  = [0.420, 0.851, 0.408]; // #6bd968
      const desertGold  = [0.902, 0.784, 0.361]; // #e6c85c
      const desertOchre = [0.922, 0.663, 0.239]; // #eba93d
      const polarWhite  = [0.933, 0.965, 1.000]; // #eef6ff
      const atmoCyan    = [0.280, 0.780, 1.000];

      // Moon palette & 32 procedural spherical craters
      const colMaria  = [0.306, 0.345, 0.439]; // #4e5870
      const colHigh   = [0.847, 0.878, 0.937]; // #d8e0ef
      const colBright = [0.969, 0.976, 0.988]; // #f7f9fc
      const colPit    = [0.165, 0.192, 0.255];

      const craters = [];
      for (let i = 0; i < 32; i++) {
        const z = rand() * 2.0 - 1.0;
        const phi = rand() * Math.PI * 2.0;
        const s = Math.sqrt(Math.max(0.0, 1.0 - z * z));
        craters.push({
          cx: s * Math.cos(phi),
          cy: z,
          cz: s * Math.sin(phi),
          rad: i < 8 ? randRange(0.18, 0.30) : randRange(0.07, 0.16),
          depth: i < 8 ? randRange(0.024, 0.036) : randRange(0.014, 0.024)
        });
      }

      // --- LAYER 0: Unified Surface Fibonacci Sphere (Earth <-> Moon in place) ---
      const surfCount = Math.round(12400 * densityScale);
      const goldenAngle = Math.PI * (3.0 - Math.sqrt(5.0));

      for (let i = 0; i < surfCount; i++) {
        const y = 1.0 - (i / (surfCount - 1)) * 2.0;
        const radAtY = Math.sqrt(Math.max(0.0, 1.0 - y * y));
        const theta = goldenAngle * i + randRange(-0.011, 0.011);
        const nx = Math.cos(theta) * radAtY;
        const ny = y;
        const nz = Math.sin(theta) * radAtY;

        // 1. Earth biome evaluation
        const lat = Math.abs(ny);
        const contBase = fbm3(nx * 2.15 + 1.4, ny * 2.15 - 0.7, nz * 2.15 + 2.3, 4);
        const detail = fbm3(nx * 5.6 + 4.1, ny * 5.6 + 2.0, nz * 5.6 - 1.5, 3);
        const elev = contBase * 0.80 + detail * 0.20;
        const landMask = smoothstep(0.492, 0.526, elev);

        const moisture = fbm3(nx * 2.85 - 3.2, ny * 2.85 + 5.1, nz * 2.85 + 1.8, 3);
        const subtropic = Math.exp(-Math.pow((lat - 0.30) / 0.24, 2.0));
        const dryFactor = clamp(
          smoothstep(0.58, 0.34, moisture) * 0.74 + subtropic * 0.44 + smoothstep(0.58, 0.74, elev) * 0.24 - 0.16,
          0.0, 1.0
        );

        const polarMask = smoothstep(0.78, 0.855, lat + (detail - 0.5) * 0.08);
        const shallow = smoothstep(0.41, 0.492, elev);

        const oceanC = lerp3(oceanDeep, oceanBright, clamp(0.26 + shallow * 0.65, 0.0, 1.0));
        const vegC = lerp3(greenDeep, greenOlive, clamp(0.25 + detail * 0.70, 0.0, 1.0));
        const dryC = lerp3(desertGold, desertOchre, clamp(0.25 + detail * 0.75, 0.0, 1.0));
        const landC = lerp3(vegC, dryC, dryFactor);

        let eCol = lerp3(oceanC, landC, landMask);
        eCol = lerp3(eCol, polarWhite, polarMask);

        let cityMask = 0.0;
        if (landMask > 0.52 && polarMask < 0.25 && lat < 0.72) {
          const urbanNoise = fbm3(nx * 14.0 + 3.4, ny * 14.0 - 1.9, nz * 14.0 + 6.1, 3);
          const coastal = 1.0 - smoothstep(0.54, 0.74, elev);
          if (urbanNoise > 0.57 && rand() < (0.36 + 0.40 * coastal)) {
            cityMask = clamp((urbanNoise - 0.55) * 2.6, 0.35, 1.0);
          }
        }

        let eGlyph;
        if (polarMask > 0.5) {
          eGlyph = rand() < 0.6 ? digitGlyph(8 + ((rand() * 2) | 0)) : 5;
        } else if (landMask > 0.5) {
          eGlyph = cityMask > 0.4 && rand() < 0.4 ? 5 : digitGlyph(6 + ((rand() * 3) | 0));
        } else {
          eGlyph = rand() < 0.68 ? digitGlyph(4 + ((rand() * 3) | 0)) : (rand() < 0.5 ? 3 : 2);
        }
        const eGlow = randRange(0.55, 0.90);

        // 2. Moon crater relief & surface evaluation at the exact same point
        const mariaFbm = fbm3(nx * 1.85 + 2.8, ny * 1.85 - 1.4, nz * 1.85 + 3.7, 4);
        const fineFbm = fbm3(nx * 7.2 - 1.2, ny * 7.2 + 4.3, nz * 7.2 + 0.8, 3);
        const mariaMask = smoothstep(0.41, 0.58, mariaFbm);

        let radialDisp = lerp(-0.010, 0.012, mariaMask) + (fineFbm - 0.5) * 0.008;
        let maxRim = 0.0;
        let maxPit = 0.0;
        let gradX = 0.0;
        let gradY = 0.0;
        let gradZ = 0.0;

        for (let k = 0; k < craters.length; k++) {
          const cr = craters[k];
          const dotC = clamp(nx * cr.cx + ny * cr.cy + nz * cr.cz, -1.0, 1.0);
          const ang = Math.acos(dotC);
          const ratio = ang / cr.rad;
          if (ratio < 1.32) {
            const rim = Math.exp(-Math.pow((ratio - 0.93) / 0.14, 2.0));
            const pit = smoothstep(0.84, 0.20, ratio);
            radialDisp += rim * cr.depth * 0.88 - pit * cr.depth * 1.08;
            maxRim = Math.max(maxRim, rim);
            maxPit = Math.max(maxPit, pit);

            const tx = nx - cr.cx * dotC;
            const ty = ny - cr.cy * dotC;
            const tz = nz - cr.cz * dotC;
            const tLen = Math.hypot(tx, ty, tz) || 1e-5;
            const slope = ratio < 0.86 ? -0.55 * smoothstep(0.0, 0.85, ratio) : 0.42 * rim;
            gradX += (tx / tLen) * slope;
            gradY += (ty / tLen) * slope;
            gradZ += (tz / tLen) * slope;
          }
        }

        const mNorm = norm([nx + gradX * 0.52, ny + gradY * 0.52, nz + gradZ * 0.52]);
        let mCol = lerp3(colMaria, colHigh, mariaMask);
        mCol = lerp3(mCol, colBright, clamp(fineFbm * 0.42 + maxRim * 0.88, 0.0, 1.0));
        mCol = lerp3(mCol, colPit, clamp(maxPit * 0.72, 0.0, 0.75));

        let mGlyph;
        if (maxRim > 0.42) {
          mGlyph = rand() < 0.65 ? digitGlyph(8 + ((rand() * 2) | 0)) : 5;
        } else if (maxPit > 0.45) {
          mGlyph = rand() < 0.65 ? digitGlyph(2 + ((rand() * 3) | 0)) : (rand() < 0.5 ? 1 : 0);
        } else if (mariaMask < 0.45) {
          mGlyph = digitGlyph(3 + ((rand() * 3) | 0));
        } else {
          mGlyph = rand() < 0.72 ? digitGlyph(6 + ((rand() * 3) | 0)) : 8;
        }
        const mGlow = 0.65 + maxRim * 0.65 - maxPit * 0.25;

        // Organic spatial wave seed for Earth <-> Moon surface morph
        const morphSeed = fbm3(nx * 2.4 + 2.1, ny * 2.4 - 1.3, nz * 2.4 + 0.7, 3);

        pos.push(nx, ny, nz);
        moonNormDisp.push(mNorm[0], mNorm[1], mNorm[2], radialDisp);
        earthCol.push(eCol[0], eCol[1], eCol[2]);
        moonCol.push(mCol[0], mCol[1], mCol[2]);
        glyphMeta.push(eGlyph, mGlyph, eGlow, mGlow);
        extra.push(randRange(1.75, 2.38), cityMask, morphSeed, 0.0);
      }
      const surfaceCount = pos.length / 3;

      // --- LAYER 1: Earth Floating Cloud Shell (r = 1.032) ---
      const cloudSamples = Math.round(7800 * densityScale);
      const cloudGlyphs = [3, 0, 1, 8, digitGlyph(8), digitGlyph(9)];
      for (let i = 0; i < cloudSamples; i++) {
        const y = 1.0 - (i / (cloudSamples - 1)) * 2.0;
        const radAtY = Math.sqrt(Math.max(0.0, 1.0 - y * y));
        const theta = goldenAngle * i + randRange(-0.04, 0.04);
        const nx = Math.cos(theta) * radAtY;
        const ny = y;
        const nz = Math.sin(theta) * radAtY;

        const cNoise = fbm3(nx * 3.6 + 7.3, ny * 3.6 + 1.1, nz * 3.6 + 5.2, 4);
        if (cNoise < 0.59) continue;

        const r = 1.032 + randRange(-0.004, 0.006);
        const density = clamp((cNoise - 0.59) / 0.24, 0.25, 1.0);
        const cg = cloudGlyphs[(rand() * cloudGlyphs.length) | 0];
        pos.push(nx * r, ny * r, nz * r);
        moonNormDisp.push(nx, ny, nz, 0.0);
        earthCol.push(0.95, 0.97, 1.0);
        moonCol.push(0.88, 0.92, 0.98);
        glyphMeta.push(cg, cg, 0.55 * density, 0.25);
        extra.push(randRange(1.6, 2.4) * (0.75 + 0.35 * density), density, rand(), 1.0);
      }

      // --- LAYER 2: Earth Fresnel Atmosphere Halo (r = 1.055 - 1.11) ---
      const haloSamples = Math.round(2100 * densityScale);
      for (let i = 0; i < haloSamples; i++) {
        const y = 1.0 - (i / (haloSamples - 1)) * 2.0;
        const radAtY = Math.sqrt(Math.max(0.0, 1.0 - y * y));
        const theta = goldenAngle * i + randRange(-0.08, 0.08);
        const nx = Math.cos(theta) * radAtY;
        const ny = y;
        const nz = Math.sin(theta) * radAtY;
        const r = randRange(1.055, 1.11);
        const c = lerp3(oceanBright, atmoCyan, rand());
        const hg = rand() < 0.55 ? 0 : 1;

        pos.push(nx * r, ny * r, nz * r);
        moonNormDisp.push(nx, ny, nz, 0.0);
        earthCol.push(c[0], c[1], c[2]);
        moonCol.push(atmoCyan[0], atmoCyan[1], atmoCyan[2]);
        glyphMeta.push(hg, hg, randRange(0.75, 1.25), 0.2);
        extra.push(randRange(1.8, 2.8), 0.0, rand(), 2.0);
      }

      // --- LAYER 3: Moon Orbiting Luminous Dust Motes (r = 1.22 - 1.98) ---
      const dustCount = Math.round(620 * densityScale);
      const dustGlyphs = [0, 1, 4, 5, digitGlyph(1), digitGlyph(2), digitGlyph(3)];
      for (let i = 0; i < dustCount; i++) {
        const u = randRange(-0.75, 0.75);
        const phi = rand() * Math.PI * 2.0;
        const s = Math.sqrt(Math.max(0.0, 1.0 - u * u));
        const r = randRange(1.22, 1.98);
        const px = s * Math.cos(phi) * r;
        const py = u * r * 0.65;
        const pz = s * Math.sin(phi) * r;
        const c = lerp3([0.55, 0.64, 0.85], [0.92, 0.95, 1.0], rand());
        const dg = dustGlyphs[(rand() * dustGlyphs.length) | 0];

        pos.push(px, py, pz);
        moonNormDisp.push(px / r, py / r, pz / r, 0.0);
        earthCol.push(c[0], c[1], c[2]);
        moonCol.push(c[0], c[1], c[2]);
        glyphMeta.push(dg, dg, randRange(0.7, 1.2), randRange(0.7, 1.2));
        extra.push(randRange(1.3, 2.1), randRange(0.08, 0.18), rand(), 3.0);
      }

      // Earth Fresnel aura strands
      const linePos = [];
      const lineCol = [];
      const lineMeta = [];
      const strandCount = Math.round(780 * densityScale);
      for (let i = 0; i < strandCount; i++) {
        const u = rand() * 2.0 - 1.0;
        const theta = rand() * Math.PI * 2.0;
        const s = Math.sqrt(Math.max(0.0, 1.0 - u * u));
        const nx = s * Math.cos(theta);
        const ny = u;
        const nz = s * Math.sin(theta);

        const tx = -Math.sin(theta);
        const tz = Math.cos(theta);
        const r0 = randRange(1.052, 1.085);
        const r1 = r0 + randRange(0.012, 0.032);
        const tangLen = randRange(0.04, 0.11);

        const p1x = nx * r0;
        const p1y = ny * r0;
        const p1z = nz * r0;
        const p2x = nx * r1 + tx * tangLen;
        const p2y = ny * r1 + randRange(-0.03, 0.03);
        const p2z = nz * r1 + tz * tangLen;

        const c = lerp3(oceanBright, atmoCyan, rand());
        linePos.push(p1x, p1y, p1z, p2x, p2y, p2z);
        lineCol.push(c[0], c[1], c[2], 0.24, c[0], c[1], c[2], 0.0);
        lineMeta.push(nx, ny, nz, 0.0);
        lineMeta.push(nx, ny, nz, 0.0);
      }

      return {
        pos, moonNormDisp, earthCol, moonCol, glyphMeta, extra,
        surfaceCount,
        totalCount: pos.length / 3,
        linePos, lineCol, lineMeta, lineCount: linePos.length / 3
      };
    }

    // =========================================================================
    // 4C. SHADER 3D VOLUMETRIC LUMINOUS POINT-CLOUD & FILAMENT LINES (WEBGL 1.0)
    // =========================================================================
    const cosmicPointProg = createProgram(
      `
      attribute vec3 aPos;
      attribute vec3 aNorm;
      attribute vec3 aCol;
      attribute vec3 aAuxCol;
      attribute vec4 aParams; // x=size, y=glyphIdx, z=glowWeight, w=phase
      attribute vec4 aMeta;   // object-specific packed metadata

      uniform mat4 uMVP;
      uniform vec3 uCamPos;
      uniform float uTime;
      uniform float uDpr;
      uniform float uPassMode;
      uniform float uSizeScale;
      uniform float uObjectMode; // 0=stars, 1=galaxy, 2=earth, 3=moon
      uniform float uAlpha;
      uniform float uScale;
      uniform vec3 uOffset;
      uniform float uEdgeDisperse;
      uniform float uWarp;
      uniform float uWarpDir;

      varying vec3 vCol;
      varying float vGlyph;
      varying float vAlpha;
      varying float vGlow;
      varying float vDepthGlow;

      mat2 rot2(float a) {
        float c = cos(a);
        float s = sin(a);
        return mat2(c, -s, s, c);
      }

      void main() {
        vec3 p = aPos;
        vec3 n = aNorm;
        vec3 baseCol = aCol;
        float glyph = aParams.y;
        float glow = aParams.z;
        float alpha = uAlpha;
        float sizeMul = 1.0;

        if (uObjectMode < 0.5) {
          // --- MODE 0: 3D Parallax Background Starfield + 3D Warp ---
          float tw = 0.72 + 0.28 * sin(uTime * 1.9 + aParams.w * 40.0);
          alpha *= tw;
          if (uWarp > 0.005) {
            float zSpan = 28.0;
            float zShift = mod(p.z + uTime * 11.5 * uWarpDir * aMeta.y + 14.0, zSpan) - 14.0;
            p.z = mix(p.z, zShift, uWarp);
            p.xy *= mix(1.0, 0.58, uWarp);
            glow += uWarp * 0.9;
            sizeMul = 1.0 + uWarp * 0.42;
          }
        } else if (uObjectMode < 1.5) {
          // --- MODE 1: 3D Volumetric Spiral Galaxy ---
          float spin = uTime * aMeta.y;
          p.xz = rot2(-spin) * p.xz;
          // Intrinsic 3D tilt matching scenic view
          p.yz = rot2(0.74) * p.yz;
          p.xy = rot2(-0.18) * p.xy;

          p *= uScale;
          if (uEdgeDisperse > 0.001) {
            vec3 outDir = normalize(p + vec3(0.001, 0.02, 0.001));
            p += outDir * (uEdgeDisperse * uEdgeDisperse * aMeta.z * 2.2);
            p.z += uEdgeDisperse * 1.8 * (1.0 - aMeta.w);
            glow += uEdgeDisperse * 0.55;
          }
          p += uOffset;

          float tw = 0.88 + 0.12 * sin(uTime * 2.2 + aParams.w * 28.0);
          baseCol *= tw;
        } else if (uObjectMode < 2.5) {
          // --- MODE 2: 3D Layered Earth (Surface r=1.0, Clouds r=1.032, Fresnel Halo r=1.055..1.11) ---
          float layer = aMeta.x;
          float spinRate = layer < 0.5 ? -0.090 : (layer < 1.5 ? -0.135 : -0.050);
          float spin = uTime * spinRate;
          p.xz = rot2(spin) * p.xz;
          n.xz = rot2(spin) * n.xz;

          // 23.4 deg axial tilt
          p.xy = rot2(0.4084) * p.xy;
          n.xy = rot2(0.4084) * n.xy;

          // Gentle concentric layer assembly during emergence
          float layerExpand = 1.0 + (1.0 - clamp(uScale, 0.0, 1.0)) * (layer * 0.14);
          p *= uScale * layerExpand;

          if (uEdgeDisperse > 0.001) {
            vec3 tang = normalize(cross(n, vec3(0.0, 1.0, 0.0)) + vec3(0.001));
            p += (n * (0.35 + 0.75 * fract(aMeta.z * 7.3)) + tang * 0.45) * (uEdgeDisperse * uEdgeDisperse * 1.25);
            sizeMul *= mix(1.0, 0.65, uEdgeDisperse);
          }
          p += uOffset;

          vec3 sunDir = normalize(vec3(-0.72, 0.24, 0.65));
          float ndotl = dot(n, sunDir);
          float dayLit = smoothstep(-0.18, 0.34, ndotl);
          vec3 viewDir = normalize(uCamPos - p);
          float ndotv = clamp(dot(n, viewDir), 0.0, 1.0);
          float fresnel = pow(1.0 - ndotv, 2.8);

          if (layer < 0.5) {
            // Surface + night city lights (#ffb84d)
            vec3 dayCol = aCol * (0.24 + 0.88 * dayLit);
            vec3 nightBase = aCol * 0.08 + vec3(0.015, 0.032, 0.105);
            baseCol = mix(nightBase, dayCol, dayLit);

            float cityMask = aMeta.y;
            float nightCity = smoothstep(0.06, -0.22, ndotl) * cityMask;
            if (nightCity > 0.02) {
              float flicker = 0.85 + 0.15 * sin(uTime * 3.0 + aParams.w * 42.0);
              baseCol = mix(baseCol, aAuxCol * (1.15 * flicker), nightCity);
              glow += nightCity * 1.45;
              sizeMul *= (1.0 + nightCity * 0.22);
            }
            alpha *= mix(0.45, 1.0, dayLit) + nightCity * 0.55;
            // Subtle grazing rim polish
            baseCol += vec3(0.24, 0.58, 1.0) * fresnel * dayLit * 0.22;
          } else if (layer < 1.5) {
            // Floating parallax cloud layer
            baseCol = aCol * (0.16 + 0.92 * dayLit) + vec3(0.35, 0.60, 1.0) * fresnel * 0.20;
            alpha *= (0.10 + 0.68 * dayLit) * (0.45 + 0.55 * aMeta.y);
            glow *= (0.25 + 0.90 * dayLit);
          } else {
            // View-space Fresnel atmosphere halo
            float sunSide = 0.28 + 0.72 * smoothstep(-0.28, 0.45, ndotl);
            float rimMask = pow(1.0 - ndotv, 2.15) * smoothstep(0.02, 0.35, 1.0 - ndotv);
            baseCol = mix(aCol, aAuxCol, fresnel);
            alpha *= rimMask * sunSide * 0.92;
            glow = (0.85 + 0.65 * fresnel) * sunSide;
          }
        } else {
          // --- MODE 3: 3D Cratered Moon + Orbiting Lunar Dust ---
          float layer = aMeta.x;
          if (layer < 0.5) {
            float spin = uTime * -0.060;
            p.xz = rot2(spin) * p.xz;
            n.xz = rot2(spin) * n.xz;
            p.xy = rot2(0.117) * p.xy;
            n.xy = rot2(0.117) * n.xy;

            p *= uScale;
            if (uEdgeDisperse > 0.001) {
              vec3 tang = normalize(cross(n, vec3(0.0, 1.0, 0.0)) + vec3(0.001));
              p += (n * (0.35 + 0.75 * fract(aMeta.w * 7.3)) + tang * 0.45) * (uEdgeDisperse * uEdgeDisperse * 1.25);
              sizeMul *= mix(1.0, 0.65, uEdgeDisperse);
            }
            p += uOffset;

            vec3 sunDir = normalize(vec3(-0.72, 0.24, 0.65));
            float ndotl = dot(n, sunDir);
            float phaseLit = smoothstep(-0.18, 0.36, ndotl);
            vec3 viewDir = normalize(uCamPos - p);
            float ndotv = clamp(dot(n, viewDir), 0.0, 1.0);
            float rimLight = pow(1.0 - ndotv, 2.6) * smoothstep(-0.25, 0.40, ndotl);

            vec3 litCol = aCol * (0.14 + 0.96 * phaseLit) + aAuxCol * rimLight * 0.52;
            baseCol = litCol;
            alpha *= (0.18 + 0.82 * phaseLit) + rimLight * 0.40;
            glow = aParams.z * (0.35 + 0.75 * phaseLit) + rimLight * 0.85;
          } else {
            // Slowly orbiting lunar dust motes
            float orbitAng = uTime * aMeta.y;
            p.xz = rot2(orbitAng) * p.xz;
            p.y += sin(uTime * 0.8 + aMeta.z * 12.0) * 0.05;
            p = p * uScale + uOffset;
            float tw = 0.55 + 0.45 * sin(uTime * 2.0 + aMeta.z * 30.0);
            alpha *= tw * 0.68 * (1.0 - uEdgeDisperse * 0.7);
          }
        }

        gl_Position = uMVP * vec4(p, 1.0);
        float wDepth = max(gl_Position.w, 0.55);
        float rawSize = (aParams.x * uDpr * 13.8 * uSizeScale * sizeMul) / wDepth;
        float depthGlow = smoothstep(2.6, 8.2, wDepth);
        float visGate = smoothstep(0.01, 0.08, alpha);

        gl_PointSize = clamp(rawSize * (1.0 + uPassMode * depthGlow * 0.35), 1.5, 58.0) * visGate;

        vCol = baseCol;
        vGlyph = glyph;
        vAlpha = alpha;
        vGlow = glow;
        vDepthGlow = depthGlow;
      }
      `,
      `
      precision highp float;

      uniform sampler2D uAtlas;
      uniform float uGlyphCount;
      uniform float uPassMode;

      varying vec3 vCol;
      varying float vGlyph;
      varying float vAlpha;
      varying float vGlow;
      varying float vDepthGlow;

      void main() {
        if (vAlpha < 0.015) discard;

        float idx = floor(vGlyph + 0.5);
        float u = (idx + mix(0.04, 0.96, gl_PointCoord.x)) / uGlyphCount;
        float v = mix(0.04, 0.96, gl_PointCoord.y);
        float sampleA = texture2D(uAtlas, vec2(u, v)).a;

        if (uPassMode < 0.5) {
          float crisp = smoothstep(0.24, 0.60, sampleA);
          if (crisp < 0.16) discard;
          vec3 coreCol = mix(vCol, vec3(1.0, 0.98, 1.0), crisp * 0.18 * clamp(vGlow, 0.0, 1.5));
          gl_FragColor = vec4(coreCol, crisp * clamp(vAlpha, 0.0, 1.0));
        } else {
          vec2 c = gl_PointCoord - 0.5;
          float radialGlow = exp(-dot(c, c) * (7.2 - vDepthGlow * 2.2));
          float halo = max(sampleA * 0.55, radialGlow * 0.60);
          float a = halo * clamp(vAlpha, 0.0, 1.0) * vGlow * (0.24 + 0.14 * vDepthGlow);
          if (a < 0.004) discard;
          gl_FragColor = vec4(vCol, a);
        }
      }
      `,
      ["aPos", "aNorm", "aCol", "aAuxCol", "aParams", "aMeta"]
    );

    const planetPointProg = createProgram(
      `
      attribute vec3 aPos;
      attribute vec4 aMoonNormDisp; // xyz = moon normal, w = radial crater displacement
      attribute vec3 aEarthCol;
      attribute vec3 aMoonCol;
      attribute vec4 aGlyphMeta;    // x=earthGlyph, y=moonGlyph, z=earthGlow, w=moonGlow
      attribute vec4 aExtra;        // x=size, y=cityMask/density, z=morphSeed, w=layerType

      uniform mat4 uMVP;
      uniform vec3 uCamPos;
      uniform float uTime;
      uniform float uPlanetSpin;
      uniform float uCloudSpin;
      uniform float uDpr;
      uniform float uPassMode;
      uniform float uSizeScale;
      uniform float uAlpha;
      uniform float uScale;
      uniform float uMorph; // 0.0 = Earth, 1.0 = Moon (morph langsung di tempat)
      uniform float uEdgeDisperse;

      varying vec3 vCol;
      varying float vGlyph;
      varying float vAlpha;
      varying float vGlow;
      varying float vDepthGlow;

      mat2 rot2(float a) {
        float c = cos(a);
        float s = sin(a);
        return mat2(c, -s, s, c);
      }

      void main() {
        float layer = aExtra.w;
        vec3 p = aPos;
        vec3 baseCol = aEarthCol;
        float glyph = aGlyphMeta.x;
        float glow = aGlyphMeta.z;
        float alpha = uAlpha;
        float sizeMul = 1.0;

        float tilt = mix(0.4084, 0.117, uMorph);
        vec3 sunDir = normalize(vec3(-0.72, 0.24, 0.65));

        if (layer < 0.5) {
          // --- LAYER 0: Unified Earth <-> Moon Surface Morph in Place ---
          float rawW = clamp((uMorph * 1.44 - 0.22) + (aExtra.z - 0.5) * 0.40, 0.0, 1.0);
          float lm = smoothstep(0.0, 1.0, rawW);
          lm = mix(uMorph, lm, sin(uMorph * 3.14159265));
          float wavePeak = 4.0 * lm * (1.0 - lm);

          float radius = 1.0 + aMoonNormDisp.w * lm;
          p = aPos * radius;
          vec3 en = aPos;
          vec3 mn = aMoonNormDisp.xyz;

          // Spin & axial tilt synchronized across the same sphere
          p.xz = rot2(-uPlanetSpin) * p.xz;
          en.xz = rot2(-uPlanetSpin) * en.xz;
          mn.xz = rot2(-uPlanetSpin) * mn.xz;
          p.xy = rot2(tilt) * p.xy;
          en.xy = rot2(tilt) * en.xy;
          mn.xy = rot2(tilt) * mn.xy;

          p *= uScale;
          if (uEdgeDisperse > 0.001) {
            vec3 nDisp = normalize(mix(en, mn, lm));
            vec3 tang = normalize(cross(nDisp, vec3(0.0, 1.0, 0.0)) + vec3(0.001));
            p += (nDisp * (0.35 + 0.75 * fract(aExtra.z * 7.3)) + tang * 0.45) * (uEdgeDisperse * uEdgeDisperse * 1.25);
            sizeMul *= mix(1.0, 0.65, uEdgeDisperse);
          }

          vec3 viewDir = normalize(uCamPos - p);

          // Earth shading + warm gold night city lights (#ffb84d)
          float eNdotl = dot(en, sunDir);
          float eDay = smoothstep(-0.18, 0.34, eNdotl);
          float eNdotv = clamp(dot(en, viewDir), 0.0, 1.0);
          float eFresnel = pow(1.0 - eNdotv, 2.8);
          vec3 eLit = mix(aEarthCol * 0.08 + vec3(0.015, 0.032, 0.105), aEarthCol * (0.24 + 0.88 * eDay), eDay);
          float nightCity = smoothstep(0.06, -0.22, eNdotl) * aExtra.y;
          float eGlow = aGlyphMeta.z;
          float eAlpha = mix(0.45, 1.0, eDay) + nightCity * 0.55;
          if (nightCity > 0.02) {
            float flicker = 0.85 + 0.15 * sin(uTime * 3.0 + aExtra.z * 42.0);
            eLit = mix(eLit, vec3(1.0, 0.722, 0.302) * (1.15 * flicker), nightCity);
            eGlow += nightCity * 1.45;
            sizeMul *= mix(1.0, 1.0 + nightCity * 0.22, 1.0 - lm);
          }
          eLit += vec3(0.24, 0.58, 1.0) * eFresnel * eDay * 0.22;

          // Moon crater relief shading + silver-blue rim light
          float mNdotl = dot(mn, sunDir);
          float mPhase = smoothstep(-0.18, 0.36, mNdotl);
          float mNdotv = clamp(dot(mn, viewDir), 0.0, 1.0);
          float mRim = pow(1.0 - mNdotv, 2.6) * smoothstep(-0.25, 0.40, mNdotl);
          vec3 mLit = aMoonCol * (0.14 + 0.96 * mPhase) + vec3(0.75, 0.86, 1.0) * mRim * 0.52;
          float mAlpha = (0.18 + 0.82 * mPhase) + mRim * 0.40;
          float mGlow = aGlyphMeta.w * (0.35 + 0.75 * mPhase) + mRim * 0.85;

          baseCol = mix(eLit, mLit, lm);
          alpha *= mix(eAlpha, mAlpha, lm);
          glow = mix(eGlow, mGlow, lm) + wavePeak * 0.55;
          sizeMul *= (1.0 + wavePeak * 0.14);

          if (aGlyphMeta.x >= 9.0 && aGlyphMeta.y >= 9.0) {
            glyph = floor(mix(aGlyphMeta.x, aGlyphMeta.y, lm) + 0.5);
          } else {
            glyph = lm < 0.5 ? aGlyphMeta.x : aGlyphMeta.y;
          }
        } else if (layer < 1.5) {
          // --- LAYER 1: Earth Floating Clouds (fade out smoothly during morph -> Moon) ---
          float cloudFade = 1.0 - smoothstep(0.0, 0.72, uMorph);
          vec3 n = aMoonNormDisp.xyz;
          p.xz = rot2(-uCloudSpin) * p.xz;
          n.xz = rot2(-uCloudSpin) * n.xz;
          p.xy = rot2(tilt) * p.xy;
          n.xy = rot2(tilt) * n.xy;

          float layerExpand = (1.0 + (1.0 - clamp(uScale, 0.0, 1.0)) * 0.14) * (1.0 + uMorph * 0.04);
          p *= uScale * layerExpand;

          float ndotl = dot(n, sunDir);
          float dayLit = smoothstep(-0.18, 0.34, ndotl);
          vec3 viewDir = normalize(uCamPos - p);
          float fresnel = pow(1.0 - clamp(dot(n, viewDir), 0.0, 1.0), 2.8);

          baseCol = aEarthCol * (0.16 + 0.92 * dayLit) + vec3(0.35, 0.60, 1.0) * fresnel * 0.20;
          alpha *= (0.10 + 0.68 * dayLit) * (0.45 + 0.55 * aExtra.y) * cloudFade;
          glow *= (0.25 + 0.90 * dayLit) * cloudFade;
        } else if (layer < 2.5) {
          // --- LAYER 2: Earth Fresnel Atmosphere Halo (fades out cleanly during morph -> Moon) ---
          float haloFade = 1.0 - smoothstep(0.0, 0.65, uMorph);
          vec3 n = aMoonNormDisp.xyz;
          p.xz = rot2(-uPlanetSpin * 0.6) * p.xz;
          n.xz = rot2(-uPlanetSpin * 0.6) * n.xz;
          p.xy = rot2(tilt) * p.xy;
          n.xy = rot2(tilt) * n.xy;

          float layerExpand = 1.0 + (1.0 - clamp(uScale, 0.0, 1.0)) * 0.28;
          p *= uScale * layerExpand;

          float ndotl = dot(n, sunDir);
          float sunSide = 0.28 + 0.72 * smoothstep(-0.28, 0.45, ndotl);
          vec3 viewDir = normalize(uCamPos - p);
          float ndotv = clamp(dot(n, viewDir), 0.0, 1.0);
          float fresnel = pow(1.0 - ndotv, 2.8);
          float rimMask = pow(1.0 - ndotv, 2.15) * smoothstep(0.02, 0.35, 1.0 - ndotv);

          baseCol = mix(aEarthCol, aMoonCol, fresnel);
          alpha *= rimMask * sunSide * 0.92 * haloFade;
          glow = (0.85 + 0.65 * fresnel) * sunSide * haloFade;
        } else {
          // --- LAYER 3: Moon Orbiting Dust Motes (fade in smoothly during morph -> Moon) ---
          float dustFade = smoothstep(0.30, 1.0, uMorph);
          float orbitAng = uTime * aExtra.y;
          p.xz = rot2(orbitAng) * p.xz;
          p.y += sin(uTime * 0.8 + aExtra.z * 12.0) * 0.05;
          p *= uScale;
          float tw = 0.55 + 0.45 * sin(uTime * 2.0 + aExtra.z * 30.0);
          baseCol = aMoonCol;
          glyph = aGlyphMeta.y;
          alpha *= tw * 0.68 * dustFade * (1.0 - uEdgeDisperse * 0.7);
          glow = aGlyphMeta.w * dustFade;
        }

        gl_Position = uMVP * vec4(p, 1.0);
        float wDepth = max(gl_Position.w, 0.55);
        float rawSize = (aExtra.x * uDpr * 13.8 * uSizeScale * sizeMul) / wDepth;
        float depthGlow = smoothstep(2.6, 8.2, wDepth);
        float visGate = smoothstep(0.01, 0.08, alpha);

        gl_PointSize = clamp(rawSize * (1.0 + uPassMode * depthGlow * 0.35), 1.5, 58.0) * visGate;

        vCol = baseCol;
        vGlyph = glyph;
        vAlpha = alpha;
        vGlow = glow;
        vDepthGlow = depthGlow;
      }
      `,
      `
      precision highp float;

      uniform sampler2D uAtlas;
      uniform float uGlyphCount;
      uniform float uPassMode;

      varying vec3 vCol;
      varying float vGlyph;
      varying float vAlpha;
      varying float vGlow;
      varying float vDepthGlow;

      void main() {
        if (vAlpha < 0.015) discard;

        float idx = floor(vGlyph + 0.5);
        float u = (idx + mix(0.04, 0.96, gl_PointCoord.x)) / uGlyphCount;
        float v = mix(0.04, 0.96, gl_PointCoord.y);
        float sampleA = texture2D(uAtlas, vec2(u, v)).a;

        if (uPassMode < 0.5) {
          float crisp = smoothstep(0.24, 0.60, sampleA);
          if (crisp < 0.16) discard;
          vec3 coreCol = mix(vCol, vec3(1.0, 0.98, 1.0), crisp * 0.18 * clamp(vGlow, 0.0, 1.5));
          gl_FragColor = vec4(coreCol, crisp * clamp(vAlpha, 0.0, 1.0));
        } else {
          vec2 c = gl_PointCoord - 0.5;
          float radialGlow = exp(-dot(c, c) * (7.2 - vDepthGlow * 2.2));
          float halo = max(sampleA * 0.55, radialGlow * 0.60);
          float a = halo * clamp(vAlpha, 0.0, 1.0) * vGlow * (0.24 + 0.14 * vDepthGlow);
          if (a < 0.004) discard;
          gl_FragColor = vec4(vCol, a);
        }
      }
      `,
      ["aPos", "aMoonNormDisp", "aEarthCol", "aMoonCol", "aGlyphMeta", "aExtra"]
    );

    const cosmicLineProg = createProgram(
      `
      attribute vec3 aPos;
      attribute vec4 aCol;
      attribute vec4 aMeta;

      uniform mat4 uMVP;
      uniform vec3 uCamPos;
      uniform float uTime;
      uniform float uObjectMode; // 0=warp streaks, 1=galaxy filaments, 2=earth atmosphere strands
      uniform float uAlpha;
      uniform float uScale;
      uniform vec3 uOffset;
      uniform float uEdgeDisperse;
      uniform float uWarp;
      uniform float uWarpDir;

      varying vec4 vCol;

      mat2 rot2(float a) {
        float c = cos(a);
        float s = sin(a);
        return mat2(c, -s, s, c);
      }

      void main() {
        vec3 p = aPos;
        float alpha = aCol.a * uAlpha;

        if (uObjectMode < 0.5) {
          // 3D warp starfield streaks
          float zSpan = 24.0;
          float zShift = mod(p.z + uTime * 15.0 * uWarpDir * aMeta.y + 12.0, zSpan) - 12.0;
          p.z = zShift - aMeta.w * (1.2 + uWarp * 1.8) * uWarpDir;
          alpha *= uWarp;
        } else if (uObjectMode < 1.5) {
          // Galaxy differential spiral gravity filaments
          float spin = uTime * aMeta.y;
          p.xz = rot2(-spin) * p.xz;
          p.yz = rot2(0.74) * p.yz;
          p.xy = rot2(-0.18) * p.xy;
          p *= uScale;
          if (uEdgeDisperse > 0.001) {
            p += normalize(p + vec3(0.001, 0.02, 0.001)) * (uEdgeDisperse * uEdgeDisperse * aMeta.z * 1.8);
          }
          p += uOffset;
        } else {
          // Earth Fresnel atmospheric aura strands
          float spin = uTime * -0.050;
          p.xz = rot2(spin) * p.xz;
          vec3 n = aMeta.xyz;
          n.xz = rot2(spin) * n.xz;
          p.xy = rot2(0.4084) * p.xy;
          n.xy = rot2(0.4084) * n.xy;

          p = p * (uScale * (1.0 + (1.0 - clamp(uScale, 0.0, 1.0)) * 0.22)) + uOffset;
          vec3 viewDir = normalize(uCamPos - p);
          float fresnel = pow(1.0 - clamp(dot(n, viewDir), 0.0, 1.0), 2.1);
          vec3 sunDir = normalize(vec3(-0.72, 0.24, 0.65));
          float sunSide = 0.25 + 0.75 * smoothstep(-0.25, 0.45, dot(n, sunDir));
          alpha *= fresnel * sunSide * (1.0 - uEdgeDisperse);
        }

        gl_Position = uMVP * vec4(p, 1.0);
        vCol = vec4(aCol.rgb, alpha);
      }
      `,
      `
      precision mediump float;
      varying vec4 vCol;

      void main() {
        if (vCol.a < 0.004) discard;
        gl_FragColor = vCol;
      }
      `,
      ["aPos", "aCol", "aMeta"]
    );

    // =========================================================================
    // 5. UPLOAD BUFFER GEOMETRI KE GPU (DENGAN KEPADATAN ADAPTIF MOBILE/DESKTOP)
    // =========================================================================
    function makeVBO(data) {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      return buf;
    }

    const isCompactDevice =
      Math.min(window.innerWidth, window.innerHeight) < 700 ||
      /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    const densityScale = isCompactDevice ? 0.62 : 1.0;

    const lilyData = buildLilyGeometry();
    const lilyBufs = {
      asciiPos: makeVBO(lilyData.asciiPos),
      asciiCol: makeVBO(lilyData.asciiCol),
      asciiSize: makeVBO(lilyData.asciiSize),
      asciiGlyph: makeVBO(lilyData.asciiGlyph),
      asciiPhase: makeVBO(lilyData.asciiPhase),
      asciiGlow: makeVBO(lilyData.asciiGlow),
      asciiScatter: makeVBO(lilyData.asciiScatter),
      asciiCount: lilyData.asciiCount,

      haloPos: makeVBO(lilyData.haloPos),
      haloCol: makeVBO(lilyData.haloCol),
      haloPhase: makeVBO(lilyData.haloPhase),
      haloCount: lilyData.haloCount,

      connPos: makeVBO(lilyData.connPos),
      connCol: makeVBO(lilyData.connCol),
      connPhase: makeVBO(lilyData.connPhase),
      connCount: lilyData.connCount
    };

    function uploadCosmicPoints(data) {
      return {
        pos: makeVBO(data.pos),
        norm: makeVBO(data.norm),
        col: makeVBO(data.col),
        aux: makeVBO(data.aux),
        params: makeVBO(data.params),
        meta: makeVBO(data.meta)
      };
    }

    const starData = buildStarfieldGeometry(densityScale);
    const starBufs = Object.assign(uploadCosmicPoints(starData), {
      count: starData.count,
      linePos: makeVBO(starData.linePos),
      lineCol: makeVBO(starData.lineCol),
      lineMeta: makeVBO(starData.lineMeta),
      lineCount: starData.lineCount
    });

    const galaxyData = buildGalaxyGeometry(densityScale);
    const galaxyBufs = Object.assign(uploadCosmicPoints(galaxyData), {
      count: galaxyData.count,
      linePos: makeVBO(galaxyData.linePos),
      lineCol: makeVBO(galaxyData.lineCol),
      lineMeta: makeVBO(galaxyData.lineMeta),
      lineCount: galaxyData.lineCount
    });

    const planetData = buildPlanetGeometry(densityScale);
    const planetBufs = {
      pos: makeVBO(planetData.pos),
      moonNormDisp: makeVBO(planetData.moonNormDisp),
      earthCol: makeVBO(planetData.earthCol),
      moonCol: makeVBO(planetData.moonCol),
      glyphMeta: makeVBO(planetData.glyphMeta),
      extra: makeVBO(planetData.extra),
      surfaceCount: planetData.surfaceCount,
      totalCount: planetData.totalCount,
      linePos: makeVBO(planetData.linePos),
      lineCol: makeVBO(planetData.lineCol),
      lineMeta: makeVBO(planetData.lineMeta),
      lineCount: planetData.lineCount
    };

    // =========================================================================
    // 6. MATRIKS KAMERA 3D & KONTROL ORBIT INTERAKTIF (DESKTOP + MOBILE)
    // =========================================================================
    function mat4Perspective(fov, aspect, near, far) {
      const f = 1.0 / Math.tan(fov / 2);
      const nf = 1.0 / (near - far);
      return new Float32Array([
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + near) * nf, -1,
        0, 0, 2 * far * near * nf, 0
      ]);
    }

    function mat4LookAt(eye, center, up) {
      const z = norm(sub(eye, center));
      const x = norm(cross(up, z));
      const y = cross(z, x);
      return new Float32Array([
        x[0], y[0], z[0], 0,
        x[1], y[1], z[1], 0,
        x[2], y[2], z[2], 0,
        -dot(x, eye), -dot(y, eye), -dot(z, eye), 1
      ]);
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

    const SCENE_PRESETS = {
      lily:   { yaw: 0.0,  pitch: 0.03, dist: 4.65, targetY: -0.10, fovDeg: 40 },
      galaxy: { yaw: 0.08, pitch: 0.14, dist: 3.60, targetY: 0.0,   fovDeg: 46 },
      earth:  { yaw: 0.0,  pitch: 0.06, dist: 3.65, targetY: 0.0,   fovDeg: 42 },
      moon:   { yaw: -0.05, pitch: 0.05, dist: 3.60, targetY: 0.0,  fovDeg: 42 }
    };

    let yaw = SCENE_PRESETS.lily.yaw;
    let pitch = SCENE_PRESETS.lily.pitch;
    let dist = SCENE_PRESETS.lily.dist;
    let targetYaw = yaw;
    let targetPitch = pitch;
    let targetDist = dist;
    let camTargetY = SCENE_PRESETS.lily.targetY;
    let camFovDeg = SCENE_PRESETS.lily.fovDeg;

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let pinchStartDist = 0;
    let pinchStartZoom = dist;

    canvas.addEventListener("pointerdown", (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      targetYaw -= dx * 0.0065;
      targetPitch = clamp(targetPitch + dy * 0.0055, -0.92, 0.92);
    });

    canvas.addEventListener("pointerup", () => {
      dragging = false;
    });

    canvas.addEventListener("pointercancel", () => {
      dragging = false;
    });

    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        targetDist = clamp(targetDist + e.deltaY * 0.0024, 1.9, 8.0);
      },
      { passive: false }
    );

    canvas.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length === 2) {
          dragging = false;
          pinchStartDist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          );
          pinchStartZoom = targetDist;
        }
      },
      { passive: true }
    );

    canvas.addEventListener(
      "touchmove",
      (e) => {
        if (e.touches.length === 2 && pinchStartDist > 0) {
          const curDist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          );
          const ratio = pinchStartDist / Math.max(curDist, 10);
          targetDist = clamp(pinchStartZoom * ratio, 1.9, 8.0);
        }
      },
      { passive: true }
    );

    // =========================================================================
    // 7. KONTROL LAGU LATAR (#bgMusic & #audioToggle)
    // =========================================================================
    const bgMusic = document.getElementById("bgMusic");
    const audioBtn = document.getElementById("audioToggle");
    const TARGET_AUDIO_VOL = 0.45;
    let audioEnabled = false;
    let userMuted = false;
    let audioAvailable = Boolean(bgMusic);
    let audioFadeRaf = 0;

    function updateAudioBtnUI(isPlaying) {
      if (!audioBtn) return;
      audioBtn.textContent = isPlaying ? "♪ on" : "♪ off";
      audioBtn.classList.toggle("playing", isPlaying);
    }

    function fadeAudioTo(targetVol, durationMs, onDone) {
      if (!bgMusic) return;
      if (audioFadeRaf) cancelAnimationFrame(audioFadeRaf);

      const startVol = clamp(bgMusic.volume, 0, 1);
      const startTime = performance.now();

      function step(now) {
        const p = clamp((now - startTime) / Math.max(durationMs, 1), 0, 1);
        const eased = easeInOutCubic(p);
        bgMusic.volume = clamp(lerp(startVol, targetVol, eased), 0, 1);
        if (p < 1) {
          audioFadeRaf = requestAnimationFrame(step);
        } else {
          audioFadeRaf = 0;
          if (typeof onDone === "function") onDone();
        }
      }
      audioFadeRaf = requestAnimationFrame(step);
    }

    function startMusic(isManual) {
      if (!bgMusic || !audioAvailable) return;
      if (!isManual && userMuted) return;
      if (bgMusic.paused) bgMusic.volume = 0;

      try {
        const playPromise = bgMusic.play();
        if (playPromise && typeof playPromise.then === "function") {
          playPromise
            .then(() => {
              audioEnabled = true;
              updateAudioBtnUI(true);
              fadeAudioTo(TARGET_AUDIO_VOL, 1500);
            })
            .catch(() => {
              audioEnabled = false;
              updateAudioBtnUI(false);
            });
        } else {
          audioEnabled = true;
          updateAudioBtnUI(true);
          fadeAudioTo(TARGET_AUDIO_VOL, 1500);
        }
      } catch (_err) {
        audioEnabled = false;
        updateAudioBtnUI(false);
      }
    }

    function stopMusic() {
      userMuted = true;
      audioEnabled = false;
      updateAudioBtnUI(false);
      fadeAudioTo(0, 600, () => {
        if (!audioEnabled && bgMusic && !bgMusic.paused) {
          bgMusic.pause();
        }
      });
    }

    if (bgMusic) {
      bgMusic.addEventListener("error", () => {
        audioAvailable = false;
        audioEnabled = false;
        updateAudioBtnUI(false);
      });
    }

    if (audioBtn) {
      audioBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!audioAvailable) return;
        if (audioEnabled) {
          stopMusic();
        } else {
          userMuted = false;
          startMusic(true);
        }
      });
    }

    function handleFirstInteraction(e) {
      if (audioBtn && e && e.target === audioBtn) return;
      if (!audioEnabled && !userMuted && audioAvailable) {
        startMusic(false);
      }
      window.removeEventListener("pointerdown", handleFirstInteraction, true);
      window.removeEventListener("keydown", handleFirstInteraction, true);
    }
    window.addEventListener("pointerdown", handleFirstInteraction, true);
    window.addEventListener("keydown", handleFirstInteraction, true);

    // =========================================================================
    // 8. STATE MANAGER ADEGAN (LILY | GALAXY->EARTH | MOON) & TRANSISI 3D
    // =========================================================================
    const GALAXY_FASE_A_END = 4.2;
    const GALAXY_FASE_B_END = 7.0;

    const switcher = document.getElementById("sceneSwitcher");
    const sceneButtons = Array.from(switcher.querySelectorAll(".scene-btn"));

    let fromScene = "lily";
    let toScene = "lily";
    let transProgress = 1.0;
    let transDuration = 1.6;
    let transKind = "cross"; // "cross" | "earth-moon-morph" | "galaxy-replay"

    let paused = false;
    let simTime = 0.0;
    let lilySimTime = 0.0;
    let galaxySeqTime = 0.0;
    let hasReachedEarth = false;
    let planetSpinAngle = 0.0;
    let cloudSpinAngle = 0.0;

    function updateButtonsUI(sceneId) {
      sceneButtons.forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.scene === sceneId);
      });
    }

    function resetCameraForCurrentScene() {
      const preset = toScene === "galaxy" && hasReachedEarth ? SCENE_PRESETS.earth : SCENE_PRESETS[toScene];
      targetYaw = preset.yaw;
      targetPitch = preset.pitch;
      targetDist = preset.dist;
    }

    function switchScene(nextId) {
      if (nextId !== "lily" && nextId !== "galaxy" && nextId !== "moon") return;

      // Klik ulang Galaxy saat berada di Bumi (Fase C) -> ulangi halus dari Fase A
      if (nextId === "galaxy" && toScene === "galaxy" && transProgress >= 1.0) {
        if (galaxySeqTime >= GALAXY_FASE_B_END || hasReachedEarth) {
          fromScene = "galaxy";
          toScene = "galaxy";
          transKind = "galaxy-replay";
          transDuration = 1.5;
          transProgress = 0.0;
          hasReachedEarth = false;
          targetYaw = SCENE_PRESETS.galaxy.yaw;
          targetPitch = SCENE_PRESETS.galaxy.pitch;
          targetDist = SCENE_PRESETS.galaxy.dist;
        }
        return;
      }

      if (nextId === toScene && transProgress >= 1.0) return;
      if (nextId === toScene && transProgress < 1.0 && transKind !== "galaxy-replay") return;

      const curDominant = transProgress < 0.5 ? fromScene : toScene;
      fromScene = curDominant;
      toScene = nextId;
      transProgress = 0.0;

      const isEarthMoonMorph =
        (curDominant === "galaxy" && nextId === "moon" && (hasReachedEarth || galaxySeqTime >= GALAXY_FASE_A_END)) ||
        (curDominant === "moon" && nextId === "galaxy" && hasReachedEarth);

      if (isEarthMoonMorph) {
        transKind = "earth-moon-morph";
        transDuration = 2.2;
      } else {
        transKind = "cross";
        transDuration = 1.6;
      }

      if (curDominant === "lily" && nextId === "galaxy") {
        galaxySeqTime = 0.0;
        hasReachedEarth = false;
      } else if (curDominant === "moon" && nextId === "galaxy" && !hasReachedEarth) {
        galaxySeqTime = 0.0;
      }

      // Pertahankan sudut kamera pengguna saat morph Bumi <-> Bulan di tempat
      if (!isEarthMoonMorph) {
        const preset = nextId === "galaxy" && hasReachedEarth ? SCENE_PRESETS.earth : SCENE_PRESETS[nextId];
        targetYaw = preset.yaw;
        targetPitch = preset.pitch;
        targetDist = preset.dist;
      }

      updateButtonsUI(nextId);
    }

    sceneButtons.forEach((btn) => {
      btn.addEventListener("click", () => switchScene(btn.dataset.scene));
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "1") {
        switchScene("lily");
      } else if (e.key === "2") {
        switchScene("galaxy");
      } else if (e.key === "3") {
        switchScene("moon");
      } else if (e.code === "Space") {
        e.preventDefault();
        paused = !paused;
      } else if (e.key === "r" || e.key === "R") {
        resetCameraForCurrentScene();
      } else if (e.key === "h" || e.key === "H") {
        switcher.classList.toggle("controls-hidden");
        if (audioBtn) audioBtn.classList.toggle("controls-hidden");
      }
    });

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      return dpr;
    }
    let dpr = resize();
    window.addEventListener("resize", () => {
      dpr = resize();
    });

    function bindAttrib(idx, buf, size) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(idx);
      gl.vertexAttribPointer(idx, size, gl.FLOAT, false, 0, 0);
    }

    // Cache uniform locations
    const uLily = {
      atlas: gl.getUniformLocation(lilyAsciiProg, "uAtlas"),
      glyphCount: gl.getUniformLocation(lilyAsciiProg, "uGlyphCount"),
      mvp: gl.getUniformLocation(lilyAsciiProg, "uMVP"),
      time: gl.getUniformLocation(lilyAsciiProg, "uTime"),
      reveal: gl.getUniformLocation(lilyAsciiProg, "uReveal"),
      dpr: gl.getUniformLocation(lilyAsciiProg, "uDpr"),
      passMode: gl.getUniformLocation(lilyAsciiProg, "uPassMode"),
      sizeScale: gl.getUniformLocation(lilyAsciiProg, "uSizeScale"),
      sceneAlpha: gl.getUniformLocation(lilyAsciiProg, "uSceneAlpha"),
      scatter: gl.getUniformLocation(lilyAsciiProg, "uScatter")
    };

    const uLine = {
      mvp: gl.getUniformLocation(lilyLineProg, "uMVP"),
      time: gl.getUniformLocation(lilyLineProg, "uTime"),
      reveal: gl.getUniformLocation(lilyLineProg, "uReveal"),
      lineAlpha: gl.getUniformLocation(lilyLineProg, "uLineAlpha")
    };

    const uCP = {
      atlas: gl.getUniformLocation(cosmicPointProg, "uAtlas"),
      glyphCount: gl.getUniformLocation(cosmicPointProg, "uGlyphCount"),
      mvp: gl.getUniformLocation(cosmicPointProg, "uMVP"),
      camPos: gl.getUniformLocation(cosmicPointProg, "uCamPos"),
      time: gl.getUniformLocation(cosmicPointProg, "uTime"),
      dpr: gl.getUniformLocation(cosmicPointProg, "uDpr"),
      passMode: gl.getUniformLocation(cosmicPointProg, "uPassMode"),
      sizeScale: gl.getUniformLocation(cosmicPointProg, "uSizeScale"),
      objectMode: gl.getUniformLocation(cosmicPointProg, "uObjectMode"),
      alpha: gl.getUniformLocation(cosmicPointProg, "uAlpha"),
      scale: gl.getUniformLocation(cosmicPointProg, "uScale"),
      offset: gl.getUniformLocation(cosmicPointProg, "uOffset"),
      edgeDisperse: gl.getUniformLocation(cosmicPointProg, "uEdgeDisperse"),
      warp: gl.getUniformLocation(cosmicPointProg, "uWarp"),
      warpDir: gl.getUniformLocation(cosmicPointProg, "uWarpDir")
    };

    const uPP = {
      atlas: gl.getUniformLocation(planetPointProg, "uAtlas"),
      glyphCount: gl.getUniformLocation(planetPointProg, "uGlyphCount"),
      mvp: gl.getUniformLocation(planetPointProg, "uMVP"),
      camPos: gl.getUniformLocation(planetPointProg, "uCamPos"),
      time: gl.getUniformLocation(planetPointProg, "uTime"),
      planetSpin: gl.getUniformLocation(planetPointProg, "uPlanetSpin"),
      cloudSpin: gl.getUniformLocation(planetPointProg, "uCloudSpin"),
      dpr: gl.getUniformLocation(planetPointProg, "uDpr"),
      passMode: gl.getUniformLocation(planetPointProg, "uPassMode"),
      sizeScale: gl.getUniformLocation(planetPointProg, "uSizeScale"),
      alpha: gl.getUniformLocation(planetPointProg, "uAlpha"),
      scale: gl.getUniformLocation(planetPointProg, "uScale"),
      morph: gl.getUniformLocation(planetPointProg, "uMorph"),
      edgeDisperse: gl.getUniformLocation(planetPointProg, "uEdgeDisperse")
    };

    const uCL = {
      mvp: gl.getUniformLocation(cosmicLineProg, "uMVP"),
      camPos: gl.getUniformLocation(cosmicLineProg, "uCamPos"),
      time: gl.getUniformLocation(cosmicLineProg, "uTime"),
      objectMode: gl.getUniformLocation(cosmicLineProg, "uObjectMode"),
      alpha: gl.getUniformLocation(cosmicLineProg, "uAlpha"),
      scale: gl.getUniformLocation(cosmicLineProg, "uScale"),
      offset: gl.getUniformLocation(cosmicLineProg, "uOffset"),
      edgeDisperse: gl.getUniformLocation(cosmicLineProg, "uEdgeDisperse"),
      warp: gl.getUniformLocation(cosmicLineProg, "uWarp"),
      warpDir: gl.getUniformLocation(cosmicLineProg, "uWarpDir")
    };

    // =========================================================================
    // 9. KALKULATOR SEKUEN & RENDER LOOP 60 FPS (DUAL-PASS VOLUMETRIC 3D)
    // =========================================================================
    function evalGalaxySequenceState(seqTime) {
      if (seqTime < GALAXY_FASE_A_END) {
        return {
          galaxyAlpha: 1.0,
          galaxyScale: 1.0,
          galaxyDisperse: 0.0,
          earthAlpha: 0.0,
          earthScale: 1.0,
          warp: 0.0,
          warpDir: 1.0
        };
      }
      if (seqTime < GALAXY_FASE_B_END) {
        // Transisi 4.2s -> 7.0s (single easeInOutCubic, bebas double-easing)
        const e = easeInOutCubic((seqTime - GALAXY_FASE_A_END) / (GALAXY_FASE_B_END - GALAXY_FASE_A_END));
        const warpPhase = clamp((e - 0.10) / 0.80, 0.0, 1.0);
        return {
          galaxyAlpha: 1.0 - smoothstep(0.24, 0.68, e),
          galaxyScale: 1.0 + Math.pow(e, 1.65) * 4.2,
          galaxyDisperse: smoothstep(0.08, 0.85, e),
          earthAlpha: smoothstep(0.32, 0.72, e),
          earthScale: lerp(0.05, 1.0, smoothstep(0.30, 0.98, e)),
          warp: Math.sin(warpPhase * Math.PI),
          warpDir: 1.0
        };
      }
      return {
        galaxyAlpha: 0.0,
        galaxyScale: 1.0,
        galaxyDisperse: 0.0,
        earthAlpha: 1.0,
        earthScale: 1.0,
        warp: 0.0,
        warpDir: 1.0
      };
    }

    function computeRenderState() {
      const e = easeInOutCubic(transProgress);
      const st = {
        lilyAlpha: 0.0,
        lilyScatter: 0.0,
        starAlpha: 0.0,
        galaxyAlpha: 0.0,
        galaxyScale: 1.0,
        galaxyDisperse: 0.0,
        planetAlpha: 0.0,
        planetScale: 1.0,
        planetDisperse: 0.0,
        earthMoonMorph: 0.0,
        warp: 0.0,
        warpDir: 1.0
      };

      if (transProgress >= 1.0) {
        if (toScene === "lily") {
          st.lilyAlpha = 1.0;
        } else if (toScene === "galaxy") {
          const seq = evalGalaxySequenceState(galaxySeqTime);
          st.starAlpha = 1.0;
          st.galaxyAlpha = seq.galaxyAlpha;
          st.galaxyScale = seq.galaxyScale;
          st.galaxyDisperse = seq.galaxyDisperse;
          st.planetAlpha = seq.earthAlpha;
          st.planetScale = seq.earthScale;
          st.earthMoonMorph = 0.0;
          st.warp = seq.warp;
          st.warpDir = seq.warpDir;
        } else if (toScene === "moon") {
          st.starAlpha = 1.0;
          st.planetAlpha = 1.0;
          st.planetScale = 1.0;
          st.earthMoonMorph = 1.0;
        }
        return st;
      }

      if (transKind === "galaxy-replay") {
        st.starAlpha = 1.0;
        st.planetScale = lerp(1.0, 0.06, smoothstep(0.0, 0.62, e));
        st.planetAlpha = 1.0 - smoothstep(0.20, 0.64, e);
        st.planetDisperse = smoothstep(0.0, 0.65, e) * 0.65;
        st.earthMoonMorph = 0.0;
        st.galaxyScale = lerp(3.8, 1.0, smoothstep(0.24, 1.0, e));
        st.galaxyAlpha = smoothstep(0.32, 0.82, e);
        st.galaxyDisperse = 1.0 - smoothstep(0.24, 0.92, e);
        st.warp = Math.sin(e * Math.PI);
        st.warpDir = -1.0;
        return st;
      }

      if (transKind === "earth-moon-morph") {
        // Bumi <-> Bulan: satu bola tunggal yang sama di tempat, angka & warna morph secara smooth
        st.starAlpha = 1.0;
        st.planetAlpha = 1.0;
        st.planetScale = 1.0;
        st.planetDisperse = 0.0;
        st.earthMoonMorph = fromScene === "galaxy" && toScene === "moon" ? e : 1.0 - e;
        return st;
      }

      if (fromScene === "galaxy" && toScene === "moon") {
        st.starAlpha = 1.0;
        st.galaxyScale = 1.0 + Math.pow(e, 1.7) * 2.8;
        st.galaxyAlpha = 1.0 - smoothstep(0.08, 0.64, e);
        st.galaxyDisperse = smoothstep(0.0, 0.72, e);
        st.planetScale = lerp(0.18, 1.0, easeOutCubic(e));
        st.planetAlpha = smoothstep(0.24, 0.86, e);
        st.planetDisperse = (1.0 - smoothstep(0.24, 0.96, e)) * 0.45;
        st.earthMoonMorph = 1.0;
        st.warp = 0.32 * Math.sin(e * Math.PI);
        st.warpDir = 1.0;
        return st;
      }

      if (fromScene === "moon" && toScene === "galaxy") {
        st.starAlpha = 1.0;
        st.planetScale = lerp(1.0, 0.18, easeInQuad(e));
        st.planetAlpha = 1.0 - smoothstep(0.14, 0.72, e);
        st.planetDisperse = smoothstep(0.05, 0.82, e) * 0.55;
        st.earthMoonMorph = 1.0;
        st.galaxyScale = lerp(2.8, 1.0, easeOutCubic(clamp((e - 0.18) / 0.82, 0, 1)));
        st.galaxyAlpha = smoothstep(0.26, 0.86, e);
        st.galaxyDisperse = 1.0 - smoothstep(0.22, 0.92, e);
        st.warp = 0.32 * Math.sin(e * Math.PI);
        st.warpDir = -1.0;
        return st;
      }

      if (fromScene === "lily") {
        st.lilyAlpha = 1.0 - smoothstep(0.06, 0.68, e);
        st.lilyScatter = easeInQuad(e);
        st.starAlpha = smoothstep(0.12, 0.75, e);
        if (toScene === "galaxy") {
          st.galaxyScale = lerp(1.38, 1.0, easeOutCubic(e));
          st.galaxyAlpha = smoothstep(0.22, 0.88, e);
          st.galaxyDisperse = (1.0 - smoothstep(0.18, 0.92, e)) * 0.75;
        } else {
          st.planetScale = lerp(0.68, 1.0, easeOutCubic(e));
          st.planetAlpha = smoothstep(0.22, 0.88, e);
          st.planetDisperse = (1.0 - smoothstep(0.18, 0.92, e)) * 0.75;
          st.earthMoonMorph = 1.0;
        }
        return st;
      }

      if (toScene === "lily") {
        st.lilyAlpha = smoothstep(0.22, 0.90, e);
        st.lilyScatter = easeInQuad(1.0 - e);
        st.starAlpha = 1.0 - smoothstep(0.25, 0.88, e);
        if (fromScene === "moon") {
          st.planetScale = lerp(1.0, 0.68, easeInQuad(e));
          st.planetAlpha = 1.0 - smoothstep(0.10, 0.70, e);
          st.planetDisperse = smoothstep(0.0, 0.78, e) * 0.75;
          st.earthMoonMorph = 1.0;
        } else {
          const seq = evalGalaxySequenceState(galaxySeqTime);
          st.galaxyScale = lerp(seq.galaxyScale, seq.galaxyScale * 1.42, easeInQuad(e));
          st.galaxyAlpha = seq.galaxyAlpha * (1.0 - smoothstep(0.10, 0.70, e));
          st.galaxyDisperse = clamp(seq.galaxyDisperse + smoothstep(0.0, 0.75, e) * 0.75, 0, 1);
          st.planetScale = lerp(seq.earthScale, seq.earthScale * 0.70, easeInQuad(e));
          st.planetAlpha = seq.earthAlpha * (1.0 - smoothstep(0.10, 0.70, e));
          st.planetDisperse = smoothstep(0.0, 0.75, e) * 0.75;
          st.earthMoonMorph = 0.0;
        }
        return st;
      }

      return st;
    }

    function drawPlanetPointCloud(bufs, mvp, eye, dprVal, alpha, scaleVal, morphVal, disperse) {
      if (alpha <= 0.004) return;

      gl.useProgram(planetPointProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, cosmicAtlasTex);
      gl.uniform1i(uPP.atlas, 0);
      gl.uniform1f(uPP.glyphCount, COSMIC_GLYPHS.length);
      gl.uniformMatrix4fv(uPP.mvp, false, mvp);
      gl.uniform3fv(uPP.camPos, eye);
      gl.uniform1f(uPP.time, simTime);
      gl.uniform1f(uPP.planetSpin, planetSpinAngle);
      gl.uniform1f(uPP.cloudSpin, cloudSpinAngle);
      gl.uniform1f(uPP.dpr, dprVal);
      gl.uniform1f(uPP.alpha, alpha);
      gl.uniform1f(uPP.scale, scaleVal);
      gl.uniform1f(uPP.morph, morphVal);
      gl.uniform1f(uPP.edgeDisperse, disperse);

      gl.disableVertexAttribArray(6);
      bindAttrib(0, bufs.pos, 3);
      bindAttrib(1, bufs.moonNormDisp, 4);
      bindAttrib(2, bufs.earthCol, 3);
      bindAttrib(3, bufs.moonCol, 3);
      bindAttrib(4, bufs.glyphMeta, 4);
      bindAttrib(5, bufs.extra, 4);

      gl.enable(gl.DEPTH_TEST);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(uPP.passMode, 0.0);
      gl.uniform1f(uPP.sizeScale, 1.0);

      gl.depthMask(alpha > 0.75 && disperse < 0.15);
      gl.drawArrays(gl.POINTS, 0, bufs.surfaceCount);
      gl.depthMask(false);
      gl.drawArrays(gl.POINTS, bufs.surfaceCount, bufs.totalCount - bufs.surfaceCount);

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.uniform1f(uPP.passMode, 1.0);
      gl.uniform1f(uPP.sizeScale, 1.85);
      gl.drawArrays(gl.POINTS, 0, bufs.totalCount);
    }

    function drawCosmicPointCloud(bufs, mvp, eye, dprVal, objMode, alpha, scaleVal, offsetVec, disperse, warp, warpDir, splitIndex) {
      if (alpha <= 0.004) return;

      gl.useProgram(cosmicPointProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, cosmicAtlasTex);
      gl.uniform1i(uCP.atlas, 0);
      gl.uniform1f(uCP.glyphCount, COSMIC_GLYPHS.length);
      gl.uniformMatrix4fv(uCP.mvp, false, mvp);
      gl.uniform3fv(uCP.camPos, eye);
      gl.uniform1f(uCP.time, simTime);
      gl.uniform1f(uCP.dpr, dprVal);
      gl.uniform1f(uCP.objectMode, objMode);
      gl.uniform1f(uCP.alpha, alpha);
      gl.uniform1f(uCP.scale, scaleVal);
      gl.uniform3fv(uCP.offset, offsetVec);
      gl.uniform1f(uCP.edgeDisperse, disperse);
      gl.uniform1f(uCP.warp, warp);
      gl.uniform1f(uCP.warpDir, warpDir);

      gl.disableVertexAttribArray(6);
      bindAttrib(0, bufs.pos, 3);
      bindAttrib(1, bufs.norm, 3);
      bindAttrib(2, bufs.col, 3);
      bindAttrib(3, bufs.aux, 3);
      bindAttrib(4, bufs.params, 4);
      bindAttrib(5, bufs.meta, 4);

      const total = bufs.totalCount !== undefined ? bufs.totalCount : bufs.count;

      // Pass 1: Sharp ASCII glyphs (with solid Z-occlusion for planetary surface shell)
      gl.enable(gl.DEPTH_TEST);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(uCP.passMode, 0.0);
      gl.uniform1f(uCP.sizeScale, 1.0);

      if (splitIndex > 0 && splitIndex < total) {
        gl.depthMask(alpha > 0.75 && disperse < 0.15);
        gl.drawArrays(gl.POINTS, 0, splitIndex);
        gl.depthMask(false);
        gl.drawArrays(gl.POINTS, splitIndex, total - splitIndex);
      } else {
        gl.depthMask(false);
        gl.drawArrays(gl.POINTS, 0, total);
      }

      // Pass 2: Volumetric additive bloom / glow
      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.uniform1f(uCP.passMode, 1.0);
      gl.uniform1f(uCP.sizeScale, 1.85);
      gl.drawArrays(gl.POINTS, 0, total);
    }

    function drawCosmicLines(bufs, mvp, eye, objMode, alpha, scaleVal, offsetVec, disperse, warp, warpDir) {
      if (!bufs.lineCount || alpha <= 0.004) return;

      gl.useProgram(cosmicLineProg);
      gl.uniformMatrix4fv(uCL.mvp, false, mvp);
      gl.uniform3fv(uCL.camPos, eye);
      gl.uniform1f(uCL.time, simTime);
      gl.uniform1f(uCL.objectMode, objMode);
      gl.uniform1f(uCL.alpha, alpha);
      gl.uniform1f(uCL.scale, scaleVal);
      gl.uniform3fv(uCL.offset, offsetVec);
      gl.uniform1f(uCL.edgeDisperse, disperse);
      gl.uniform1f(uCL.warp, warp);
      gl.uniform1f(uCL.warpDir, warpDir);

      gl.disableVertexAttribArray(3);
      gl.disableVertexAttribArray(4);
      gl.disableVertexAttribArray(5);
      gl.disableVertexAttribArray(6);

      bindAttrib(0, bufs.linePos, 3);
      bindAttrib(1, bufs.lineCol, 4);
      bindAttrib(2, bufs.lineMeta, 4);

      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.drawArrays(gl.LINES, 0, bufs.lineCount);
    }

    let prevNow = performance.now();
    let idleAmp = 0.12;

    function animate(now) {
      const dt = Math.min((now - prevNow) * 0.001, 0.05);
      prevNow = now;

      if (!paused) {
        simTime += dt;
        if (fromScene === "lily" || toScene === "lily") {
          lilySimTime += dt;
        }
        if (toScene === "galaxy" && transProgress >= 1.0) {
          galaxySeqTime += dt;
          if (galaxySeqTime >= GALAXY_FASE_B_END) {
            hasReachedEarth = true;
          }
        }
      }

      if (transProgress < 1.0) {
        transProgress = clamp(transProgress + dt / transDuration, 0, 1);
        if (transProgress >= 1.0 && transKind === "galaxy-replay") {
          galaxySeqTime = 0.0;
          hasReachedEarth = false;
          transKind = "cross";
        }
      }

      const st = computeRenderState();

      if (!paused) {
        planetSpinAngle += dt * lerp(0.090, 0.060, st.earthMoonMorph);
        cloudSpinAngle += dt * 0.135;
      }

      let desiredPreset = SCENE_PRESETS[toScene];
      if (toScene === "galaxy") {
        if (transProgress >= 1.0 && galaxySeqTime >= GALAXY_FASE_A_END) {
          const fp = clamp((galaxySeqTime - GALAXY_FASE_A_END) / (GALAXY_FASE_B_END - GALAXY_FASE_A_END), 0, 1);
          const ep = easeInOutCubic(fp);
          desiredPreset = {
            yaw: lerp(SCENE_PRESETS.galaxy.yaw, SCENE_PRESETS.earth.yaw, ep),
            pitch: lerp(SCENE_PRESETS.galaxy.pitch, SCENE_PRESETS.earth.pitch, ep),
            dist: lerp(SCENE_PRESETS.galaxy.dist, SCENE_PRESETS.earth.dist, ep),
            targetY: 0.0,
            fovDeg: lerp(SCENE_PRESETS.galaxy.fovDeg, SCENE_PRESETS.earth.fovDeg, ep)
          };
          if (fp > 0.01 && fp < 0.99 && !dragging) {
            targetYaw = desiredPreset.yaw;
            targetPitch = desiredPreset.pitch;
            targetDist = desiredPreset.dist;
          }
        } else if (hasReachedEarth && transKind !== "galaxy-replay") {
          desiredPreset = SCENE_PRESETS.earth;
        }
      }

      const camSmooth = 1.0 - Math.exp(-dt * 4.5);
      yaw = lerp(yaw, targetYaw, camSmooth);
      pitch = lerp(pitch, targetPitch, camSmooth);
      dist = lerp(dist, targetDist, camSmooth);
      camTargetY = lerp(camTargetY, desiredPreset.targetY, camSmooth);
      camFovDeg = lerp(camFovDeg, desiredPreset.fovDeg, camSmooth);

      idleAmp = lerp(idleAmp, toScene === "lily" ? 0.12 : 0.045, camSmooth);
      const autoYaw = yaw + Math.sin(simTime * 0.20) * idleAmp;
      const aspect = canvas.width / Math.max(canvas.height, 1);
      const portraitFactor = aspect < 0.75 ? 1.18 : 1.0;
      const effDist = dist * portraitFactor;

      const targetCenter = [0.0, camTargetY, 0.0];
      const eye = [
        Math.sin(autoYaw) * Math.cos(pitch) * effDist,
        Math.sin(pitch) * effDist + camTargetY,
        Math.cos(autoYaw) * Math.cos(pitch) * effDist
      ];
      const proj = mat4Perspective((camFovDeg * Math.PI) / 180, aspect, 0.1, 45.0);
      const view = mat4LookAt(eye, targetCenter, [0, 1, 0]);
      const mvp = mat4Mul(proj, view);

      const bgScale = lerp(0.25, 1.0, st.lilyAlpha);
      gl.clearColor(0.008 * bgScale, 0.004 * bgScale, 0.016 * bgScale, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND);

      // --- 1. 3D VOLUMETRIC COSMIC SCENES (STARFIELD, GALAXY, UNIFIED EARTH <-> MOON) ---
      const zeroOffset = [0.0, 0.0, 0.0];
      if (st.starAlpha > 0.004 || st.warp > 0.004) {
        drawCosmicPointCloud(starBufs, mvp, eye, dpr, 0.0, Math.max(st.starAlpha, st.warp), 1.0, zeroOffset, 0.0, st.warp, st.warpDir, 0);
        if (st.warp > 0.005) {
          drawCosmicLines(starBufs, mvp, eye, 0.0, st.starAlpha, 1.0, zeroOffset, 0.0, st.warp, st.warpDir);
        }
      }

      if (st.galaxyAlpha > 0.004) {
        drawCosmicPointCloud(galaxyBufs, mvp, eye, dpr, 1.0, st.galaxyAlpha, st.galaxyScale, zeroOffset, st.galaxyDisperse, st.warp, st.warpDir, 0);
        drawCosmicLines(galaxyBufs, mvp, eye, 1.0, st.galaxyAlpha, st.galaxyScale, zeroOffset, st.galaxyDisperse, st.warp, st.warpDir);
      }

      if (st.planetAlpha > 0.004) {
        gl.clear(gl.DEPTH_BUFFER_BIT);
        drawPlanetPointCloud(planetBufs, mvp, eye, dpr, st.planetAlpha, st.planetScale, st.earthMoonMorph, st.planetDisperse);
        const haloLineAlpha = st.planetAlpha * (1.0 - smoothstep(0.0, 0.65, st.earthMoonMorph));
        if (haloLineAlpha > 0.004) {
          drawCosmicLines(planetBufs, mvp, eye, 2.0, haloLineAlpha, st.planetScale, zeroOffset, st.planetDisperse, 0.0, 1.0);
        }
      }

      // --- 2. PINK ORIENTAL LILY ASCII + CONN + HALO ---
      if (st.lilyAlpha > 0.004) {
        const REVEAL_DURATION = 7.0;
        const reveal = clamp((lilySimTime / REVEAL_DURATION) * 1.16 - 0.04, -0.04, 1.16);
        const lilyDist = effDist * (1.0 + st.lilyScatter * 0.25);
        const lilyEye = [
          Math.sin(autoYaw) * Math.cos(pitch) * lilyDist,
          Math.sin(pitch) * lilyDist - 0.08,
          Math.cos(autoYaw) * Math.cos(pitch) * lilyDist
        ];
        const lProj = mat4Perspective((40 * Math.PI) / 180, aspect, 0.1, 35.0);
        const lView = mat4LookAt(lilyEye, [0.0, -0.10, 0.0], [0, 1, 0]);
        const lMvp = mat4Mul(lProj, lView);

        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);

        gl.useProgram(lilyAsciiProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, lilyAtlasTex);
        gl.uniform1i(uLily.atlas, 0);
        gl.uniform1f(uLily.glyphCount, LILY_GLYPHS.length);
        gl.uniformMatrix4fv(uLily.mvp, false, lMvp);
        gl.uniform1f(uLily.time, simTime);
        gl.uniform1f(uLily.reveal, reveal);
        gl.uniform1f(uLily.dpr, dpr);
        gl.uniform1f(uLily.sceneAlpha, st.lilyAlpha);
        gl.uniform1f(uLily.scatter, st.lilyScatter);

        bindAttrib(0, lilyBufs.asciiPos, 3);
        bindAttrib(1, lilyBufs.asciiCol, 3);
        bindAttrib(2, lilyBufs.asciiSize, 1);
        bindAttrib(3, lilyBufs.asciiGlyph, 1);
        bindAttrib(4, lilyBufs.asciiPhase, 1);
        bindAttrib(5, lilyBufs.asciiGlow, 1);
        bindAttrib(6, lilyBufs.asciiScatter, 3);

        gl.depthMask(true);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1f(uLily.passMode, 0.0);
        gl.uniform1f(uLily.sizeScale, 1.0);
        gl.drawArrays(gl.POINTS, 0, lilyBufs.asciiCount);

        gl.depthMask(false);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.uniform1f(uLily.passMode, 1.0);
        gl.uniform1f(uLily.sizeScale, 1.55);
        gl.drawArrays(gl.POINTS, 0, lilyBufs.asciiCount);

        const lineAlpha = Math.pow(st.lilyAlpha, 1.8) * (1.0 - smoothstep(0.0, 0.35, st.lilyScatter));
        if (lineAlpha > 0.01) {
          gl.useProgram(lilyLineProg);
          gl.uniformMatrix4fv(uLine.mvp, false, lMvp);
          gl.uniform1f(uLine.time, simTime);
          gl.uniform1f(uLine.reveal, reveal);
          gl.uniform1f(uLine.lineAlpha, lineAlpha);

          gl.disableVertexAttribArray(3);
          gl.disableVertexAttribArray(4);
          gl.disableVertexAttribArray(5);
          gl.disableVertexAttribArray(6);

          bindAttrib(0, lilyBufs.connPos, 3);
          bindAttrib(1, lilyBufs.connCol, 4);
          bindAttrib(2, lilyBufs.connPhase, 1);
          gl.drawArrays(gl.LINES, 0, lilyBufs.connCount);

          bindAttrib(0, lilyBufs.haloPos, 3);
          bindAttrib(1, lilyBufs.haloCol, 4);
          bindAttrib(2, lilyBufs.haloPhase, 1);
          gl.drawArrays(gl.LINES, 0, lilyBufs.haloCount);
        }

        gl.depthMask(true);
      }

      requestAnimationFrame(animate);
    }

    requestAnimationFrame(animate);
  }
})();

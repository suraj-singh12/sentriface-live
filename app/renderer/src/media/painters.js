// Frame painters. The 2D canvas painter is the default. The WebGL painter is
// kept for the measured comparison. Both letterbox the frame into the tile.

function fit(sourceW, sourceH, targetW, targetH) {
  const scale = Math.min(targetW / sourceW, targetH / sourceH);
  const w = Math.round(sourceW * scale);
  const h = Math.round(sourceH * scale);
  return { x: Math.floor((targetW - w) / 2), y: Math.floor((targetH - h) / 2), w, h };
}

export class Canvas2DPainter {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    this.lastRect = null;
  }

  draw(source, sourceW, sourceH) {
    const { canvas, ctx } = this;
    const r = fit(sourceW, sourceH, canvas.width, canvas.height);
    if (!this.lastRect || this.lastRect.x !== r.x || this.lastRect.y !== r.y) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    this.lastRect = r;
    ctx.drawImage(source, r.x, r.y, r.w, r.h);
  }

  clear() {
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.lastRect = null;
  }

  dispose() {
    this.clear();
    this.canvas.width = 0;
    this.canvas.height = 0;
  }
}

const VS = `attribute vec2 p; varying vec2 uv; uniform vec4 r;
void main(){ uv = vec2((p.x+1.0)/2.0, 1.0-(p.y+1.0)/2.0); gl_Position = vec4(r.x + (p.x+1.0)/2.0*r.z, r.y + (p.y+1.0)/2.0*r.w, 0.0, 1.0); }`;
const FS = `precision mediump float; varying vec2 uv; uniform sampler2D t; void main(){ gl_FragColor = texture2D(t, uv); }`;

export class WebGLPainter {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, desynchronized: true, preserveDrawingBuffer: false });
    if (!gl) throw new Error('webgl_unavailable');
    this.gl = gl;
    const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.rect = gl.getUniformLocation(prog, 'r');
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }

  draw(source, sourceW, sourceH) {
    const { gl, canvas } = this;
    const r = fit(sourceW, sourceH, canvas.width, canvas.height);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform4f(this.rect, (r.x / canvas.width) * 2 - 1, 1 - ((r.y + r.h) / canvas.height) * 2, (r.w / canvas.width) * 2, (r.h / canvas.height) * 2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  clear() {
    const { gl } = this;
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  dispose() {
    this.clear();
    // Release the texture holding the last frame.
    this.gl.deleteTexture(this.tex);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.canvas.width = 0;
    this.canvas.height = 0;
  }
}

export function createPainter(kind, canvas) {
  if (kind === 'webgl') {
    try { return new WebGLPainter(canvas); } catch { /* fall back */ }
  }
  return new Canvas2DPainter(canvas);
}

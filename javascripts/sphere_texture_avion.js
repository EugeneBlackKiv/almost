import { mat4, vec3 } from './glob_plin_matrix.js'

export class AvionOrbitLight extends HTMLElement {
  constructor() {
    super()
    this.attachShadow({ mode: 'open' })
    this.shadowRoot.innerHTML = `
    <style>
      :host {
        display: block; /* Permite componentei să aibă dimensiuni proprii */
        width: 100%;
        height: 100%;
      }
      canvas {
        display: block;
        width: 100%;
        height: 100%;
      }
    </style>
    <canvas id="gpu-canvas"></canvas>
  `
    this.rotationPlaneta = 0
  }

  async connectedCallback() {
    await this.init()
  }

  async init() {
    this.canvas = this.shadowRoot.getElementById('gpu-canvas')
    if (!navigator.gpu) return

    await this.setupGPU()
    await this.loadModel()
    await this.loadPlaneta()
    this.setupScene()

    requestAnimationFrame(this.render)
  }

  async setupGPU() {
    const adapter = await navigator.gpu.requestAdapter()
    this.device = await adapter.requestDevice()
    this.context = this.canvas.getContext('webgpu')
    this.format = navigator.gpu.getPreferredCanvasFormat()

    const dpr = 2 //window.devicePixelRatio || 1
    const width = this.canvas.clientWidth * dpr
    const height = this.canvas.clientHeight * dpr
    this.canvas.width = width
    this.canvas.height = height

    this.context.configure({
      device: this.device,
      format: this.format,
      alphaMode: 'premultiplied',
    })

    this.msaaTexture = this.device.createTexture({
      size: [width, height],
      sampleCount: 4,
      format: this.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    })
    this.depthTexture = this.device.createTexture({
      size: [width, height],
      sampleCount: 4,
      format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    })

    this.createPipelines()
  }

  createPipelines() {
    // 1. Layout partajat pentru Global (VP matrix + Light)
    this.globalBindGroupLayout = this.device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
          buffer: { type: 'uniform' },
        },
      ],
    })

    // --- PIPELINE AVION ---
    const shaderAvion = this.device.createShaderModule({
      code: `
        struct Global { vp: mat4x4f, lightDir: vec4f }
        struct Object { model: mat4x4f, color: vec4f }
        @group(0) @binding(0) var<uniform> global: Global;
        @group(1) @binding(0) var<uniform> obj: Object;

        struct VSOut { @builtin(position) pos: vec4f, @location(0) color: vec4f }

        @vertex fn vs_main(@location(0) pos: vec3f, @location(1) normal: vec3f) -> VSOut {
          var out: VSOut;
          let worldPos = obj.model * vec4f(pos, 1.0);
          out.pos = global.vp * worldPos;
          let n = normalize((obj.model * vec4f(normal, 0.0)).xyz);
          let l = normalize(global.lightDir.xyz);
          let intensity = 0.6 + max(dot(n, l), 0.0) * 0.4;
          out.color = vec4f(obj.color.rgb * intensity, 1.0);
          return out;
        }
        @fragment fn fs_main(@location(0) color: vec4f) -> @location(0) vec4f { return color; }
      `,
    })

    this.pipelineAvion = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({
        bindGroupLayouts: [
          this.globalBindGroupLayout,
          this.device.createBindGroupLayout({
            entries: [
              {
                binding: 0,
                visibility: GPUShaderStage.VERTEX,
                buffer: { type: 'uniform' },
              },
            ],
          }),
        ],
      }),
      vertex: {
        module: shaderAvion,
        entryPoint: 'vs_main',
        buffers: [
          {
            arrayStride: 24,
            attributes: [
              { format: 'float32x3', offset: 0, shaderLocation: 0 },
              { format: 'float32x3', offset: 12, shaderLocation: 1 },
            ],
          },
        ],
      },
      fragment: {
        module: shaderAvion,
        entryPoint: 'fs_main',
        targets: [{ format: this.format }],
      },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      multisample: { count: 4 },
      depthStencil: {
        format: 'depth24plus',
        depthWriteEnabled: true,
        depthCompare: 'less',
      },
    })

    // --- PIPELINE PLANETA ---
    const shaderPlaneta = this.device.createShaderModule({
      code: `
        struct Global { vp: mat4x4f, lightDir: vec4f }
        @group(0) @binding(0) var<uniform> global: Global;
        @group(1) @binding(0) var<uniform> model: mat4x4f;
        @group(2) @binding(0) var s: sampler;
        @group(2) @binding(1) var t: texture_2d<f32>;

        struct VSOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) normal: vec3f }

        @vertex fn vs_main(@location(0) pos: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f) -> VSOut {
          var out: VSOut;
          out.pos = global.vp * model * vec4f(pos, 1.0);
          out.uv = uv;
          out.normal = (model * vec4f(normal, 0.0)).xyz;
          return out;
        }
        @fragment fn fs_main(in: VSOut) -> @location(0) vec4f {
          let light = 0.5 + max(dot(normalize(in.normal), normalize(global.lightDir.xyz)), 0.0) * 0.6;
          let tex = textureSample(t, s, in.uv);
          return vec4f(tex.rgb * light, 1.0);
        }
      `,
    })

    this.pipelinePlaneta = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({
        bindGroupLayouts: [
          this.globalBindGroupLayout,
          this.device.createBindGroupLayout({
            entries: [
              {
                binding: 0,
                visibility: GPUShaderStage.VERTEX,
                buffer: { type: 'uniform' },
              },
            ],
          }),
          this.device.createBindGroupLayout({
            entries: [
              { binding: 0, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
              { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {} },
            ],
          }),
        ],
      }),
      vertex: {
        module: shaderPlaneta,
        entryPoint: 'vs_main',
        buffers: [
          {
            arrayStride: 32,
            attributes: [
              { format: 'float32x3', offset: 0, shaderLocation: 0 },
              { format: 'float32x3', offset: 12, shaderLocation: 1 },
              { format: 'float32x2', offset: 24, shaderLocation: 2 },
            ],
          },
        ],
      },
      fragment: {
        module: shaderPlaneta,
        entryPoint: 'fs_main',
        targets: [{ format: this.format }],
      },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      multisample: { count: 4 },
      depthStencil: {
        format: 'depth24plus',
        depthWriteEnabled: true,
        depthCompare: 'less',
      },
    })

    // Buffere
    this.globalBuf = this.device.createBuffer({
      size: 80,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    this.objectBuf = this.device.createBuffer({
      size: 80,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    this.planetaModelBuf = this.device.createBuffer({
      size: 64,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })

    // Bind Groups
    this.globalBG = this.device.createBindGroup({
      layout: this.globalBindGroupLayout,
      entries: [{ binding: 0, resource: { buffer: this.globalBuf } }],
    })
    this.avionBG = this.device.createBindGroup({
      layout: this.pipelineAvion.getBindGroupLayout(1),
      entries: [{ binding: 0, resource: { buffer: this.objectBuf } }],
    })
    this.planetaModelBG = this.device.createBindGroup({
      layout: this.pipelinePlaneta.getBindGroupLayout(1),
      entries: [{ binding: 0, resource: { buffer: this.planetaModelBuf } }],
    })
  }

  async loadPlaneta() {
    const { vertices, indices } = this.createSphere(4.0, 64)
    this.pVertexBuffer = this.createBuffer(
      new Float32Array(vertices),
      GPUBufferUsage.VERTEX
    )
    this.pIndexBuffer = this.createBuffer(
      new Uint16Array(indices),
      GPUBufferUsage.INDEX
    )
    this.pIndexCount = indices.length

    const response = await fetch('./images/duo.webp')
    const source = await createImageBitmap(await response.blob())
    const texture = this.device.createTexture({
      size: [source.width, source.height],
      format: 'rgba8unorm',
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.RENDER_ATTACHMENT,
    })
    this.device.queue.copyExternalImageToTexture({ source }, { texture }, [
      source.width,
      source.height,
    ])

    const sampler = this.device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
    })
    this.planetaTexBG = this.device.createBindGroup({
      layout: this.pipelinePlaneta.getBindGroupLayout(2),
      entries: [
        { binding: 0, resource: sampler },
        { binding: 1, resource: texture.createView() },
      ],
    })
  }

  createSphere(radius, segments) {
    const vertices = [],
      indices = []
    for (let lat = 0; lat <= segments; lat++) {
      const theta = (lat * Math.PI) / segments,
        sinTheta = Math.sin(theta),
        cosTheta = Math.cos(theta)
      for (let lon = 0; lon <= segments; lon++) {
        const phi = (lon * 2 * Math.PI) / segments
        const x = radius * Math.sin(phi) * sinTheta,
          y = radius * cosTheta,
          z = radius * Math.cos(phi) * sinTheta
        vertices.push(
          x,
          y,
          z,
          x / radius,
          y / radius,
          z / radius,
          lon / segments,
          lat / segments
        )
      }
    }
    for (let lat = 0; lat < segments; lat++) {
      for (let lon = 0; lon < segments; lon++) {
        const first = lat * (segments + 1) + lon,
          second = first + segments + 1
        indices.push(first, second, first + 1, second, second + 1, first + 1)
      }
    }
    return { vertices, indices }
  }

  createBuffer(data, usage) {
    const buf = this.device.createBuffer({
      size: (data.byteLength + 3) & ~3,
      usage,
      mappedAtCreation: true,
    })
    new data.constructor(buf.getMappedRange()).set(data)
    buf.unmap()
    return buf
  }

  async loadModel() {
    const gltf = await (await fetch('./images/avion_comprim.gltf')).json()
    const bin = await (
      await fetch(`./images/${gltf.buffers[0].uri}`)
    ).arrayBuffer()
    this.parts = []
    const getVec3 = (idx) => {
      const acc = gltf.accessors[idx],
        view = gltf.bufferViews[acc.bufferView]
      return new Float32Array(
        bin,
        (view.byteOffset || 0) + (acc.byteOffset || 0),
        acc.count * 3
      )
    }
    gltf.meshes.forEach((mesh) => {
      mesh.primitives.forEach((p) => {
        const pos = getVec3(p.attributes.POSITION),
          nor = getVec3(p.attributes.NORMAL)
        const vData = new Float32Array((pos.length / 3) * 6)
        for (let i = 0; i < pos.length / 3; i++) {
          vData.set(
            [
              pos[i * 3],
              pos[i * 3 + 1],
              pos[i * 3 + 2],
              nor[i * 3],
              nor[i * 3 + 1],
              nor[i * 3 + 2],
            ],
            i * 6
          )
        }
        const vBuf = this.createBuffer(vData, GPUBufferUsage.VERTEX)
        const acc = gltf.accessors[p.indices],
          view = gltf.bufferViews[acc.bufferView],
          iFmt = acc.componentType === 5125 ? 'uint32' : 'uint16'
        const iData =
          iFmt === 'uint32'
            ? new Uint32Array(
                bin,
                (view.byteOffset || 0) + (acc.byteOffset || 0),
                acc.count
              )
            : new Uint16Array(
                bin,
                (view.byteOffset || 0) + (acc.byteOffset || 0),
                acc.count
              )
        const iBuf = this.createBuffer(iData, GPUBufferUsage.INDEX)
        this.parts.push({ vBuf, iBuf, count: acc.count, indexFormat: iFmt })
      })
    })
  }

  setupScene() {
    this.rotationPlaneta = 2.5
    this.orbitAngle = Math.PI
    this.orbitRadius = 6
    const view = mat4.lookAt([0, 6, 11], [0, 0, 0], [0, 1, 0])
    const proj = mat4.perspective(
      Math.PI / 4,
      this.canvas.width / this.canvas.height,
      0.1,
      500
    )
    this.vp = mat4.multiply(proj, view)
    const lightDir = vec3.normalize([1, 2, 1])
    this.device.queue.writeBuffer(this.globalBuf, 0, this.vp)
    this.device.queue.writeBuffer(
      this.globalBuf,
      64,
      new Float32Array([...lightDir, 0])
    )
    this.modelData = new Float32Array(16)
    this.modelCorrection = mat4.rotationX(Math.PI / 2)
  }

  render = () => {
    this.orbitAngle -= 0.014
    const x = Math.cos(this.orbitAngle) * this.orbitRadius,
      z = Math.sin(this.orbitAngle) * this.orbitRadius
    let m = mat4.translation([x, 2, z])
    mat4.rotateY(m, -this.orbitAngle + Math.PI, m)
    mat4.multiply(m, this.modelCorrection, this.modelData)
    this.device.queue.writeBuffer(this.objectBuf, 0, this.modelData)
    this.device.queue.writeBuffer(
      this.objectBuf,
      64,
      new Float32Array([1, 1, 1, 1])
    )

    this.rotationPlaneta += 0.002
    this.device.queue.writeBuffer(
      this.planetaModelBuf,
      0,
      mat4.rotationY(this.rotationPlaneta)
    )

    const encoder = this.device.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: this.msaaTexture.createView(),
          resolveTarget: this.context.getCurrentTexture().createView(),
          clearValue: { r: 1.0, g: 1.0, b: 1.0, a: 1 },
          loadOp: 'clear',
          storeOp: 'discard',
        },
      ],
      depthStencilAttachment: {
        view: this.depthTexture.createView(),
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'discard',
      },
    })

    // 1. Planeta
    pass.setPipeline(this.pipelinePlaneta)
    pass.setBindGroup(0, this.globalBG)
    pass.setBindGroup(1, this.planetaModelBG)
    pass.setBindGroup(2, this.planetaTexBG)
    pass.setVertexBuffer(0, this.pVertexBuffer)
    pass.setIndexBuffer(this.pIndexBuffer, 'uint16')
    pass.drawIndexed(this.pIndexCount)

    // 2. Avion
    pass.setPipeline(this.pipelineAvion)
    pass.setBindGroup(0, this.globalBG)
    pass.setBindGroup(1, this.avionBG)
    for (const p of this.parts) {
      pass.setVertexBuffer(0, p.vBuf)
      pass.setIndexBuffer(p.iBuf, p.indexFormat)
      pass.drawIndexed(p.count)
    }

    pass.end()
    this.device.queue.submit([encoder.finish()])
    requestAnimationFrame(this.render)
  }
}

customElements.define('sphere-avion-orbit', AvionOrbitLight)

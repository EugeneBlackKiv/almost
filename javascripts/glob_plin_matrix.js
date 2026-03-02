// O versiune ultra-redusă a bibliotecii wgpu-matrix.js
// Conține doar funcțiile mat4 și vec3 strict necesare

const xAxis = new Float32Array(3)
const yAxis = new Float32Array(3)
const zAxis = new Float32Array(3)

export const vec3 = {
  create: (x = 0, y = 0, z = 0) => new Float32Array([x, y, z]),
  fromValues: (x, y, z) => new Float32Array([x, y, z]),

  normalize: (v, dst = new Float32Array(3)) => {
    const len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if (len > 0.00001) {
      dst[0] = v[0] / len
      dst[1] = v[1] / len
      dst[2] = v[2] / len
    }
    return dst
  },

  subtract: (a, b, dst = new Float32Array(3)) => {
    dst[0] = a[0] - b[0]
    dst[1] = a[1] - b[1]
    dst[2] = a[2] - b[2]
    return dst
  },

  cross: (a, b, dst = new Float32Array(3)) => {
    const ax = a[0],
      ay = a[1],
      az = a[2]
    const bx = b[0],
      by = b[1],
      bz = b[2]
    dst[0] = ay * bz - az * by
    dst[1] = az * bx - ax * bz
    dst[2] = ax * by - ay * bx
    return dst
  },
}

export const mat4 = {
  create: () => new Float32Array(16),

  perspective: (fov, aspect, near, far, dst = new Float32Array(16)) => {
    const f = 1 / Math.tan(fov * 0.5)
    const nf = 1 / (near - far)
    dst.fill(0)
    dst[0] = f / aspect
    dst[5] = f
    dst[10] = (far + near) * nf
    dst[11] = -1
    dst[14] = 2 * far * near * nf
    return dst
  },

  lookAt: (eye, target, up, dst = new Float32Array(16)) => {
    vec3.normalize(vec3.subtract(eye, target, zAxis), zAxis)
    vec3.normalize(vec3.cross(up, zAxis, xAxis), xAxis)
    vec3.normalize(vec3.cross(zAxis, xAxis, yAxis), yAxis)
    dst[0] = xAxis[0]
    dst[1] = yAxis[0]
    dst[2] = zAxis[0]
    dst[3] = 0
    dst[4] = xAxis[1]
    dst[5] = yAxis[1]
    dst[6] = zAxis[1]
    dst[7] = 0
    dst[8] = xAxis[2]
    dst[9] = yAxis[2]
    dst[10] = zAxis[2]
    dst[11] = 0
    dst[12] = -(xAxis[0] * eye[0] + xAxis[1] * eye[1] + xAxis[2] * eye[2])
    dst[13] = -(yAxis[0] * eye[0] + yAxis[1] * eye[1] + yAxis[2] * eye[2])
    dst[14] = -(zAxis[0] * eye[0] + zAxis[1] * eye[1] + zAxis[2] * eye[2])
    dst[15] = 1
    return dst
  },

  multiply: (a, b, dst = new Float32Array(16)) => {
    const b00 = b[0],
      b01 = b[1],
      b02 = b[2],
      b03 = b[3]
    const b10 = b[4],
      b11 = b[5],
      b12 = b[6],
      b13 = b[7]
    const b20 = b[8],
      b21 = b[9],
      b22 = b[10],
      b23 = b[11]
    const b30 = b[12],
      b31 = b[13],
      b32 = b[14],
      b33 = b[15]
    let ai0, ai1, ai2, ai3
    for (let i = 0; i < 4; i++) {
      ai0 = a[i]
      ai1 = a[i + 4]
      ai2 = a[i + 8]
      ai3 = a[i + 12]
      dst[i] = ai0 * b00 + ai1 * b01 + ai2 * b02 + ai3 * b03
      dst[i + 4] = ai0 * b10 + ai1 * b11 + ai2 * b12 + ai3 * b13
      dst[i + 8] = ai0 * b20 + ai1 * b21 + ai2 * b22 + ai3 * b23
      dst[i + 12] = ai0 * b30 + ai1 * b31 + ai2 * b32 + ai3 * b33
    }
    return dst
  },

  translation: (v, dst = new Float32Array(16)) => {
    dst.fill(0)
    dst[0] = 1
    dst[5] = 1
    dst[10] = 1
    dst[15] = 1
    dst[12] = v[0]
    dst[13] = v[1]
    dst[14] = v[2]
    return dst
  },

  scaling: (v, dst = new Float32Array(16)) => {
    dst.fill(0)
    dst[0] = v[0]
    dst[5] = v[1]
    dst[10] = v[2]
    dst[15] = 1
    return dst
  },

  rotationX: (angle, dst = new Float32Array(16)) => {
    const c = Math.cos(angle),
      s = Math.sin(angle)
    dst.fill(0)
    dst[0] = 1
    dst[5] = c
    dst[6] = s
    dst[9] = -s
    dst[10] = c
    dst[15] = 1
    return dst
  },

  rotationY: (angle, dst = new Float32Array(16)) => {
    const c = Math.cos(angle),
      s = Math.sin(angle)
    dst.fill(0)
    dst[0] = c
    dst[2] = -s
    dst[5] = 1
    dst[8] = s
    dst[10] = c
    dst[15] = 1
    return dst
  },

  rotateY: (m, angle, dst = new Float32Array(16)) => {
    return mat4.multiply(m, mat4.rotationY(angle), dst)
  },
}

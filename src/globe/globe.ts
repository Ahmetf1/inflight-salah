import {
  BufferGeometry, Color, ConeGeometry, CylinderGeometry, DataTexture, Float32BufferAttribute, Group, LinearFilter, LineBasicMaterial,
  LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, AmbientLight, DirectionalLight, NearestFilter, PerspectiveCamera, Points, PointsMaterial,
  RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, ShapeGeometry, Shape, SphereGeometry, SRGBColorSpace, TextureLoader, Vector2, Vector3, WebGLRenderer, BackSide, AdditiveBlending,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { between, MAKKAH, type LatLon } from '../engine/geo'
import type { Path } from '../engine/path'
import { MIN, RAD, subsolar } from '../engine/sun'
import { segmentAt, type Segment } from '../engine/timeline'
import { phaseAt } from '../engine/times'
import { phaseColor } from '../ui/colors'
import borders from './borders.json'

export type View = 'globe' | 'behind'

export interface GlobeState {
  /** Null while no flight is chosen: only the Earth and Makkah are drawn. */
  path: Path | null
  segments: Segment[]
  utc: number
  place: LatLon
  track: number
  zones: boolean
  view: View
  showQibla: boolean
}

// The real cruise height would be invisible, so the route is lifted above the surface.
const LIFT = 1.018

function point([lat, lon]: LatLon, r = 1): Vector3 {
  const c = Math.cos(lat * RAD)
  return new Vector3(c * Math.cos(lon * RAD), Math.sin(lat * RAD), -c * Math.sin(lon * RAD)).multiplyScalar(r)
}

const earthVertex = /* glsl */ `
  varying vec2 vUv; varying vec3 vNormalW; varying vec3 vPos;
  void main() {
    vUv = uv; vNormalW = normalize(position);
    vec4 w = modelMatrix * vec4(position, 1.0); vPos = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`
const earthFragment = /* glsl */ `
  uniform sampler2D day; uniform sampler2D night; uniform sampler2D zones;
  uniform vec3 sun; uniform float zoneMix;
  varying vec2 vUv; varying vec3 vNormalW; varying vec3 vPos;
  void main() {
    float s = dot(vNormalW, sun);
    float light = smoothstep(-0.14, 0.10, s);
    vec3 d = pow(texture2D(day, vUv).rgb, vec3(0.86)) * (0.42 + 0.78 * max(s, 0.0));
    vec3 n = texture2D(night, vUv).rgb * 1.25 + vec3(0.012, 0.018, 0.045);
    vec3 c = mix(n, d, light);
    c += vec3(0.32, 0.13, 0.03) * exp(-pow((s + 0.01) / 0.05, 2.0)) * 0.55;
    vec4 z = texture2D(zones, vUv);
    c = mix(c, z.rgb * (0.35 + 0.5 * max(dot(c, vec3(0.33)), 0.25)) + c * 0.45, zoneMix * z.a);
    float rim = 1.0 - max(dot(normalize(cameraPosition - vPos), vNormalW), 0.0);
    c += vec3(0.20, 0.42, 0.75) * pow(rim, 3.2) * (0.25 + 0.75 * light);
    gl_FragColor = vec4(c, 1.0);
  }`

function makePlane(): Group {
  const g = new Group()
  const white = new MeshStandardMaterial({ color: '#f4f6fb', roughness: 0.45, emissive: '#aab4d8', emissiveIntensity: 0.35, flatShading: true })
  const body = new Mesh(new CylinderGeometry(0.085, 0.085, 1.25, 10), white)
  const nose = new Mesh(new ConeGeometry(0.085, 0.24, 10), white)
  nose.position.y = 0.745
  const tail = new Mesh(new ConeGeometry(0.085, 0.42, 10), white)
  tail.rotation.z = Math.PI
  tail.position.y = -0.835
  const flat = (points: [number, number][]) => {
    const m = new Mesh(new ShapeGeometry(new Shape(points.map(([x, y]) => new Vector2(x, y)))), white.clone())
    m.material.side = 2
    return m
  }
  const wing = flat([[0, 0.28], [0.95, -0.28], [0.95, -0.42], [0, -0.12], [-0.95, -0.42], [-0.95, -0.28]])
  const stab = flat([[0, -0.78], [0.36, -1.0], [0.36, -1.08], [0, -0.96], [-0.36, -1.08], [-0.36, -1.0]])
  const fin = flat([[0, -0.68], [0.36, -1.0], [0.36, -1.1], [0, -0.98]])
  fin.rotation.y = -Math.PI / 2
  g.add(body, nose, tail, wing, stab, fin)
  return g
}

export function createGlobe(canvas: HTMLCanvasElement, base: string) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
  const scene = new Scene()
  const camera = new PerspectiveCamera(38, 1, 0.01, 60)
  camera.position.set(0, 1.2, 3.2)
  const controls = new OrbitControls(camera, canvas)
  Object.assign(controls, { enablePan: false, enableDamping: true, dampingFactor: 0.12, minDistance: 1.35, maxDistance: 5, rotateSpeed: 0.55 })
  const calm = matchMedia('(prefers-reduced-motion: reduce)')

  let frame = 0
  let moving = true // the camera is still travelling to where the view wants it
  const draw = () => { frame ||= requestAnimationFrame(render) }

  const loader = new TextureLoader()
  const image = (name: string) => {
    const t = loader.load(`${base}globe/${name}.webp`, draw)
    t.anisotropy = 8
    return t
  }
  const ZW = 240
  const ZH = 120
  const zoneData = new Uint8Array(ZW * ZH * 4)
  const zoneTexture = new DataTexture(zoneData, ZW, ZH, RGBAFormat)
  zoneTexture.wrapS = RepeatWrapping
  zoneTexture.magFilter = LinearFilter
  zoneTexture.minFilter = NearestFilter
  const earth = new ShaderMaterial({
    vertexShader: earthVertex, fragmentShader: earthFragment,
    uniforms: { day: { value: image('day') }, night: { value: image('night') }, zones: { value: zoneTexture }, sun: { value: new Vector3(1, 0, 0) }, zoneMix: { value: 0 } },
  })
  scene.add(new Mesh(new SphereGeometry(1, 128, 64), earth))

  const halo = new Mesh(
    new SphereGeometry(1.06, 64, 32),
    new ShaderMaterial({
      side: BackSide, transparent: true, blending: AdditiveBlending, depthWrite: false,
      vertexShader: 'varying vec3 n; varying vec3 v; void main(){ vec4 p = modelViewMatrix*vec4(position,1.0); n=normalize(normalMatrix*normal); v=normalize(p.xyz); gl_Position=projectionMatrix*p; }',
      fragmentShader: 'varying vec3 n; varying vec3 v; void main(){ float a=pow(max(dot(n,v),0.0)*2.4,3.0); gl_FragColor=vec4(0.28,0.52,0.95,1.0)*min(a,1.0)*0.55; }',
    }),
  )
  scene.add(halo)

  const outline: number[] = []
  for (const line of borders as number[][])
    for (let i = 0; i + 3 < line.length; i += 2) {
      const [a, b] = [point([line[i + 1], line[i]], 1.0012), point([line[i + 3], line[i + 2]], 1.0012)]
      outline.push(a.x, a.y, a.z, b.x, b.y, b.z)
    }
  const outlineGeometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(outline, 3))
  scene.add(new LineSegments(outlineGeometry, new LineBasicMaterial({ color: '#dfe8ff', transparent: true, opacity: 0.26 })))

  const stars: number[] = []
  for (let i = 0; i < 700; i++) {
    // Evenly spread fixed points, so the sky is the same every time.
    const y = 1 - (2 * (i + 0.5)) / 700
    const a = i * 2.399963 + Math.sin(i * 12.9898) * 2
    const r = Math.sqrt(1 - y * y)
    stars.push(Math.cos(a) * r * 30, y * 30, Math.sin(a) * r * 30)
  }
  scene.add(new Points(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(stars, 3)), new PointsMaterial({ color: '#c9d4ff', size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0.55 })))

  scene.add(new AmbientLight('#ffffff', 1.1))
  const sunLight = new DirectionalLight('#fff3dc', 2.4)
  scene.add(sunLight)

  const line = (width: number, options = {}) => {
    const m = new LineMaterial({ linewidth: width, ...options })
    const l = new Line2(new LineGeometry(), m)
    scene.add(l)
    return l
  }
  const flownLine = line(3.6, { vertexColors: true })
  const aheadLine = line(2.6, { vertexColors: true })
  const qiblaLine = line(2.6, { color: '#54e0b0', dashed: true, dashSize: 0.03, gapSize: 0.018 })
  const makkah = new Mesh(new SphereGeometry(0.013, 16, 12), new MeshBasicMaterial({ color: '#54e0b0' }))
  makkah.position.copy(point(MAKKAH, 1.004))
  scene.add(makkah)
  const plane = makePlane()
  scene.add(plane)

  let state: GlobeState | null = null
  let zonesFor = 0

  function setLine(l: Line2, points: LatLon[], lift: (i: number) => number, colors?: Color[]) {
    l.visible = points.length > 1
    if (!l.visible) return
    l.geometry.dispose()
    l.geometry = new LineGeometry()
    l.geometry.setPositions(points.flatMap((p, i) => point(p, lift(i)).toArray()))
    if (colors) l.geometry.setColors(colors.flatMap((c) => c.toArray()))
    l.computeLineDistances()
  }

  function drawZones(utc: number) {
    const key = Math.round(utc / (4 * MIN))
    if (key === zonesFor) return
    zonesFor = key
    const palette = Object.fromEntries(Object.entries(phaseColor).map(([k, v]) => [k, new Color(v).convertLinearToSRGB()]))
    for (let y = 0; y < ZH; y++)
      for (let x = 0; x < ZW; x++) {
        const { phase } = phaseAt(utc, ((y + 0.5) / ZH) * 180 - 90, ((x + 0.5) / ZW) * 360 - 180)
        const c = palette[phase]
        zoneData.set([c.r * 255, c.g * 255, c.b * 255, 255], (y * ZW + x) * 4)
      }
    zoneTexture.needsUpdate = true
  }

  const liftAt = (path: Path) => (i: number) => {
    const n = path.points.length - 1
    return 1.002 + (LIFT - 1.002) * Math.min(1, i / (n * 0.06), (n - i) / (n * 0.06))
  }

  const wantPosition = new Vector3()
  const wantTarget = new Vector3()
  function aim() {
    if (!state) return
    const here = point(state.place)
    if (state.view === 'globe') {
      // Lean towards Makkah so both ends of the qibla line are usually in sight.
      const middle = point(between(state.place, MAKKAH, state.showQibla ? 0.28 : 0))
      wantPosition.copy(middle).multiplyScalar(camera.aspect < 1.1 ? 3.7 : 3.1)
      wantTarget.set(0, 0, 0)
    } else {
      const ahead = heading(state.place, state.track)
      wantTarget.copy(here).multiplyScalar(1.0).addScaledVector(ahead, 0.16)
      wantPosition.copy(here).multiplyScalar(1.3).addScaledVector(ahead, -0.46)
    }
  }

  function heading(at: LatLon, track: number): Vector3 {
    const up = point(at)
    const north = new Vector3(0, 1, 0).addScaledVector(up, -up.y).normalize()
    const east = new Vector3().crossVectors(north, up).normalize()
    return north.multiplyScalar(Math.cos(track * RAD)).addScaledVector(east, Math.sin(track * RAD)).normalize()
  }

  function update(next: GlobeState) {
    const viewChanged = state?.view !== next.view
    const jumped = !state || state.place[0] !== next.place[0] || state.place[1] !== next.place[1]
    state = next
    const { path, utc } = next
    const s = subsolar(utc)
    earth.uniforms.sun.value.copy(point([s.lat, s.lon]))
    sunLight.position.copy(point([s.lat, s.lon], 5))
    earth.uniforms.zoneMix.value = next.zones ? 0.62 : 0
    if (next.zones) drawZones(utc)

    plane.visible = flownLine.visible = aheadLine.visible = qiblaLine.visible = !!path
    if (path) drawFlight(next, path)
    if (viewChanged || jumped) {
      aim()
      if (viewChanged || !dragged) moving = true
      if (viewChanged) dragged = false
    }
    draw()
  }

  function drawFlight({ segments, utc, place, track, showQibla }: GlobeState, path: Path) {
    const lift = liftAt(path)
    const i = Math.max(0, Math.min(path.points.length - 1, Math.round((utc - path.start) / MIN)))
    const step = Math.max(1, Math.round(path.points.length / 240))
    const colors = new Map<string, Color>()
    const dim = new Color('#0b0e18')
    const colorAt = (k: number) => {
      const hex = phaseColor[segmentAt(segments, path.start + k * MIN)?.phase ?? 'forenoon']
      if (!colors.has(hex)) colors.set(hex, new Color(hex))
      return colors.get(hex)!
    }
    const pick = (a: number, b: number) => {
      const out: number[] = []
      for (let k = a; k < b; k += step) out.push(k)
      out.push(b)
      return out
    }
    const [flown, ahead] = [pick(0, i), pick(i, path.points.length - 1)]
    setLine(flownLine, flown.map((k) => path.points[k]), (n) => lift(flown[n]), flown.map(colorAt))
    setLine(aheadLine, ahead.map((k) => path.points[k]), (n) => lift(ahead[n]), ahead.map((k) => colorAt(k).clone().lerp(dim, 0.35)))

    const h = lift(i)
    setLine(qiblaLine, showQibla ? Array.from({ length: 65 }, (_, k) => between(place, MAKKAH, k / 64)) : [], (k) => 1.004 + (h - 1.004) * (1 - k / 64) + 0.03 * Math.sin((Math.PI * k) / 64))

    const up = point(place)
    const front = heading(place, track)
    const right = new Vector3().crossVectors(front, up)
    plane.position.copy(up).multiplyScalar(h + 0.004)
    plane.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(right, front, up))
  }

  // Once the passenger has turned the globe, leave it alone until they change the view.
  let dragged = false
  controls.addEventListener('start', () => { moving = false; dragged = true })
  controls.addEventListener('change', draw)
  let first = true
  function render() {
    frame = 0
    if (moving && state) {
      const k = first || calm.matches ? 1 : 0.09
      first = false
      camera.position.lerp(wantPosition, k)
      controls.target.lerp(wantTarget, k)
      if (state.view === 'globe') camera.position.setLength(wantPosition.length())
      camera.up.set(0, 1, 0)
      if (state.view === 'behind') camera.up.copy(point(state.place))
      moving = camera.position.distanceTo(wantPosition) > 0.004 || controls.target.distanceTo(wantTarget) > 0.004
    }
    controls.enabled = !!state && state.view === 'globe'
    if (controls.enabled) controls.update()
    else camera.lookAt(controls.target)
    plane.scale.setScalar(Math.min(0.055, 0.02 * camera.position.distanceTo(plane.position)))
    renderer.render(scene, camera)
    if (moving) draw()
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    for (const l of [flownLine, aheadLine, qiblaLine]) l.material.resolution.set(w, h)
    aim()
    if (!dragged) moving = true
    draw()
  }
  const watcher = new ResizeObserver(resize)
  watcher.observe(canvas)

  return {
    update,
    destroy() {
      watcher.disconnect()
      cancelAnimationFrame(frame)
      controls.dispose()
      renderer.dispose()
    },
  }
}

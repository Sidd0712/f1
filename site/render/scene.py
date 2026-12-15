import bpy, json, math, sys
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
RES_X = int(argv[0]) if argv else 1800
SAMPLES = int(argv[1]) if len(argv) > 1 else 32
OUT = argv[2] if len(argv) > 2 else 'grid_render.png'
D = ''
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
info = json.load(open(D + 'slots.json'))

def mat(name, color=(0.5, 0.5, 0.5), rough=0.8, img=None, bump=0.0, noise_scale=40.0, img_rough=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    if img:
        tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = bpy.data.images.load(D + img)
        nt.links.new(tx.outputs['Color'], b.inputs['Base Color'])
    else:
        b.inputs['Base Color'].default_value = (*color, 1)
    if img_rough:
        tr = nt.nodes.new('ShaderNodeTexImage'); tr.image = bpy.data.images.load(D + img_rough); tr.image.colorspace_settings.name = 'Non-Color'
        mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = rough; mr.inputs['To Max'].default_value = 0.45
        nt.links.new(tr.outputs['Color'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], b.inputs['Roughness'])
    if bump:
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = noise_scale; n.inputs['Detail'].default_value = 12
        v = nt.nodes.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = noise_scale * 6
        mx = nt.nodes.new('ShaderNodeMath'); mx.operation = 'ADD'
        nt.links.new(n.outputs['Fac'], mx.inputs[0]); nt.links.new(v.outputs['Distance'], mx.inputs[1])
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = 0.02
        nt.links.new(mx.outputs['Value'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    return m

def box(name, x0, x1, y0, y1, z0, z1, m):
    bpy.ops.mesh.primitive_cube_add(location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    o = bpy.context.active_object; o.name = name
    o.scale = ((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2)
    o.data.materials.append(m); return o

def plane(name, x0, x1, y0, y1, z, m):
    bpy.ops.mesh.primitive_plane_add(location=((x0 + x1) / 2, (y0 + y1) / 2, z))
    o = bpy.context.active_object; o.name = name
    o.scale = ((x1 - x0) / 2, (y1 - y0) / 2, 1); o.data.materials.append(m); return o

track = mat('track', rough=0.92, img='track_albedo.png', bump=0.35, noise_scale=60, img_rough='track_paint.png')
pit = mat('pit', rough=0.9, img='pit_albedo.png', bump=0.25, noise_scale=60)
conc = mat('concrete', (0.42, 0.41, 0.39), 0.85, bump=0.2, noise_scale=25)
kerb = mat('kerb', rough=0.6, img='kerb.png')
turf = mat('turf', rough=0.9, img='grass_albedo.png', bump=0.5, noise_scale=150)
grass = mat('grass', rough=0.95, img='grass_albedo.png', bump=0.8, noise_scale=90)
roof = mat('roof', (0.55, 0.56, 0.57), 0.5, bump=0.1, noise_scale=8)
steel = mat('steel', (0.08, 0.08, 0.09), 0.4)
white = mat('paintw', (0.75, 0.75, 0.73), 0.6)

# track surface (texture spans x -10..190, y -8..8)
plane('track', -10, 190, -8, 8, 0, track)
# pit wall + debris fence
box('pitwall', -10, 190, 8.6, 9.3, 0, 1.1, conc)
plane('wallgap', -10, 190, 8, 8.6, 0.0, pit)
for x in range(-10, 191, 4):
    box(f'post{x}', x, x + 0.12, 8.85, 8.97, 1.1, 4.0, steel)
box('rail1', -10, 190, 8.85, 8.97, 3.95, 4.05, steel)
box('rail2', -10, 190, 8.85, 8.97, 2.5, 2.56, steel)
# pit lane + garages
plane('pitlane', -10, 190, 9.3, 22.3, 0, pit)
plane('fastlane', -10, 190, 15.0, 15.15, 0.003, white)
for x in range(-8, 190, 6):  # pit box markings
    plane(f'pb{x}', x, x + 0.1, 16.5, 21.5, 0.003, white)
box('garages', -10, 190, 22, 40, 0, 8, roof)
for x in range(-6, 190, 12):
    box(f'hvac{x}', x, x + 3, 30, 33, 8, 9.2, conc)
# kerb + runoff + grass + barrier (bottom side)
plane('kerb', -10, 190, -9.2, -8, 0.04, kerb)
# kerb uv: stretch along x
k = bpy.data.objects['kerb']
plane('turf', -10, 190, -13, -9.2, 0.01, turf)
plane('grass', -10, 190, -30, -13, 0.0, grass)
box('armco', -10, 190, -22.3, -22.0, 0, 0.8, steel)
for x in range(-10, 191, 5):
    box(f'cf{x}', x, x + 0.12, -22.5, -22.38, 0, 3.5, steel)
# start-light gantry across track just before the line
G = info['start'] + 4
box('gantry', G, G + 0.8, -10, 10.5, 6.0, 7.2, steel)
box('gleg1', G, G + 0.6, 9.5, 10.2, 0, 7.2, steel)
box('gleg2', G, G + 0.6, -10.5, -9.8, 0, 7.2, steel)
for i in range(5):
    box(f'lamp{i}', G - 0.4, G, -2 + i, -1.4 + i, 5.0, 6.0, steel)

# light
bpy.ops.object.light_add(type='SUN', rotation=(math.radians(38), math.radians(-14), math.radians(-35)))
sun = bpy.context.active_object.data; sun.color = (1.0, 0.93, 0.82); sun.energy = 4.6; sun.angle = math.radians(1.2)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
sky = w.node_tree.nodes.new('ShaderNodeTexSky')
try:
    sky.sky_type = 'NISHITA'
except Exception:
    pass
w.node_tree.links.new(sky.outputs['Color'], w.node_tree.nodes['Background'].inputs['Color'])
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.07

# camera: orthographic, top-down, x -6..186, y -14..22
X0, X1, Yb, Yt = -6, 186, -14, 22
bpy.ops.object.camera_add(location=((X0 + X1) / 2, (Yb + Yt) / 2, 120), rotation=(0, 0, 0))
cam = bpy.context.active_object; cam.data.type = 'ORTHO'; cam.data.ortho_scale = X1 - X0
sc.camera = cam
sc.render.resolution_x = RES_X; sc.render.resolution_y = int(RES_X * (Yt - Yb) / (X1 - X0))
sc.render.engine = 'CYCLES'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
sc.cycles.device = 'CPU'
sc.view_settings.view_transform = 'AgX'
try:
    sc.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    pass
sc.view_settings.exposure = -1.6
sc.render.filepath = OUT
sc.render.image_settings.file_format = 'PNG'
bpy.ops.render.render(write_still=True)
print('RENDERED', sc.render.resolution_x, sc.render.resolution_y)

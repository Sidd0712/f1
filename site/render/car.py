import bpy, math, sys
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUTDIR = argv[0] if argv else 'cars/'
ONLY = argv[1].split(',') if len(argv) > 1 else None
PPM = 80
TEAMS = {
 'MCL': ((1.0, 0.36, 0.0), (0.02, 0.02, 0.02), (0.0, 0.55, 0.9)),
 'FER': ((0.75, 0.0, 0.03), (0.9, 0.9, 0.9), (1.0, 0.85, 0.0)),
 'MER': ((0.55, 0.57, 0.6), (0.02, 0.02, 0.02), (0.0, 0.75, 0.66)),
 'RBR': ((0.05, 0.08, 0.25), (0.8, 0.05, 0.08), (1.0, 0.8, 0.0)),
 'AST': ((0.0, 0.25, 0.2), (0.75, 0.95, 0.0), (0.9, 0.9, 0.9)),
 'ALP': ((0.0, 0.3, 0.75), (0.95, 0.35, 0.7), (0.9, 0.9, 0.9)),
 'WIL': ((0.02, 0.07, 0.25), (0.1, 0.6, 0.95), (0.9, 0.9, 0.9)),
 'RB':  ((0.9, 0.9, 0.92), (0.1, 0.25, 0.85), (0.8, 0.05, 0.1)),
 'HAA': ((0.88, 0.88, 0.9), (0.05, 0.05, 0.05), (0.8, 0.05, 0.1)),
 'AUD': ((0.42, 0.43, 0.45), (0.8, 0.0, 0.08), (0.05, 0.05, 0.05)),
 'CAD': ((0.03, 0.03, 0.03), (0.9, 0.9, 0.9), (0.75, 0.6, 0.3)),
 'GEN': ((0.32, 0.33, 0.36), (0.12, 0.12, 0.13), (0.7, 0.7, 0.72)),
}

def lin(c): return tuple(x ** 2.2 for x in c)

def M(name, col, rough=0.3, coat=0.0, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    for k in ('Coat Weight', 'Clearcoat'):
        if k in b.inputs: b.inputs[k].default_value = coat; break
    return m

def box(x0, x1, y0, y1, z0, z1, m, bev=0.0):
    bpy.ops.mesh.primitive_cube_add(location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    o = bpy.context.active_object; o.scale = ((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2)
    bpy.ops.object.transform_apply(scale=True)
    if bev:
        md = o.modifiers.new('b', 'BEVEL'); md.width = bev; md.segments = 4; md.limit_method = 'NONE'
    bpy.ops.object.shade_smooth() if bev else None
    o.data.materials.append(m); return o

def taper(o, axis_from, axis_to, scale_y_from, scale_y_to):
    # linearly scale vertex y (and z) along x
    for v in o.data.vertices:
        t = (v.co.x - axis_from) / (axis_to - axis_from); t = min(max(t, 0), 1)
        s = scale_y_from + (scale_y_to - scale_y_from) * t
        v.co.y *= s

def build(team):
    p, s, h = TEAMS[team]
    body = M('body', lin(p), 0.22, 1.0)
    sec = M('sec', lin(s), 0.25, 0.8)
    carbon = M('carbon', (0.012, 0.012, 0.014), 0.38)
    rubber = M('rubber', (0.018, 0.018, 0.018), 0.8)
    helm = M('helm', lin(h), 0.15, 1.0)
    black = M('black', (0.005, 0.005, 0.005), 0.5)
    ti = M('ti', (0.08, 0.08, 0.09), 0.3, 0, 1.0)
    box(-2.35, 1.35, -0.8, 0.8, 0.03, 0.07, carbon, 0.02)                      # floor
    o = box(-1.05, 0.55, -0.78, 0.78, 0.09, 0.56, body, 0.22); taper(o, -1.05, 0.55, 0.55, 1.0)  # sidepods
    box(0.05, 1.35, -0.42, 0.42, 0.12, 0.64, body, 0.14)                       # chassis
    o = box(1.3, 2.45, -0.3, 0.3, 0.12, 0.48, body, 0.1); taper(o, 1.3, 2.45, 1.0, 0.45)       # nose
    box(0.22, 0.88, -0.24, 0.24, 0.5, 0.68, black, 0.06)                       # cockpit opening
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.15, location=(0.42, 0, 0.66)); bpy.ops.object.shade_smooth(); bpy.context.active_object.data.materials.append(helm)
    o = box(-2.05, 0.1, -0.34, 0.34, 0.1, 0.86, body, 0.2); taper(o, -2.05, 0.1, 0.35, 1.0)   # engine cover
    box(-0.25, 0.2, -0.16, 0.16, 0.72, 1.02, black, 0.06)                      # airbox
    o = box(-1.95, -0.25, -0.07, 0.07, 0.84, 0.9, sec, 0.03); taper(o, -1.95, -0.25, 0.4, 1.0)  # spine stripe
    for sy in (-1, 1):
        y0, y1 = sorted((sy * 0.5, sy * 0.68)); box(-0.7, 0.4, y0, y1, 0.5, 0.58, sec, 0.06)    # sidepod accent
    o = box(1.5, 2.4, -0.06, 0.06, 0.45, 0.5, sec, 0.02); taper(o, 1.5, 2.4, 1.0, 0.5)         # nose stripe
    box(-1.7, -0.2, -0.012, 0.012, 0.8, 0.98, sec)                              # fin
    bpy.ops.mesh.primitive_torus_add(major_radius=0.3, minor_radius=0.035, location=(0.5, 0, 0.8)); t = bpy.context.active_object; t.scale = (1.25, 1, 1); t.data.materials.append(ti)
    box(0.84, 1.02, -0.03, 0.03, 0.62, 0.8, ti)                                 # halo pillar
    for sy in (-1, 1):
        y0, y1 = sorted((sy * 0.44, sy * 0.56)); box(0.74, 0.86, y0, y1, 0.56, 0.64, body, 0.02)  # mirrors
    # front wing
    box(2.32, 2.8, -0.98, 0.98, 0.07, 0.13, carbon, 0.02)
    box(2.4, 2.72, -0.92, 0.92, 0.13, 0.17, sec, 0.02)
    for y in (-0.98, 0.95): box(2.2, 2.82, y, y + 0.03, 0.05, 0.36, carbon)
    # rear wing
    box(-2.62, -2.22, -0.52, 0.52, 0.86, 0.93, sec, 0.01)
    box(-2.5, -2.3, -0.5, 0.5, 0.96, 1.0, carbon, 0.01)
    for y in (-0.53, 0.5): box(-2.66, -2.12, y, y + 0.03, 0.3, 1.0, carbon)
    box(-2.4, -2.2, -0.04, 0.04, 0.3, 0.88, carbon)                             # pylon
    # suspension
    for x0, x1, xw in ((1.45, 1.85, 1.65), (-1.9, -1.55, -1.75)):
        for sy in (-1, 1):
            y0, y1 = sorted((sy * 0.3, sy * 0.62))
            box(x0, x0 + 0.05, y0, y1, 0.3, 0.33, carbon); box(x1 - 0.05, x1, y0, y1, 0.22, 0.25, carbon)
    # tyres
    for x, wdt in ((1.65, 0.36), (-1.75, 0.42)):
        for sy in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(radius=0.36, depth=wdt, vertices=48, location=(x, sy * 0.78, 0.36), rotation=(math.pi / 2, 0, 0))
            c = bpy.context.active_object; md = c.modifiers.new('b', 'BEVEL'); md.width = 0.06; md.segments = 4
            bpy.ops.object.shade_smooth(); c.data.materials.append(rubber)

def scene_setup(team):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    build(team)
    bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, 0)); pl = bpy.context.active_object; pl.is_shadow_catcher = True
    bpy.ops.object.light_add(type='SUN', rotation=(math.radians(38), math.radians(-14), math.radians(-35)))
    sun = bpy.context.active_object.data; sun.color = (1.0, 0.93, 0.82); sun.energy = 4.6; sun.angle = math.radians(1.2)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.65, 0.85, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.35
    bpy.ops.object.camera_add(location=(-0.1, 0, 50)); cam = bpy.context.active_object; cam.data.type = 'ORTHO'; cam.data.ortho_scale = 7.2
    sc.camera = cam
    sc.render.resolution_x = int(7.2 * PPM); sc.render.resolution_y = int(3.6 * PPM)
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 64; sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = -1.6
    try: sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    sc.render.filepath = OUTDIR + team + '.png'
    bpy.ops.render.render(write_still=True)

for t in (ONLY or TEAMS):
    scene_setup(t)
    print('CAR', t)

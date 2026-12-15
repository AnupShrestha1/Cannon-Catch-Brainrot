# Renders the cover scene exported by export.mjs in Blender (Cycles).
# Usage: blender --background --factory-startup --python scripts/cover/render.py -- <cover.glb> <out.png> <width> <height> [samples] [shift_x] [shift_y] [lens_factor]
# The ink outlines (material INK, back faces of a slightly larger shell) become a back-faces-only ink shader, the Mythic
# and Celestial materials get a rainbow and a starry nebula, and everything else keeps its colours with a soft gloss.
import sys
import math
import os
import bpy

argv = sys.argv[sys.argv.index("--") + 1:]
glb, out = argv[0], argv[1]
W, H = int(argv[2]), int(argv[3])
SAMPLES = int(argv[4]) if len(argv) > 4 else 96
SHIFT_X = float(argv[5]) if len(argv) > 5 else 0.0
SHIFT_Y = float(argv[6]) if len(argv) > 6 else 0.0
LENS = float(argv[7]) if len(argv) > 7 else None
INK = (0.012, 0.010, 0.040, 1)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
scene = bpy.context.scene

# ---------------------------------------------------------------- camera
# The staged camera is named CoverCam (a game scene may hold other cameras too).
cams = [o for o in scene.objects if o.type == "CAMERA"]
cam = next((o for o in cams if o.name.startswith("CoverCam")), cams[0])
scene.camera = cam
cam.data.sensor_fit = "VERTICAL"
if LENS is not None:
    # Narrower formats see more height by widening the lens (a factor of the exported one).
    cam.data.lens *= LENS
# Roll the shot about the lens (degrees), so a tall frame can stack the player above the cannon.
ROLL = math.radians(float(os.environ.get("COVER_ROLL", "0")))
if ROLL:
    from mathutils import Matrix
    cam.matrix_world = cam.matrix_world @ Matrix.Rotation(ROLL, 4, "Z")
cam.data.shift_x = SHIFT_X
cam.data.shift_y = SHIFT_Y
cam.data.dof.use_dof = True
cam.data.dof.focus_distance = float(os.environ.get("COVER_FOCUS", "16.0"))
cam.data.dof.aperture_fstop = float(os.environ.get("COVER_FSTOP", "5.6"))

# ---------------------------------------------------------------- materials
def nodes_of(mat):
    mat.use_nodes = True
    return mat.node_tree.nodes, mat.node_tree.links


def ink(mat):
    nodes, links = nodes_of(mat)
    nodes.clear()
    outp = nodes.new("ShaderNodeOutputMaterial")
    geo = nodes.new("ShaderNodeNewGeometry")
    mix = nodes.new("ShaderNodeMixShader")
    clear = nodes.new("ShaderNodeBsdfTransparent")
    em = nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = INK
    links.new(geo.outputs["Backfacing"], mix.inputs["Fac"])
    links.new(clear.outputs[0], mix.inputs[1])
    links.new(em.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], outp.inputs["Surface"])


def principled(mat):
    nodes, _ = nodes_of(mat)
    return next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)


def rainbow(mat):
    """The game's Mythic shader: rainbow bands by world position, mixed 62% over the original colour."""
    nodes, links = nodes_of(mat)
    bsdf = principled(mat)
    base = tuple(bsdf.inputs["Base Color"].default_value)
    geo = nodes.new("ShaderNodeNewGeometry")
    sep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(geo.outputs["Position"], sep.inputs[0])

    def math_node(op, a, b=None):
        n = nodes.new("ShaderNodeMath")
        n.operation = op
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                links.new(v, n.inputs[i])
        return n.outputs[0]

    # Blender is Z-up: the game's y is Blender's z, and its z is Blender's -y.
    phase = math_node("ADD", math_node("MULTIPLY", sep.outputs["Z"], 0.9),
                      math_node("MULTIPLY", math_node("SUBTRACT", sep.outputs["X"], sep.outputs["Y"]), 0.35))
    comb = nodes.new("ShaderNodeCombineXYZ")
    for i in range(3):
        links.new(phase, comb.inputs[i])
    off = nodes.new("ShaderNodeVectorMath")
    off.operation = "ADD"
    off.inputs[1].default_value = (0.0, 0.33, 0.67)
    links.new(comb.outputs[0], off.inputs[0])
    tau = nodes.new("ShaderNodeVectorMath")
    tau.operation = "SCALE"
    tau.inputs["Scale"].default_value = 6.28318
    links.new(off.outputs[0], tau.inputs[0])
    cos = nodes.new("ShaderNodeVectorMath")
    cos.operation = "COSINE"
    links.new(tau.outputs[0], cos.inputs[0])
    half = nodes.new("ShaderNodeVectorMath")
    half.operation = "MULTIPLY_ADD"
    half.inputs[1].default_value = (0.5, 0.5, 0.5)
    half.inputs[2].default_value = (0.5, 0.5, 0.5)
    links.new(cos.outputs[0], half.inputs[0])
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["Factor"].default_value = 0.62
    mix.inputs["A"].default_value = base
    links.new(half.outputs[0], mix.inputs["B"])
    links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.25
    bsdf.inputs["Coat Weight"].default_value = 0.6


def nebula(mat):
    nodes, links = nodes_of(mat)
    bsdf = principled(mat)
    coord = nodes.new("ShaderNodeTexCoord")
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2.2
    noise.inputs["Detail"].default_value = 6
    ramp = nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    cr.elements[0].position, cr.elements[0].color = 0.3, (0.05, 0.06, 0.32, 1)
    cr.elements[1].position, cr.elements[1].color = 0.75, (0.15, 0.75, 0.95, 1)
    mid = cr.elements.new(0.52)
    mid.color = (0.5, 0.15, 0.75, 1)
    vor = nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "F1"
    vor.inputs["Scale"].default_value = 14
    star = nodes.new("ShaderNodeMath")
    star.operation = "LESS_THAN"
    star.inputs[1].default_value = 0.06
    em_strength = nodes.new("ShaderNodeMath")
    em_strength.operation = "MULTIPLY"
    em_strength.inputs[1].default_value = 6
    links.new(coord.outputs["Object"], noise.inputs["Vector"])
    links.new(coord.outputs["Object"], vor.inputs["Vector"])
    links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(vor.outputs["Distance"], star.inputs[0])
    links.new(star.outputs[0], em_strength.inputs[0])
    bsdf.inputs["Emission Color"].default_value = (1, 0.85, 0.4, 1)
    links.new(em_strength.outputs[0], bsdf.inputs["Emission Strength"])
    bsdf.inputs["Roughness"].default_value = 0.3
    bsdf.inputs["Coat Weight"].default_value = 0.5


def tone_whites(bsdf):
    """Pure white (clouds) clips to a flat blob under the sun: a touch of grey-blue keeps its shading."""
    c = bsdf.inputs["Base Color"].default_value
    if min(c[0], c[1], c[2]) > 0.85:
        bsdf.inputs["Base Color"].default_value = (c[0] * 0.8, c[1] * 0.84, c[2] * 0.9, c[3])


for mat in bpy.data.materials:
    name = mat.name.split(".")[0]
    if name == "INK":
        ink(mat)
    elif name == "MYTHIC":
        rainbow(mat)
    elif name == "CELESTIAL":
        nebula(mat)
    elif name == "GROUND":
        # Matte ground, a shade darker, so the sun doesn't flare off it.
        bsdf = principled(mat)
        if bsdf:
            bsdf.inputs["Roughness"].default_value = 0.95
            bsdf.inputs["Metallic"].default_value = 0.0
            bsdf.inputs["Specular IOR Level"].default_value = 0.15
            bsdf.inputs["Coat Weight"].default_value = 0.0
            g = float(os.environ.get("COVER_GROUND", "0.85"))
            c = bsdf.inputs["Base Color"].default_value
            bsdf.inputs["Base Color"].default_value = (c[0] * g, c[1] * g, c[2] * g, c[3])
            for link in list(bsdf.inputs["Base Color"].links):
                # Textured ground: dim the texture through a multiply.
                mix = mat.node_tree.nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"
                mix.inputs["Factor"].default_value = 1.0
                mix.inputs["B"].default_value = (g, g, g, 1)
                mat.node_tree.links.new(link.from_socket, mix.inputs["A"])
                mat.node_tree.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    elif name == "GRASS":
        # Plain lawn: two greens in big soft patches with a fine speckle, matte (it's out of focus anyway).
        nodes, links = nodes_of(mat)
        bsdf = principled(mat)
        bsdf.inputs["Roughness"].default_value = 1.0
        bsdf.inputs["Specular IOR Level"].default_value = 0.1
        bsdf.inputs["Coat Weight"].default_value = 0.0
        coord = nodes.new("ShaderNodeTexCoord")
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 0.035
        noise.inputs["Detail"].default_value = 3
        fine = nodes.new("ShaderNodeTexNoise")
        fine.inputs["Scale"].default_value = 3.0
        ramp = nodes.new("ShaderNodeValToRGB")
        cr = ramp.color_ramp
        g = float(os.environ.get("COVER_GROUND", "0.85"))
        cr.elements[0].position, cr.elements[0].color = 0.35, (0.10 * g, 0.36 * g, 0.07 * g, 1)
        cr.elements[1].position, cr.elements[1].color = 0.68, (0.24 * g, 0.50 * g, 0.10 * g, 1)
        add = nodes.new("ShaderNodeMath")
        add.operation = "MULTIPLY_ADD"
        add.inputs[1].default_value = 0.12
        links.new(coord.outputs["Object"], noise.inputs["Vector"])
        links.new(coord.outputs["Object"], fine.inputs["Vector"])
        links.new(fine.outputs["Fac"], add.inputs[0])
        links.new(noise.outputs["Fac"], add.inputs[2])
        links.new(add.outputs[0], ramp.inputs["Fac"])
        links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    elif name == "WIND":
        # Wind streaks: soft see-through white, no shading.
        nodes, links = nodes_of(mat)
        nodes.clear()
        outp = nodes.new("ShaderNodeOutputMaterial")
        em = nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (1, 1, 1, 1)
        em.inputs["Strength"].default_value = 1.2
        clear = nodes.new("ShaderNodeBsdfTransparent")
        mix = nodes.new("ShaderNodeMixShader")
        mix.inputs["Fac"].default_value = float(os.environ.get("COVER_WIND", "0.6"))
        links.new(clear.outputs[0], mix.inputs[1])
        links.new(em.outputs[0], mix.inputs[2])
        links.new(mix.outputs[0], outp.inputs["Surface"])
    elif name == "FLAT":
        # Faceted foliage, rocks and clouds: matte, no clear coat.
        bsdf = principled(mat)
        if bsdf:
            bsdf.inputs["Roughness"].default_value = 0.85
            bsdf.inputs["Metallic"].default_value = 0.0
            # The game lifts its clouds' shadows with emission; Cycles lights them properly, so drop it.
            bsdf.inputs["Emission Strength"].default_value = 0.0
            for link in list(bsdf.inputs["Emission Color"].links):
                mat.node_tree.links.remove(link)
            tone_whites(bsdf)
    else:
        bsdf = principled(mat)
        if bsdf:
            # A soft plastic-toy gloss.
            bsdf.inputs["Roughness"].default_value = min(bsdf.inputs["Roughness"].default_value, 0.55)
            bsdf.inputs["Metallic"].default_value = min(bsdf.inputs["Metallic"].default_value, 0.3)
            bsdf.inputs["Coat Weight"].default_value = 0.25
            bsdf.inputs["Coat Roughness"].default_value = 0.2
            tone_whites(bsdf)

for o in scene.objects:
    if o.type == "MESH" and o.active_material and o.active_material.name.startswith("WIND"):
        o.visible_shadow = False
    if o.type == "MESH" and o.active_material and o.active_material.name.startswith("INK"):
        o.visible_shadow = False
        # A touch thicker than in the game, so the ink line holds up at cover size.
        o.scale = tuple(v * 1.035 for v in o.scale)

# ---------------------------------------------------------------- world
# The backdrop is a screen-space gradient (warm horizon low, deep blue at the top); light comes from a soft sky fill.
world = bpy.data.worlds.new("Sky")
scene.world = world
world.use_nodes = True
wn, wl = world.node_tree.nodes, world.node_tree.links
wn.clear()
wout = wn.new("ShaderNodeOutputWorld")
coord = wn.new("ShaderNodeTexCoord")
sep = wn.new("ShaderNodeSeparateXYZ")
ramp = wn.new("ShaderNodeValToRGB")
cr = ramp.color_ramp
cr.elements[0].position, cr.elements[0].color = 0.08, (1.0, 0.80, 0.58, 1)
cr.elements[1].position, cr.elements[1].color = 1.0, (0.05, 0.27, 0.88, 1)
mid = cr.elements.new(0.42)
mid.color = (0.45, 0.74, 1.0, 1)
sky = wn.new("ShaderNodeBackground")
fill = wn.new("ShaderNodeBackground")
fill.inputs["Color"].default_value = (0.62, 0.78, 1.0, 1)
fill.inputs["Strength"].default_value = float(os.environ.get("COVER_FILL", "0.6"))
lp = wn.new("ShaderNodeLightPath")
mix = wn.new("ShaderNodeMixShader")
wl.new(coord.outputs["Window"], sep.inputs[0])
wl.new(sep.outputs["Y"], ramp.inputs["Fac"])
wl.new(ramp.outputs["Color"], sky.inputs["Color"])
wl.new(lp.outputs["Is Camera Ray"], mix.inputs["Fac"])
wl.new(fill.outputs[0], mix.inputs[1])
wl.new(sky.outputs[0], mix.inputs[2])
wl.new(mix.outputs[0], wout.inputs["Surface"])

# ---------------------------------------------------------------- lights: warm key front left, cool rim behind
def sun(name, energy, color, rot, angle):
    data = bpy.data.lights.new(name, "SUN")
    data.energy = energy
    data.color = color
    data.angle = math.radians(angle)
    obj = bpy.data.objects.new(name, data)
    obj.rotation_euler = [math.radians(a) for a in rot]
    scene.collection.objects.link(obj)


# glTF is Y-up but Blender's importer converts to Z-up: the camera looks roughly along +Y.
sun("Key", float(os.environ.get("COVER_KEY", "5.0")), (1.0, 0.93, 0.82), (52, 0, -35), 4)
sun("Rim", float(os.environ.get("COVER_RIM", "3.0")), (0.72, 0.86, 1.0), (60, 0, 160), 2)

# ---------------------------------------------------------------- render
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
    try:
        prefs.compute_device_type = kind
        prefs.get_devices()
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices:
                d.use = True
            scene.cycles.device = "GPU"
            print("Rendering on", kind)
            break
    except Exception:
        continue
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 6
scene.cycles.transparent_max_bounces = 16
scene.render.resolution_x = W
scene.render.resolution_y = H
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
print("Saved", out)

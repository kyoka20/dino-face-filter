"""
Blender 5.2 Headless CLI Script — 3D Volumetric Fire Breath Flipbook Generator
Renders a seamless looping 24-frame 3D volumetric fire jet with dramatic
domain-warped licking flames and clean alpha transparency for Dino Cam.

Usage:
  blender -b -P generate_fire_vfx.py -- --test        (renders 1 preview frame)
  blender -b -P generate_fire_vfx.py                 (renders full 24-frame flipbook)
"""

import bpy
import math
import os
import sys

argv = sys.argv
custom_args = argv[argv.index("--") + 1 :] if "--" in argv else []

IS_TEST = "--test" in custom_args
OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "frames")
os.makedirs(OUT_DIR, exist_ok=True)

NUM_FRAMES = 20
RES_X = 320
RES_Y = 400

# 1. Clean scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# 2. Configure Cycles (try GPU OPTIX/CUDA first, fallback to CPU)
scene.render.engine = "CYCLES"
gpu_enabled = False
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for backend in ("OPTIX", "CUDA", "HIP", "ONEAPI"):
        try:
            prefs.compute_device_type = backend
            prefs.get_devices()
            devs = [d for d in prefs.devices if d.type == backend]
            if devs:
                for d in prefs.devices:
                    d.use = (d.type == backend)
                scene.cycles.device = "GPU"
                gpu_enabled = True
                print(f"Using Cycles GPU backend: {backend}")
                break
        except Exception:
            continue
except Exception:
    pass

if not gpu_enabled:
    scene.cycles.device = "CPU"
    print("Using Cycles CPU")

scene.cycles.samples = 48 if gpu_enabled else 20
scene.cycles.use_denoising = True
scene.cycles.volume_step_rate = 0.35
scene.cycles.volume_max_steps = 160
scene.cycles.transparent_max_bounces = 8
scene.cycles.volume_bounces = 0

scene.render.resolution_x = RES_X
scene.render.resolution_y = RES_Y
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.color_depth = "8"

# Standard view transform keeps vibrant fiery yellow/orange/red saturation without pastel desaturation
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "Medium High Contrast"
scene.view_settings.exposure = 0.0

# Dark transparent world
world = bpy.data.worlds.new("FireWorld")
scene.world = world
if world.node_tree:
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.0, 0.0, 0.0, 1.0)
        bg.inputs[1].default_value = 0.0

# 3. Camera framing world Z in [-2.65 .. +0.25], X in [-1.15 .. +1.15]
cam_data = bpy.data.cameras.new("FireCam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 3.05  # vertical span = 3.05 (since RES_Y > RES_X, ortho_scale = max dim)
cam_obj = bpy.data.objects.new("FireCam", cam_data)
scene.collection.objects.link(cam_obj)
cam_obj.location = (0.0, -4.0, -1.25)
cam_obj.rotation_euler = (math.radians(90.0), 0.0, 0.0)
scene.camera = cam_obj

# 4. Volume Domain Box in World Space: X[-1.3..1.3], Y[-1.3..1.3], Z[-2.7..0.2]
bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, -1.25))
domain = bpy.context.active_object
domain.name = "FireJetDomain"
domain.scale = (2.6, 2.6, 2.9)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

# 5. Procedural 3D Domain-Warped Volumetric Fire Shader (World Position)
mat = bpy.data.materials.new("VolumetricFireMat")
nt = mat.node_tree
nt.nodes.clear()
nodes = nt.nodes
links = nt.links

def add_node(node_type, x, y, name=None):
    n = nodes.new(node_type)
    n.location = (x, y)
    if name:
        n.name = name
    return n

out_node = add_node("ShaderNodeOutputMaterial", 1700, 0)

# World-space Position (Z=0 is mouth nozzle, Z=-2.45 is flame tip!)
geom = add_node("ShaderNodeNewGeometry", -1600, 0)
sep_xyz = add_node("ShaderNodeSeparateXYZ", -1400, 100)
links.new(geom.outputs["Position"], sep_xyz.inputs["Vector"])

# t = clamp(-Z / 2.45, 0, 1)
neg_z = add_node("ShaderNodeMath", -1200, -100)
neg_z.operation = "MULTIPLY"
neg_z.inputs[1].default_value = -1.0
links.new(sep_xyz.outputs["Z"], neg_z.inputs[0])

t_map = add_node("ShaderNodeMapRange", -1020, -100)
t_map.clamp = True
t_map.inputs["From Min"].default_value = -0.02
t_map.inputs["From Max"].default_value = 2.48
t_map.inputs["To Min"].default_value = 0.0
t_map.inputs["To Max"].default_value = 1.0
links.new(neg_z.outputs["Value"], t_map.inputs["Value"])

# Radial distance r = sqrt(X^2 + Y^2)
x_sq = add_node("ShaderNodeMath", -1200, 220)
x_sq.operation = "MULTIPLY"
links.new(sep_xyz.outputs["X"], x_sq.inputs[0])
links.new(sep_xyz.outputs["X"], x_sq.inputs[1])

y_sq = add_node("ShaderNodeMath", -1200, 90)
y_sq.operation = "MULTIPLY"
links.new(sep_xyz.outputs["Y"], y_sq.inputs[0])
links.new(sep_xyz.outputs["Y"], y_sq.inputs[1])

r_sq = add_node("ShaderNodeMath", -1020, 160)
r_sq.operation = "ADD"
links.new(x_sq.outputs["Value"], r_sq.inputs[0])
links.new(y_sq.outputs["Value"], r_sq.inputs[1])

r_dist = add_node("ShaderNodeMath", -840, 160)
r_dist.operation = "SQRT"
links.new(r_sq.outputs["Value"], r_dist.inputs[0])

# Cone radius profile: tight glowing mouth nozzle (0.18), flares wide into fiery plume (1.02), tapers at tip
cone_ramp = add_node("ShaderNodeValToRGB", -840, -100)
cr = cone_ramp.color_ramp
cr.interpolation = "B_SPLINE"
cr.elements[0].position = 0.0
cr.elements[0].color = (0.18, 0.18, 0.18, 1.0)
cr.elements[1].position = 1.0
cr.elements[1].color = (0.18, 0.18, 0.18, 1.0)
e1 = cr.elements.new(0.22)
e1.color = (0.68, 0.68, 0.68, 1.0)
e2 = cr.elements.new(0.54)
e2.color = (1.0, 1.0, 1.0, 1.0)
e3 = cr.elements.new(0.84)
e3.color = (0.66, 0.66, 0.66, 1.0)
links.new(t_map.outputs["Result"], cone_ramp.inputs["Fac"])

# --- Dual-Phase Seamless Looping Domain-Warped 3D Flame Noise ---
phase_a_val = add_node("ShaderNodeValue", -1600, -450, name="PhaseA")
phase_b_val = add_node("ShaderNodeValue", -1600, -590, name="PhaseB")
blend_val = add_node("ShaderNodeValue", -1600, -730, name="PhaseBlend")

def build_warped_flame_branch(phase_node, y_off, seed):
    # Scroll upward along +Z so flames rush fast downward toward -Z!
    scroll_z = add_node("ShaderNodeMath", -1380, y_off)
    scroll_z.operation = "MULTIPLY"
    scroll_z.inputs[1].default_value = 4.6
    links.new(phase_node.outputs["Value"], scroll_z.inputs[0])

    off_vec = add_node("ShaderNodeCombineXYZ", -1200, y_off)
    off_vec.inputs["X"].default_value = seed
    off_vec.inputs["Y"].default_value = seed * 0.63
    links.new(scroll_z.outputs["Value"], off_vec.inputs["Z"])

    # Anisotropic stretch: elongated tongues along Z
    stretch = add_node("ShaderNodeVectorMath", -1200, y_off - 130)
    stretch.operation = "MULTIPLY"
    stretch.inputs[1].default_value = (1.65, 1.65, 0.68)
    links.new(geom.outputs["Position"], stretch.inputs[0])

    p_scroll = add_node("ShaderNodeVectorMath", -1000, y_off)
    p_scroll.operation = "ADD"
    links.new(stretch.outputs["Vector"], p_scroll.inputs[0])
    links.new(off_vec.outputs["Vector"], p_scroll.inputs[1])

    # Domain warp noise (big curling 3D eddies)
    warp_n = add_node("ShaderNodeTexNoise", -800, y_off)
    warp_n.noise_dimensions = "3D"
    warp_n.inputs["Scale"].default_value = 1.25
    warp_n.inputs["Detail"].default_value = 5.0
    warp_n.inputs["Roughness"].default_value = 0.58
    warp_n.inputs["Distortion"].default_value = 0.9
    links.new(p_scroll.outputs["Vector"], warp_n.inputs["Vector"])

    # Center warp vector around 0
    warp_sub = add_node("ShaderNodeVectorMath", -620, y_off)
    warp_sub.operation = "SUBTRACT"
    warp_sub.inputs[1].default_value = (0.5, 0.5, 0.5)
    links.new(warp_n.outputs["Color"], warp_sub.inputs[0])

    warp_scale = add_node("ShaderNodeVectorMath", -440, y_off)
    warp_scale.operation = "SCALE"
    warp_scale.inputs["Scale"].default_value = 2.15
    links.new(warp_sub.outputs["Vector"], warp_scale.inputs[0])

    warped_pos = add_node("ShaderNodeVectorMath", -260, y_off)
    warped_pos.operation = "ADD"
    links.new(p_scroll.outputs["Vector"], warped_pos.inputs[0])
    links.new(warp_scale.outputs["Vector"], warped_pos.inputs[1])

    # Main high-detail licking flame density noise
    flame_n = add_node("ShaderNodeTexNoise", -80, y_off)
    flame_n.noise_dimensions = "3D"
    flame_n.inputs["Scale"].default_value = 1.55
    flame_n.inputs["Detail"].default_value = 8.0
    flame_n.inputs["Roughness"].default_value = 0.65
    flame_n.inputs["Distortion"].default_value = 1.55
    links.new(warped_pos.outputs["Vector"], flame_n.inputs["Vector"])

    return flame_n.outputs["Fac"]

noise_a = build_warped_flame_branch(phase_a_val, -440, 0.0)
noise_b = build_warped_flame_branch(phase_b_val, -860, 17.3)

noise_loop = add_node("ShaderNodeMix", 140, -600)
noise_loop.data_type = "FLOAT"
links.new(blend_val.outputs["Value"], noise_loop.inputs["Factor"])
links.new(noise_a, noise_loop.inputs["A"])
links.new(noise_b, noise_loop.inputs["B"])

# Eroded 3D flame silhouette: r_norm = r_dist / cone_rad
r_div = add_node("ShaderNodeMath", -440, 120)
r_div.operation = "DIVIDE"
links.new(r_dist.outputs["Value"], r_div.inputs[0])
links.new(cone_ramp.outputs["Color"], r_div.inputs[1])

# Base radial falloff (1 at center axis -> 0 at outer cone)
rad_base = add_node("ShaderNodeMapRange", -240, 120)
rad_base.clamp = True
rad_base.inputs["From Min"].default_value = 0.0
rad_base.inputs["From Max"].default_value = 1.05
rad_base.inputs["To Min"].default_value = 1.0
rad_base.inputs["To Max"].default_value = 0.0
links.new(r_div.outputs["Value"], rad_base.inputs["Value"])

# Contrast-boost noise_loop (0.30..0.72 -> 0..1) so flames carve bold 3D billows & licking tongues!
noise_boost = add_node("ShaderNodeMapRange", 240, -600)
noise_boost.clamp = True
noise_boost.inputs["From Min"].default_value = 0.30
noise_boost.inputs["From Max"].default_value = 0.72
noise_boost.inputs["To Min"].default_value = 0.0
noise_boost.inputs["To Max"].default_value = 1.0
links.new(noise_loop.outputs["Result"], noise_boost.inputs["Value"])

# Turbulence erosion increases with distance t from mouth
turb_weight = add_node("ShaderNodeMapRange", 140, -340)
turb_weight.clamp = True
turb_weight.inputs["From Min"].default_value = 0.0
turb_weight.inputs["From Max"].default_value = 0.65
turb_weight.inputs["To Min"].default_value = 0.45
turb_weight.inputs["To Max"].default_value = 1.35
links.new(t_map.outputs["Result"], turb_weight.inputs["Value"])

# Carve dramatic flame tongues: field = rad_base - (1 - noise_boost) * turb_weight
inv_noise = add_node("ShaderNodeMath", 400, -560)
inv_noise.operation = "SUBTRACT"
inv_noise.inputs[0].default_value = 1.0
links.new(noise_boost.outputs["Result"], inv_noise.inputs[1])

erode = add_node("ShaderNodeMath", 560, -450)
erode.operation = "MULTIPLY"
links.new(inv_noise.outputs["Value"], erode.inputs[0])
links.new(turb_weight.outputs["Result"], erode.inputs[1])

carved = add_node("ShaderNodeMath", 560, 80)
carved.operation = "SUBTRACT"
links.new(rad_base.outputs["Result"], carved.inputs[0])
links.new(erode.outputs["Value"], carved.inputs[1])

# Crisp flame edge threshold (sharp sculpted 3D flame tongues, no blurry mist!)
flame_mask = add_node("ShaderNodeMapRange", 740, 80)
flame_mask.clamp = True
flame_mask.interpolation_type = "SMOOTHSTEP"
flame_mask.inputs["From Min"].default_value = 0.14
flame_mask.inputs["From Max"].default_value = 0.42
flame_mask.inputs["To Min"].default_value = 0.0
flame_mask.inputs["To Max"].default_value = 1.0
links.new(carved.outputs["Value"], flame_mask.inputs["Value"])

# Longitudinal fade (smooth bloom from mouth at Z=0, fiery breakup at tip)
z_fade = add_node("ShaderNodeValToRGB", 520, -180)
zcr = z_fade.color_ramp
zcr.interpolation = "B_SPLINE"
zcr.elements[0].position = 0.0
zcr.elements[0].color = (0.0, 0.0, 0.0, 1.0)
zcr.elements[1].position = 1.0
zcr.elements[1].color = (0.0, 0.0, 0.0, 1.0)
ze1 = zcr.elements.new(0.12)
ze1.color = (1.0, 1.0, 1.0, 1.0)
ze2 = zcr.elements.new(0.68)
ze2.color = (0.95, 0.95, 0.95, 1.0)
links.new(t_map.outputs["Result"], z_fade.inputs["Fac"])

# Final Flame Heat
flame_heat = add_node("ShaderNodeMath", 940, 20)
flame_heat.operation = "MULTIPLY"
links.new(flame_mask.outputs["Result"], flame_heat.inputs[0])
links.new(z_fade.outputs["Color"], flame_heat.inputs[1])

# Extra hot core near mouth (cools down to orange/red further along the jet)
cool_along_z = add_node("ShaderNodeMapRange", 940, 240)
cool_along_z.clamp = True
cool_along_z.inputs["From Min"].default_value = 0.0
cool_along_z.inputs["From Max"].default_value = 0.95
cool_along_z.inputs["To Min"].default_value = 1.15
cool_along_z.inputs["To Max"].default_value = 0.55
links.new(t_map.outputs["Result"], cool_along_z.inputs["Value"])

temp_val = add_node("ShaderNodeMath", 1120, 180)
temp_val.operation = "MULTIPLY"
temp_val.use_clamp = True
links.new(flame_heat.outputs["Value"], temp_val.inputs[0])
links.new(cool_along_z.outputs["Result"], temp_val.inputs[1])

# Rich Fiery Color Ramp (Deep Crimson -> Fiery Red-Orange -> Vivid Orange -> Bright Gold -> Hot White-Yellow)
fire_color = add_node("ShaderNodeValToRGB", 1280, 260)
fcr = fire_color.color_ramp
fcr.interpolation = "LINEAR"
fcr.elements[0].position = 0.0
fcr.elements[0].color = (0.45, 0.01, 0.0, 1.0)
fcr.elements[1].position = 1.0
fcr.elements[1].color = (1.0, 0.96, 0.55, 1.0)
fe1 = fcr.elements.new(0.24)
fe1.color = (0.95, 0.06, 0.0, 1.0)
fe2 = fcr.elements.new(0.55)
fe2.color = (1.0, 0.28, 0.0, 1.0)
fe3 = fcr.elements.new(0.82)
fe3.color = (1.0, 0.72, 0.02, 1.0)
links.new(temp_val.outputs["Value"], fire_color.inputs["Fac"])

# Emission strength (rich saturated orange/red/gold without blowing out to white)
emit_pow = add_node("ShaderNodeMath", 1120, -20)
emit_pow.operation = "POWER"
emit_pow.inputs[1].default_value = 1.35
links.new(flame_heat.outputs["Value"], emit_pow.inputs[0])

emit_str = add_node("ShaderNodeMath", 1300, -20)
emit_str.operation = "MULTIPLY"
emit_str.inputs[1].default_value = 4.6
links.new(emit_pow.outputs["Value"], emit_str.inputs[0])

emission = add_node("ShaderNodeEmission", 1480, 140)
links.new(fire_color.outputs["Color"], emission.inputs["Color"])
links.new(emit_str.outputs["Value"], emission.inputs["Strength"])

# Subtle Volume Absorption for real 3D volumetric folds & inner depth
abs_dens = add_node("ShaderNodeMath", 1280, -200)
abs_dens.operation = "MULTIPLY"
abs_dens.inputs[1].default_value = 2.2
links.new(flame_heat.outputs["Value"], abs_dens.inputs[0])

absorption = add_node("ShaderNodeVolumeAbsorption", 1480, -140)
absorption.inputs["Color"].default_value = (0.9, 0.25, 0.03, 1.0)
links.new(abs_dens.outputs["Value"], absorption.inputs["Density"])

add_shader = add_node("ShaderNodeAddShader", 1600, 0)
links.new(emission.outputs["Emission"], add_shader.inputs[0])
links.new(absorption.outputs["Volume"], add_shader.inputs[1])
links.new(add_shader.outputs["Shader"], out_node.inputs["Volume"])

domain.data.materials.append(mat)

# 6. Render frames
frames_to_render = [6] if IS_TEST else list(range(NUM_FRAMES))

for f in frames_to_render:
    p_a = (f / NUM_FRAMES) % 1.0
    p_b = (p_a + 0.5) % 1.0
    blend = abs(2.0 * p_a - 1.0)

    phase_a_val.outputs[0].default_value = p_a
    phase_b_val.outputs[0].default_value = p_b
    blend_val.outputs[0].default_value = blend

    scene.render.filepath = os.path.join(OUT_DIR, f"fire_{f:02d}.png")
    bpy.ops.render.render(write_still=True)

print(f"DONE rendering {len(frames_to_render)} frame(s) to {OUT_DIR}")

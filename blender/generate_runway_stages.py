"""
Zoey’s Sparkle Studio v3 — Blender 3D Runway Stage Generator (for Blender / Blender MCP)
Run inside Blender (or via MCP for Blender) to generate and export a lightweight
glTF/GLB 3D fashion runway stage for Three.js!
"""
import bpy
import math
import os


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)


def make_mat(name, color, metallic=0.1, roughness=0.25, emission=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission > 0:
        bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat


def build_superstar_runway(export_path=None):
    clear_scene()
    pink_gloss = make_mat("CatwalkPink", (1.0, 0.25, 0.58), metallic=0.3, roughness=0.15)
    gold_trim = make_mat("GoldTrim", (1.0, 0.84, 0.04), metallic=0.85, roughness=0.2, emission=0.6)
    velvet = make_mat("VelvetCurtain", (0.64, 0.07, 0.24), metallic=0.0, roughness=0.85)

    # Catwalk deck
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -0.2), scale=(4.4, 22.0, 0.4))
    bpy.context.active_object.data.materials.append(pink_gloss)

    # Gold side trims + bulbs
    for side in (-2.28, 2.28):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(side, 0, -0.18), scale=(0.14, 22.1, 0.44))
        bpy.context.active_object.data.materials.append(gold_trim)
        for y in range(-10, 11, 2):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=0.12, location=(side, y, 0.1))
            bpy.context.active_object.data.materials.append(gold_trim)

    # Portal Arch
    bpy.ops.mesh.primitive_torus_add(
        major_radius=4.2, minor_radius=0.32, location=(0, 11.2, 0.2), rotation=(math.pi / 2, 0, 0)
    )
    bpy.context.active_object.data.materials.append(gold_trim)

    # Velvet curtains
    for i in (-5, -4, -3, 3, 4, 5):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.65, depth=12.0, location=(i * 1.4, 11.8, 5.5))
        bpy.context.active_object.data.materials.append(velvet)

    if export_path:
        os.makedirs(os.path.dirname(export_path), exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=export_path, export_format="GLB")
        print(f"Exported 3D runway stage to {export_path}")


if __name__ == "__main__":
    build_superstar_runway(os.path.join(os.path.dirname(__file__), "superstar_runway.glb"))

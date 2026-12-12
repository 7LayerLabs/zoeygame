#![allow(static_mut_refs)]
//! Zoey’s Sparkle Studio — Pure Rust WebAssembly Engine (`wasm32-unknown-unknown`)
//!
//! Contains TWO real-time 60fps engines with zero external dependencies and zero-copy shared memory:
//! 1. **2D Verlet Spring-Mesh Physics Solver**: Deforms a 17x25 grid (768 triangles) for bouncy
//!    ponytails, pigtails, curls, flowing princess gowns, tutus, capes, and fluttering wings —
//!    reacting both to runway footsteps/twirls AND direct finger-swipes in the Studio!
//! 2. **"Never-Outside-the-Lines" Finger-Paint Makeup Engine**: Real-time Gaussian airbrush,
//!    glitter-wand, rainbow-gradient, and eraser stroke rasterizer with anatomical SDF & pixel-mask
//!    clipping (Lips, Eyeshadow, Cheeks, and Full-Face Paint) at 832x1248 resolution!

const W: usize = 832;
const H: usize = 1248;
const PIXELS: usize = W * H;

const COLS: usize = 17;
const ROWS: usize = 25;
const VERTS: usize = COLS * ROWS;
const TRIS: usize = (COLS - 1) * (ROWS - 1) * 2;
// 6 floats per vertex? No: 4 floats per triangle vertex: [ndc_x, ndc_y, u, v]
// TRIS * 3 * 4 = 768 * 12 = 9216 floats
const MESH_FLOATS: usize = TRIS * 3 * 4;

// Zone bitflags
const ZONE_LIPS: u8 = 1;
const ZONE_EYES: u8 = 2;
const ZONE_CHEEKS: u8 = 4;
const ZONE_FACE: u8 = 8;

static mut BODY_RGBA: [u8; PIXELS * 4] = [0; PIXELS * 4];
static mut PAINT_RGBA: [u8; PIXELS * 4] = [0; PIXELS * 4];
// Soft per-zone coverage weights (0..255) for silky anti-aliased stay-inside-the-lines clipping!
static mut MASK_LIPS: [u8; PIXELS] = [0; PIXELS];
static mut MASK_EYES: [u8; PIXELS] = [0; PIXELS];
static mut MASK_CHEEKS: [u8; PIXELS] = [0; PIXELS];
static mut MASK_FACE: [u8; PIXELS] = [0; PIXELS];

#[derive(Copy, Clone)]
struct SimGrid {
    rx: [f32; VERTS],
    ry: [f32; VERTS],
    x: [f32; VERTS],
    y: [f32; VERTS],
    px: [f32; VERTS],
    py: [f32; VERTS],
    pin_hair: [f32; VERTS],
    pin_dress: [f32; VERTS],
    pin_wing: [f32; VERTS],
}

static mut HAIR_SIM: SimGrid = SimGrid {
    rx: [0.0; VERTS], ry: [0.0; VERTS],
    x: [0.0; VERTS],  y: [0.0; VERTS],
    px: [0.0; VERTS], py: [0.0; VERTS],
    pin_hair: [1.0; VERTS],
    pin_dress: [1.0; VERTS],
    pin_wing: [1.0; VERTS],
};

static mut DRESS_SIM: SimGrid = SimGrid {
    rx: [0.0; VERTS], ry: [0.0; VERTS],
    x: [0.0; VERTS],  y: [0.0; VERTS],
    px: [0.0; VERTS], py: [0.0; VERTS],
    pin_hair: [1.0; VERTS],
    pin_dress: [1.0; VERTS],
    pin_wing: [1.0; VERTS],
};

static mut WING_SIM: SimGrid = SimGrid {
    rx: [0.0; VERTS], ry: [0.0; VERTS],
    x: [0.0; VERTS],  y: [0.0; VERTS],
    px: [0.0; VERTS], py: [0.0; VERTS],
    pin_hair: [1.0; VERTS],
    pin_dress: [1.0; VERTS],
    pin_wing: [1.0; VERTS],
};

static mut OUT_MESH: [f32; MESH_FLOATS] = [0.0; MESH_FLOATS];
static mut RAINBOW_HUE: f32 = 0.0;

#[inline]
fn clampf(v: f32, lo: f32, hi: f32) -> f32 {
    if v < lo { lo } else if v > hi { hi } else { v }
}

#[inline]
fn smoothstep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let t = clampf((x - edge0) / (edge1 - edge0), 0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

#[inline]
fn idx_grid(gx: usize, gy: usize) -> usize {
    gy * COLS + gx
}

fn init_sim_grid(sim: &mut SimGrid) {
    for gy in 0..ROWS {
        let fy = (gy as f32) / ((ROWS - 1) as f32) * (H as f32);
        for gx in 0..COLS {
            let fx = (gx as f32) / ((COLS - 1) as f32) * (W as f32);
            let i = idx_grid(gx, gy);
            sim.rx[i] = fx;
            sim.ry[i] = fy;
            sim.x[i] = fx;
            sim.y[i] = fy;
            sim.px[i] = fx;
            sim.py[i] = fy;

            // 1. Hair pin profile: scalp/bangs anchored, ponytails/pigtails/tips bouncy!
            let dx_head = (fx - 417.0).abs();
            let dy_crown = fy - 285.0;
            let in_scalp = smoothstep(175.0, 95.0, dx_head) * smoothstep(420.0, 310.0, fy) * smoothstep(185.0, 225.0, fy);
            // High ponytail swoop (upper right x > 450, y 110..480) & side pigtails/long hair (y > 360)
            let pony_free = smoothstep(110.0, 220.0, dx_head) + smoothstep(340.0, 620.0, fy);
            let hair_pin = clampf(0.92 * in_scalp + 0.14 * (1.0 - clampf(pony_free, 0.0, 1.0)), 0.06, 0.98);
            let _ = dy_crown;
            sim.pin_hair[i] = hair_pin;

            // 2. Dress / Gown / Tutu / Cape pin profile: shoulders & chest locked, skirt ripples!
            let skirt_t = smoothstep(665.0, 1060.0, fy);
            let flare_t = smoothstep(90.0, 290.0, dx_head) * smoothstep(610.0, 780.0, fy);
            let free_dress = clampf(skirt_t * 0.88 + flare_t * 0.35, 0.0, 0.94);
            sim.pin_dress[i] = 1.0 - free_dress;

            // 3. Wings pin profile: spine locked, wing tips fluttery!
            let wing_t = smoothstep(55.0, 280.0, dx_head);
            sim.pin_wing[i] = 1.0 - wing_t * 0.88;
        }
    }
}

/// Exported pointer to BODY_RGBA buffer so JS can upload `body.png` pixels once at boot.
#[no_mangle]
pub extern "C" fn get_body_rgba_ptr() -> *mut u8 {
    unsafe { BODY_RGBA.as_mut_ptr() }
}

/// Exported pointer to PAINT_RGBA (`832 * 1248 * 4` bytes) for zero-copy Canvas rendering!
#[no_mangle]
pub extern "C" fn get_paint_rgba_ptr() -> *mut u8 {
    unsafe { PAINT_RGBA.as_mut_ptr() }
}

/// Exported pointer to OUT_MESH (`9216` f32s) for zero-copy WebGL deformed mesh drawing!
#[no_mangle]
pub extern "C" fn get_mesh_ptr() -> *const f32 {
    unsafe { OUT_MESH.as_ptr() }
}

#[no_mangle]
pub extern "C" fn get_mesh_float_len() -> usize {
    MESH_FLOATS
}

/// Initializes both the Verlet physics grids and the 4 anatomical stay-inside-the-lines masks!
#[no_mangle]
pub extern "C" fn init_engine() {
    unsafe {
        init_sim_grid(&mut HAIR_SIM);
        init_sim_grid(&mut DRESS_SIM);
        init_sim_grid(&mut WING_SIM);

        // Build precision anatomical masks from BODY_RGBA + exact measured facial landmarks
        for y in 0..H {
            let fy = y as f32;
            for x in 0..W {
                let fx = x as f32;
                let p = y * W + x;
                let b = p * 4;
                let r = (BODY_RGBA[b] as f32) / 255.0;
                let g = (BODY_RGBA[b + 1] as f32) / 255.0;
                let bl = (BODY_RGBA[b + 2] as f32) / 255.0;
                let a = (BODY_RGBA[b + 3] as f32) / 255.0;

                if a < 0.25 {
                    MASK_LIPS[p] = 0;
                    MASK_EYES[p] = 0;
                    MASK_CHEEKS[p] = 0;
                    MASK_FACE[p] = 0;
                    continue;
                }

                let lum = 0.299 * r + 0.587 * g + 0.114 * bl;
                let maxc = r.max(g.max(bl));
                let minc = r.min(g.min(bl));
                let sat = maxc - minc;
                let is_skin = r > 0.54 && g > 0.34 && bl > 0.22 && r > bl + 0.05 && lum > 0.44 && sat > 0.05 && sat < 0.58;

                // Exclude eyeballs (L: 331,415 rx=33 ry=27; R: 504,415 rx=33 ry=27)
                let el_d = (((fx - 331.0) / 33.5).powi(2) + ((fy - 415.0) / 27.5).powi(2)).sqrt();
                let er_d = (((fx - 504.0) / 33.5).powi(2) + ((fy - 415.0) / 27.5).powi(2)).sqrt();
                let outside_eyes = smoothstep(0.94, 1.08, el_d.min(er_d));

                // Preserve dark chibi linework (eyelashes, brows, nose, smile line) so finger-paint never muddies her features!
                let line_keep = smoothstep(0.18, 0.42, lum);
                let lip_line_keep = smoothstep(0.14, 0.36, lum) * 0.65 + 0.35;

                // 1. LIPS MASK (sculpted Cupid's bow + lower lip around smile curve x=377..458, y=466..505)
                let mut lip_w = 0.0f32;
                let nx = (fx - 417.5) / 41.0;
                if nx.abs() < 1.08 && fy > 462.0 && fy < 509.0 {
                    // Follow the original smile at both corners. The natural crease
                    // remains visible through the pigment via lip_line_keep.
                    let bow = (1.0 - (nx * 2.4).abs().min(1.0)) * 6.0;
                    let top_y = 469.5 + bow + 2.0 * nx * nx;
                    let bot_y = 472.0 + 31.0 * (1.0 - nx * nx).max(0.0).sqrt();
                    let in_x = smoothstep(1.06, 0.86, nx.abs());
                    let in_top = smoothstep(top_y - 3.0, top_y + 2.5, fy);
                    let in_bot = smoothstep(bot_y + 3.5, bot_y - 2.5, fy);
                    lip_w = in_x * in_top * in_bot * lip_line_keep;
                }
                MASK_LIPS[p] = (clampf(lip_w, 0.0, 1.0) * 255.0) as u8;

                if !is_skin {
                    MASK_EYES[p] = 0;
                    MASK_CHEEKS[p] = 0;
                    MASK_FACE[p] = 0;
                    continue;
                }

                // 2. EYESHADOW MASK (generous upper-lid & winged temple region, strictly outside eyeball & below hair!)
                let u = (fx - 417.5).abs() - 86.5;
                let crease = 382.0 + 0.015 * u * u - 0.16 * u;
                let in_lid = smoothstep(55.0, 23.0, (u - 6.0).abs())
                    * smoothstep(24.0, 6.0, (fy - crease).abs())
                    * outside_eyes * line_keep
                    * smoothstep(357.0, 372.0, fy)
                    * smoothstep(417.0, 396.0, fy);
                MASK_EYES[p] = (clampf(in_lid, 0.0, 1.0) * 255.0) as u8;

                // 3. CHEEKS & BLUSH MASK (cheek apples + nose bridge sun-blush, strictly skin & outside eyes/mouth!)
                let dx = (fx - 417.5).abs() - 109.0;
                let dy = fy - 472.0;
                let cheek = ((0.94 * dx - 0.34 * dy) / 73.0).powi(2)
                    + ((0.34 * dx + 0.94 * dy) / 44.0).powi(2);
                let bridge = ((fx - 417.5) / 48.0).powi(2) + ((fy - 453.0) / 25.0).powi(2);
                let in_cheek = smoothstep(1.0, 0.0, cheek).max(0.3 * smoothstep(1.0, 0.0, bridge))
                    * outside_eyes * line_keep * (1.0 - lip_w);
                MASK_CHEEKS[p] = (clampf(in_cheek, 0.0, 1.0) * 255.0) as u8;

                // 4. FULL FACE-PAINT MASK (entire face skin above neck y < 562, outside eyeballs!)
                let head_oval = (((fx - 417.5) / 195.0).powi(2) + ((fy - 410.0) / 162.0).powi(2)).sqrt();
                let in_face = smoothstep(1.04, 0.92, head_oval) * outside_eyes * line_keep * smoothstep(566.0, 548.0, fy);
                MASK_FACE[p] = (clampf(in_face, 0.0, 1.0) * 255.0) as u8;
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn clear_paint() {
    unsafe {
        PAINT_RGBA.fill(0);
    }
}

fn hsv_to_rgb(h: f32, s: f32, v: f32) -> (u8, u8, u8) {
    let hh = (h - h.floor()) * 6.0;
    let i = hh.floor() as i32;
    let f = hh - (i as f32);
    let p = v * (1.0 - s);
    let q = v * (1.0 - s * f);
    let t = v * (1.0 - s * (1.0 - f));
    let (r, g, b) = match i % 6 {
        0 => (v, t, p),
        1 => (q, v, p),
        2 => (p, v, t),
        3 => (p, q, v),
        4 => (t, p, v),
        _ => (v, p, q),
    };
    ((r * 255.0) as u8, (g * 255.0) as u8, (b * 255.0) as u8)
}

#[inline]
fn fast_hash(x: u32, y: u32, seed: u32) -> u32 {
    let mut n = x.wrapping_mul(374761393)
        .wrapping_add(y.wrapping_mul(668265263))
        .wrapping_add(seed.wrapping_mul(2246822519));
    n = (n ^ (n >> 13)).wrapping_mul(1274126177);
    n ^ (n >> 16)
}

/// Real-time "Never-Outside-the-Lines" Finger-Paint Stroke Rasterizer!
/// - `zone`: 1 = Lips, 2 = Eyeshadow, 4 = Cheeks, 8 = Full Face Paint
/// - `brush_mode`: 0 = Soft Airbrush, 1 = Glitter Sparkle Wand, 2 = Eraser
/// - `is_rainbow`: 1 = Live Rainbow Color-Cycling Brush!
#[no_mangle]
pub extern "C" fn paint_stroke(
    x0: f32,
    y0: f32,
    x1: f32,
    y1: f32,
    radius: f32,
    mut r_in: u8,
    mut g_in: u8,
    mut b_in: u8,
    strength: f32,
    zone: u8,
    brush_mode: u8,
    is_rainbow: u8,
    seed: u32,
) -> bool {
    let mut changed = false;
    let dx = x1 - x0;
    let dy = y1 - y0;
    let seg_len = (dx * dx + dy * dy).sqrt();
    let step_px = (radius * 0.22).max(1.8);
    let steps = ((seg_len / step_px).ceil() as usize).max(1);
    let rad = radius.max(3.0);
    let inv_r2 = 1.0 / (rad * rad);

    unsafe {
        // Each move continues from the previous dab without painting it twice.
        for s in 1..=steps {
            let t = (s as f32) / (steps as f32);
            let cx = x0 + dx * t;
            let cy = y0 + dy * t;

            if is_rainbow > 0 && brush_mode != 2 {
                RAINBOW_HUE = (RAINBOW_HUE + 0.0065) % 1.0;
                let (rr, gg, bb) = hsv_to_rgb(RAINBOW_HUE, 0.85, 1.0);
                r_in = rr;
                g_in = gg;
                b_in = bb;
            }

            let min_x = ((cx - rad).floor() as isize).max(0) as usize;
            let max_x = ((cx + rad).ceil() as isize).min((W - 1) as isize) as usize;
            let min_y = ((cy - rad).floor() as isize).max(0) as usize;
            let max_y = ((cy + rad).ceil() as isize).min((H - 1) as isize) as usize;

            for py in min_y..=max_y {
                let vy = (py as f32) - cy;
                let vy2 = vy * vy;
                for px in min_x..=max_x {
                    let vx = (px as f32) - cx;
                    let d2 = (vx * vx + vy2) * inv_r2;
                    if d2 >= 1.0 {
                        continue;
                    }

                    let p_idx = py * W + px;
                    let mask_u8 = if zone == ZONE_LIPS {
                        MASK_LIPS[p_idx]
                    } else if zone == ZONE_EYES {
                        MASK_EYES[p_idx]
                    } else if zone == ZONE_CHEEKS {
                        MASK_CHEEKS[p_idx]
                    } else if zone == ZONE_FACE {
                        MASK_FACE[p_idx]
                    } else {
                        255
                    };

                    if mask_u8 == 0 {
                        continue;
                    }

                    let mask_f = (mask_u8 as f32) / 255.0;
                    // Silky smooth radial airbrush falloff
                    let falloff = (1.0 - d2) * (1.0 - d2);
                    let b_idx = p_idx * 4;

                    if brush_mode == 2 {
                        // Magic Eraser
                        let erase = clampf(falloff * strength * 0.65, 0.0, 1.0);
                        let cur_a = PAINT_RGBA[b_idx + 3] as f32;
                        if cur_a == 0.0 { continue; }
                        changed = true;
                        PAINT_RGBA[b_idx + 3] = (cur_a * (1.0 - erase)) as u8;
                        if PAINT_RGBA[b_idx + 3] < 3 {
                            PAINT_RGBA[b_idx] = 0;
                            PAINT_RGBA[b_idx + 1] = 0;
                            PAINT_RGBA[b_idx + 2] = 0;
                            PAINT_RGBA[b_idx + 3] = 0;
                        }
                        continue;
                    }

                    let mut sr = r_in as f32;
                    let mut sg = g_in as f32;
                    let mut sb = b_in as f32;
                    let mut dab_alpha = falloff * strength * 0.55 * mask_f;

                    // Glitter Sparkle Wand: scatter crisp bright diamond glints inside the stroke!
                    if brush_mode == 1 {
                        let gx = (px / 3) as u32;
                        let gy = (py / 3) as u32;
                        let h = fast_hash(gx, gy, seed);
                        if (h & 127) == 0 && d2 < 0.72 {
                            sr = 255.0;
                            sg = 250.0;
                            sb = 220.0;
                            dab_alpha = (0.85 * mask_f).max(dab_alpha);
                        }
                    }

                    let opacity = match zone {
                        ZONE_CHEEKS => 165.0,
                        ZONE_EYES => 217.0,
                        _ => 242.0,
                    };
                    let max_zone_alpha = opacity * mask_f;
                    let dst_a = PAINT_RGBA[b_idx + 3] as f32;
                    // A softer brush can tint a stronger layer but must never
                    // reduce its coverage. Only the eraser can remove pigment.
                    let new_a = dst_a + (max_zone_alpha - dst_a).max(0.0) * dab_alpha;
                    if new_a < 0.5 { continue; }
                    let mix = if dst_a < 1.0 { 1.0 } else { (dab_alpha * 1.6).min(1.0) };
                    for (channel, source) in [sr, sg, sb].iter().enumerate() {
                        let pixel = &mut PAINT_RGBA[b_idx + channel];
                        let old = *pixel as f32;
                        let value = (old + (source - old) * mix).round() as u8;
                        changed |= value != *pixel;
                        *pixel = value;
                    }
                    let alpha = new_a.round() as u8;
                    changed |= alpha != PAINT_RGBA[b_idx + 3];
                    PAINT_RGBA[b_idx + 3] = alpha;
                }
            }
        }
    }
    changed
}

// ---------- ENGINE #1: 2D VERLET SPRING-MESH PHYSICS SOLVER ----------

fn step_grid(sim: &mut SimGrid, kind: u8, dt: f32, imp_x: f32, imp_y: f32, wind_x: f32, time: f32) {
    let damping = if kind == 1 { 0.89 } else if kind == 2 { 0.87 } else { 0.88 };
    let dt_clamped = clampf(dt, 0.004, 0.033);
    let _ = dt_clamped;

    // 1. Verlet integration + inertial impulse + subtle breeze/flutter
    for gy in 0..ROWS {
        for gx in 0..COLS {
            let i = idx_grid(gx, gy);
            let pin = if kind == 1 {
                sim.pin_hair[i]
            } else if kind == 2 {
                sim.pin_dress[i]
            } else {
                sim.pin_wing[i]
            };

            if pin >= 0.995 {
                sim.x[i] = sim.rx[i];
                sim.y[i] = sim.ry[i];
                sim.px[i] = sim.rx[i];
                sim.py[i] = sim.ry[i];
                continue;
            }

            let free = 1.0 - pin;
            let vx = (sim.x[i] - sim.px[i]) * damping;
            let vy = (sim.y[i] - sim.py[i]) * damping;
            sim.px[i] = sim.x[i];
            sim.py[i] = sim.y[i];

            // Wing flutter or gentle runway breeze
            let flutter = if kind == 3 {
                let side = if sim.rx[i] < 417.0 { -1.0 } else { 1.0 };
                (time * 7.5).sin() * 2.2 * free * side
            } else {
                (time * 3.2 + sim.ry[i] * 0.008).sin() * wind_x * free
            };

            sim.x[i] += vx + (imp_x * free * 1.15) + flutter;
            sim.y[i] += vy + (imp_y * free * 1.15);
        }
    }

    // 2. Structural spring relaxation + soft tether back to drawn rest pose!
    let rest_dx = (W as f32) / ((COLS - 1) as f32);
    let rest_dy = (H as f32) / ((ROWS - 1) as f32);

    for _iter in 0..4 {
        // Horizontal neighbor springs
        for gy in 0..ROWS {
            for gx in 0..(COLS - 1) {
                let a = idx_grid(gx, gy);
                let b = idx_grid(gx + 1, gy);
                let pa = if kind == 1 { sim.pin_hair[a] } else if kind == 2 { sim.pin_dress[a] } else { sim.pin_wing[a] };
                let pb = if kind == 1 { sim.pin_hair[b] } else if kind == 2 { sim.pin_dress[b] } else { sim.pin_wing[b] };
                let wa = 1.0 - pa;
                let wb = 1.0 - pb;
                let wsum = wa + wb;
                if wsum < 0.001 { continue; }
                let dx = sim.x[b] - sim.x[a];
                let dy = sim.y[b] - sim.y[a];
                let d = (dx * dx + dy * dy).sqrt().max(0.001);
                let diff = (d - rest_dx) / d * 0.55;
                sim.x[a] += dx * diff * (wa / wsum);
                sim.y[a] += dy * diff * (wa / wsum);
                sim.x[b] -= dx * diff * (wb / wsum);
                sim.y[b] -= dy * diff * (wb / wsum);
            }
        }

        // Vertical neighbor springs
        for gy in 0..(ROWS - 1) {
            for gx in 0..COLS {
                let a = idx_grid(gx, gy);
                let b = idx_grid(gx, gy + 1);
                let pa = if kind == 1 { sim.pin_hair[a] } else if kind == 2 { sim.pin_dress[a] } else { sim.pin_wing[a] };
                let pb = if kind == 1 { sim.pin_hair[b] } else if kind == 2 { sim.pin_dress[b] } else { sim.pin_wing[b] };
                let wa = 1.0 - pa;
                let wb = 1.0 - pb;
                let wsum = wa + wb;
                if wsum < 0.001 { continue; }
                let dx = sim.x[b] - sim.x[a];
                let dy = sim.y[b] - sim.y[a];
                let d = (dx * dx + dy * dy).sqrt().max(0.001);
                let diff = (d - rest_dy) / d * 0.55;
                sim.x[a] += dx * diff * (wa / wsum);
                sim.y[a] += dy * diff * (wa / wsum);
                sim.x[b] -= dx * diff * (wb / wsum);
                sim.y[b] -= dy * diff * (wb / wsum);
            }
        }

        // Elastic shape-memory tether back to rest silhouette + max displacement clamp
        for i in 0..VERTS {
            let pin = if kind == 1 { sim.pin_hair[i] } else if kind == 2 { sim.pin_dress[i] } else { sim.pin_wing[i] };
            let tether = 0.055 + pin * 0.38;
            sim.x[i] += (sim.rx[i] - sim.x[i]) * tether;
            sim.y[i] += (sim.ry[i] - sim.y[i]) * tether;

            let max_disp = (1.0 - pin) * 56.0;
            let ox = sim.x[i] - sim.rx[i];
            let oy = sim.y[i] - sim.ry[i];
            let dist = (ox * ox + oy * oy).sqrt();
            if dist > max_disp && dist > 0.001 {
                let s = max_disp / dist;
                sim.x[i] = sim.rx[i] + ox * s;
                sim.y[i] = sim.ry[i] + oy * s;
            }
        }
    }
}

/// Steps all 3 spring simulations (Hair, Dress/Gown, Wings) for one animation frame!
#[no_mangle]
pub extern "C" fn step_all_physics(dt: f32, imp_x: f32, imp_y: f32, wind_x: f32, time: f32) {
    unsafe {
        step_grid(&mut HAIR_SIM, 1, dt, imp_x, imp_y, wind_x, time);
        step_grid(&mut DRESS_SIM, 2, dt, imp_x * 0.9, imp_y * 0.85, wind_x * 0.8, time);
        step_grid(&mut WING_SIM, 3, dt, imp_x * 0.8, imp_y * 0.8, wind_x, time);
    }
}

/// Interactive Finger-Swipe Physics: lets Zoey ruffle her ponytail, swish her gown, and flutter wings!
#[no_mangle]
pub extern "C" fn apply_swipe_impulse(cx: f32, cy: f32, vx: f32, vy: f32, radius: f32) {
    let r2 = radius * radius;
    unsafe {
        for (sim, kind) in [(&mut HAIR_SIM, 1u8), (&mut DRESS_SIM, 2u8), (&mut WING_SIM, 3u8)] {
            for i in 0..VERTS {
                let pin = if kind == 1 { sim.pin_hair[i] } else if kind == 2 { sim.pin_dress[i] } else { sim.pin_wing[i] };
                if pin >= 0.98 { continue; }
                let dx = sim.x[i] - cx;
                let dy = sim.y[i] - cy;
                let d2 = dx * dx + dy * dy;
                if d2 < r2 {
                    let falloff = (1.0 - d2 / r2) * (1.0 - pin);
                    sim.x[i] += clampf(vx * falloff * 0.65, -32.0, 32.0);
                    sim.y[i] += clampf(vy * falloff * 0.65, -32.0, 32.0);
                }
            }
        }
    }
}

/// Populates `OUT_MESH` with 768 deformed triangles `[ndc_x, ndc_y, u, v]` for `kind` (1=hair, 2=dress, 3=wing)
/// and returns 1 if any vertex moved noticeably (so stationary frames can skip mesh draw if desired).
#[no_mangle]
pub extern "C" fn build_mesh_vertices(kind: u8) -> u32 {
    unsafe {
        let sim = if kind == 1 {
            &HAIR_SIM
        } else if kind == 2 {
            &DRESS_SIM
        } else {
            &WING_SIM
        };

        let inv_w = 1.0 / (W as f32);
        let inv_h = 1.0 / (H as f32);
        let mut out = 0usize;
        let mut active = 0u32;

        for i in 0..VERTS {
            if (sim.x[i] - sim.rx[i]).abs() > 0.25 || (sim.y[i] - sim.ry[i]).abs() > 0.25 {
                active = 1;
                break;
            }
        }

        let emit = |buf: &mut [f32; MESH_FLOATS], cursor: &mut usize, vi: usize| {
            // Canvas pixel (0..W, 0..H top-down) -> WebGL NDC (-1..1, +1..-1)
            let ndc_x = (sim.x[vi] * inv_w) * 2.0 - 1.0;
            let ndc_y = 1.0 - (sim.y[vi] * inv_h) * 2.0;
            // Texture UV (with UNPACK_FLIP_Y_WEBGL = true, v=1 is top, v=0 is bottom)
            let u = sim.rx[vi] * inv_w;
            let v = 1.0 - (sim.ry[vi] * inv_h);
            buf[*cursor] = ndc_x;
            buf[*cursor + 1] = ndc_y;
            buf[*cursor + 2] = u;
            buf[*cursor + 3] = v;
            *cursor += 4;
        };

        for gy in 0..(ROWS - 1) {
            for gx in 0..(COLS - 1) {
                let i00 = idx_grid(gx, gy);
                let i10 = idx_grid(gx + 1, gy);
                let i01 = idx_grid(gx, gy + 1);
                let i11 = idx_grid(gx + 1, gy + 1);

                emit(&mut OUT_MESH, &mut out, i00);
                emit(&mut OUT_MESH, &mut out, i10);
                emit(&mut OUT_MESH, &mut out, i01);

                emit(&mut OUT_MESH, &mut out, i01);
                emit(&mut OUT_MESH, &mut out, i10);
                emit(&mut OUT_MESH, &mut out, i11);
            }
        }
        active
    }
}

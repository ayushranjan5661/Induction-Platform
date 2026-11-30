# Toon rendering: cel shading, ink outlines, light and ground

## Cel shading

`MeshToonMaterial` with a 3-texel gradient map (values 160, 214, 255; `NearestFilter`, no mipmaps, `unpackAlignment = 1`). The gradient is indexed by `dot(N, L) * 0.5 + 0.5`, so the darkest band covers the back of each form. Cache materials by colour.

Use `MeshBasicMaterial` for eye whites, irises, pupils, highlights, mouth and lash lines: flat colour keeps the face as crisp as the drawing. Blush: basic, transparent, opacity about 0.4, `depthWrite: false`, no outline.

Colour management (three r128): leave `renderer.outputEncoding` at the default so hex colours from the art appear as drawn. Switching to sRGB output without converting the palette washes everything out.

## Ink outlines (inverted hull)

Each outlined mesh gets a child mesh sharing its geometry with a back-face shader that pushes vertices out along a smoothed normal, scaled by view depth so lines keep a constant screen width:

```glsl
attribute vec3 smoothNormal; uniform float width;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * smoothNormal);
  mv.xyz += n * width * 0.01 * max(-mv.z, 0.6);
  gl_Position = projectionMatrix * mv;
}
// fragment: solid ink colour (#2E1E16 in the starter); side: BackSide
```

- `smoothNormal` is computed by averaging normals of vertices at the same position (`addSmoothNormals`). Without it, seams and hard edges (lathe seams, sphere poles, box corners) break the outline.
- Bake scale into geometry. A non-uniformly scaled mesh skews `normalMatrix` and gives fat and thin outline segments.
- Width guide: body 0.26, face features 0.12 to 0.18, laces and strings 0.1 to 0.14, none for tiny or flat details.
- Open surfaces (hair shell, jacket lathe) use `DoubleSide` fill; their outline then draws a natural line along the open edge.

## Lights

- Hemisphere light (sky #E9EEF8, ground #8C7C72, 0.44) plus one directional key (#FFF4E8, 0.6). Lit side then sits near 1.0 and shadowed side near 0.75, so colours stay close to the art without clipping.
- Key light rides with the camera (`camera azimuth + 0.75 rad`, high above), so the face the user is looking at stays lit from any orbit angle.
- Shadows: `PCFSoftShadowMap`, 1024 map, orthographic shadow camera about 3 x 3 m following the character, bias -0.0006. Character parts cast; only the floor receives (self-shadowing on toon materials looks dirty).

## Ground and atmosphere

- Transparent canvas over a CSS gradient sky; `scene.fog` colour equals the gradient's lower colour so the floor melts into the horizon.
- Floor: one large plane with a tiled canvas texture (rounded tiles, low contrast). Recentre it under the character in whole texture periods (`Math.round(pos / 2) * 2` for a 2 m period) so the ground never ends and never visibly jumps. Low-contrast tiles still make motion readable; high-contrast tiles fight the character.
- Footprints: a pool of about 28 decal planes (canvas sole texture), dropped on each landing, fading over 5 s. They prove the feet do not slide and make paths readable.
- Theme: read colours from CSS custom properties (`--fog`, `--floor-a`, `--floor-b`, `--floor-line`) and repaint on `prefers-color-scheme` changes and `data-theme` changes.

## Performance

About 100 meshes plus outlines runs smoothly on phones. Cap `devicePixelRatio` at 2, reuse geometries and materials, keep tube segment counts modest (8 to 12 radial), and turn off `castShadow` on face details.

# Grid and car renders

Blender scripts that make `public/img/grid/plate-*.webp`, `public/img/circuits/grid*` and `public/img/cars/*.png`.
They run with `bpy` from PyPI (`pip install bpy numpy pillow`, Python 3.13), Cycles on CPU.

1. `textures.py` builds the track, pit lane, grass and kerb textures from `asphalt_photo.jpg`
   (Poly Haven `aerial_asphalt_01`, CC0; download the 2k diffuse map and save it under that name).
2. `python -c "import sys; sys.argv=['x','--','11520','40','grid_hi.png']; exec(open('scene.py').read())"`
   renders the empty 22-slot grid, top-down and orthographic.
3. `python car.py -- cars/` renders one top-down sprite per team (generic cars in team colours, no logos).

`images.py` then writes the sizes the site serves, for the grid and for the circuit photos. The site scales the cars to 432x216 PNG (256 colours).
Slot positions are in world metres and must match `src/components/GridBuilder.tsx`:
P1's box front at x 172, 8 m between slots, lanes at y +4 and -4.

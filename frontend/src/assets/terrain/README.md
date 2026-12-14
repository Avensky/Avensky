# Surveyed ground materials

These 512 × 512 tiling WebP textures combine the original sRGB diffuse photograph in RGB with the corresponding linear displacement scan in alpha. The renderer lights the relief at driving distance. The survey mosaic remains the distant surface. The art sources are available under [CC0 from Poly Haven](https://polyhaven.com/license).

| File | Source | Creator |
| --- | --- | --- |
| grass.webp | [Sparse Grass](https://polyhaven.com/a/sparse_grass) | Amal Kumar |
| soil.webp | [Dry Ground Rocks](https://polyhaven.com/a/dry_ground_rocks) | Rob Tuytel |
| rock.webp | [Rock Face 03](https://polyhaven.com/a/rock_face_03) | Photography by Dario Barresi and processing by Rico Cilliers |

The conversions use the 1K JPG diffuse and displacement sources for each asset. The image pairs are resized with Lanczos filtering. The scalar height is quantized to 32 intervals and stored in the WebP alpha channel. WebP colour quality is 82. The three textures use mipmaps and repeat in game metres, with independent grass, soil and rock scales.

The north-up cover mask reads vegetation and coastal proximity from the installed ESA WorldCover survey. Red stores a regional material blend by land-cover class, green stores proximity to marine water, and blue is unused. The coastal blend also uses the vertex elevation above sea level. The manifest’s optional `survey.materialCoverage` output enables the mask for another region. A survey bake creates it alongside the measured elevations.

```sh
python3 scripts/bake-mini-san-diego.py --cache /tmp/mini-san-diego-sources --only survey
```

Cover attribution: © ESA WorldCover project 2021. Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. [Dataset and CC BY 4.0 source information](https://doi.org/10.5281/zenodo.7254221).

## Canopy photographs

`city-foliage.webp` is a 1024 × 1024 sRGB atlas with photographed cutout alpha. It combines four original CC0 inputs from Poly Haven. Pine needles and bark come from [Pine Tree 01](https://polyhaven.com/a/pine_tree_01) by Rob Tuytel and Rico Cilliers. Broad leaves come from [Island Tree 01](https://polyhaven.com/a/island_tree_01) by the same artists. Compound foliage comes from [Jacaranda Tree](https://polyhaven.com/a/jacaranda_tree) by Rico Cilliers with guidance by Rob Tuytel. Source diffuse colours and alpha masks were cropped from the 1K originals. The top half contains assembled pine and broadleaf sprays, and the lower half contains bark and one compound leaf. These portable approximations keep their original planting dimensions. Available staging species and registered local kit meshes retain their own geometry and materials. [Poly Haven CC0 licence](https://polyhaven.com/license)

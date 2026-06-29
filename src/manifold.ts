import type { Vec2, Vec3, Manifold } from "manifold-3d";
import type { ManifoldToplevel } from "manifold-3d";
import init from "manifold-3d";
import manifold_wasm from "manifold-3d/manifold.wasm?url";

// Manifold wrapper — follows skapa's pattern
class ManifoldModule {
  private static wasm: ManifoldToplevel | undefined = undefined;

  static async get(): Promise<ManifoldToplevel> {
    if (this.wasm !== undefined) {
      return this.wasm;
    }
    this.wasm = await init({ locateFile: () => manifold_wasm });
    await this.wasm.setup();
    return this.wasm;
  }
}

// Rounded rectangle centered at (0,0)
export async function roundedRectangle(
  size: Vec2,
  cornerRadius: number,
): Promise<Manifold> {
  const { CrossSection } = await ManifoldModule.get();
  const w = size[0];
  const h = size[1];

  if (cornerRadius <= 0.1) {
    return new CrossSection([[0, 0], [w, 0], [w, h], [0, h]]).extrude(1);
  }

  const r = cornerRadius;
  const N = 10; // segments per quarter arc

  const generateArc = (cx: number, cy: number): Vec2[] => {
    const pts: Vec2[] = [];
    for (let i = 0; i <= N; i++) {
      const angle = (i * (Math.PI / 2)) / N;
      pts.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle)]);
    }
    return pts;
  };

  // Generate arc for top-right corner (centered at w-r, h-r)
  const topRight = generateArc(w - r, h - r);
  // Mirror for other corners
  const topLeft = topRight.map(([x, y]) => [-x, y] as Vec2).reverse();
  const bottomLeft = topRight.map(([x, y]) => [-x, -y] as Vec2);
  const bottomRight = topRight.map(([x, y]) => [x, -y] as Vec2).reverse();

  const vertices: Vec2[] = [...topRight, ...topLeft, ...bottomLeft, ...bottomRight];

  // Center the shape at origin
  const centered = vertices.map(([x, y]) => [x - w / 2, y - h / 2] as Vec2);
  return new CrossSection(centered).extrude(1);
}

// Generate the bento box shell (origin at center of bottom face)
export async function bentoBox(
  height: number,
  width: number,
  depth: number,
  radius: number,
  wall: number,
  bottom: number,
): Promise<Manifold> {
  const innerRadius = Math.max(0, radius - wall);

  // Outer shell
  const outer = (await roundedRectangle([width, depth], radius)).extrude(height);

  // Inner cavity
  const innerNeg = (
    await roundedRectangle([width - 2 * wall, depth - 2 * wall], innerRadius)
  )
    .extrude(height - bottom)
    .translate([0, 0, bottom]);

  return outer.subtract(innerNeg);
}

// Generate compartment dividers
export async function dividers(
  cols: number,
  rows: number,
  innerWidth: number,
  innerDepth: number,
  wallThick: number,
  innerHeight: number,
  bottomThick: number,
): Promise<Manifold> {
  const { Manifold } = await ManifoldModule.get();
  let result: Manifold | null = null;

  const compWidth = innerWidth / cols;
  const compDepth = innerDepth / rows;

  // Column dividers
  for (let c = 1; c < cols; c++) {
    const x = -innerWidth / 2 + c * compWidth;
    let div = Manifold.cube([wallThick, innerDepth, innerHeight]);
    div = div.translate([x, 0, bottomThick]);
    result = result ? result.add(div) : div;
  }

  // Row dividers
  for (let r = 1; r < rows; r++) {
    const y = -innerDepth / 2 + r * compDepth;
    let div = Manifold.cube([innerWidth, wallThick, innerHeight]);
    div = div.translate([0, y, bottomThick]);
    result = result ? result.add(div) : div;
  }

  return result || Manifold.cube([0, 0, 0]); // empty fallback
}

// Generate gridfinity base plate
export async function gridfinityBase(
  outerWidth: number,
  outerDepth: number,
  cellCount: number,
): Promise<Manifold> {
  const { Manifold } = await ManifoldModule.get();
  const gfSize = 42;
  const gfHeight = 4;
  const gfHoleRadius = 3;

  let result: Manifold | null = null;

  for (let x = 0; x < cellCount; x++) {
    for (let y = 0; y < cellCount; y++) {
      const cx = -cellCount * gfSize / 2 + x * gfSize + gfSize / 2;
      const cy = -cellCount * gfSize / 2 + y * gfSize + gfSize / 2;

      const plate = Manifold.cube([gfSize - 0.5, gfSize - 0.5, gfHeight]);
      const hole = Manifold.cylinder(gfHeight + 0.1, gfHoleRadius, gfHoleRadius, 16);
      const cell = plate.subtract(hole).translate([cx, cy, -gfHeight]);

      result = result ? result.add(cell) : cell;
    }
  }

  return result || Manifold.cube([0, 0, 0]);
}

// Generate lid
export async function lid(
  width: number,
  depth: number,
  height: number,
  radius: number,
  wall: number,
): Promise<Manifold> {
  const lidHeight = 3;
  const lidInset = 1;

  // Outer lid
  const lidSection = await roundedRectangle([width, depth], radius);
  let lidResult = lidSection.extrude(lidHeight);

  // Inner lip
  const lipW = width - 2 * (wall + lidInset);
  const lipD = depth - 2 * (wall + lidInset);
  const lipH = lidHeight - 1;
  const lipR = Math.max(0, radius - wall - lidInset);
  const lipSection = await roundedRectangle([lipW, lipD], lipR);
  const lip = lipSection.extrude(lipH).translate([0, 0, -lipH]);

  lidResult = lidResult.subtract(lip);
  return lidResult;
}

/**
 * Tinte de modelos GLB con el color real del vehiculo.
 *
 * El proveedor gratuito devuelve una malla sin textura (material blanco). En
 * lugar de simular una textura, aplicamos el color declarado del vehiculo como
 * `baseColorFactor` del material. El resto del GLB (geometria, animaciones,
 * etc.) se conserva intacto.
 */

const GLB_MAGIC = 0x46546c67; // 'glTF'
const JSON_CHUNK_TYPE = 0x4e4f534a; // 'JSON'

type Rgb = [number, number, number];

const normalize = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const hexToRgb = (value: string): Rgb | null => {
  const cleaned = value.replace(/^#/, '').replace(/\s/g, '');
  if (!/^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(cleaned)) return null;
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((char) => char + char)
          .join('')
      : cleaned;
  return [
    parseInt(full.slice(0, 2), 16) / 255,
    parseInt(full.slice(2, 4), 16) / 255,
    parseInt(full.slice(4, 6), 16) / 255,
  ];
};

/**
 * Nombres habituales en espanol. El orden importa: las variantes mas
 * especificas van primero para que "gris oscuro" no caiga en "gris".
 */
const NAMED_COLORS: Array<{ names: string[]; rgb: Rgb }> = [
  { names: ['blanco perla', 'blanco nacar', 'perla', 'perlado', 'pearl'], rgb: [0.92, 0.91, 0.86] },
  { names: ['blanco', 'white'], rgb: [0.94, 0.94, 0.92] },
  { names: ['gris oscuro', 'gris grafito', 'grafito', 'graphite', 'carbon'], rgb: [0.22, 0.24, 0.26] },
  { names: ['gris claro', 'gris plata', 'plata', 'silver'], rgb: [0.75, 0.77, 0.79] },
  { names: ['gris', 'gray', 'grey'], rgb: [0.52, 0.55, 0.57] },
  { names: ['negro', 'black'], rgb: [0.06, 0.06, 0.07] },
  { names: ['rojo vino', 'vino', 'guindo', 'bordo', 'borgona', 'burgundy'], rgb: [0.42, 0.12, 0.17] },
  { names: ['rojo', 'red'], rgb: [0.78, 0.13, 0.13] },
  { names: ['azul marino', 'marino'], rgb: [0.09, 0.19, 0.37] },
  { names: ['azul cielo', 'celeste', 'celestial'], rgb: [0.49, 0.78, 0.89] },
  { names: ['azul', 'blue'], rgb: [0.12, 0.35, 0.66] },
  { names: ['verde oliva', 'oliva'], rgb: [0.42, 0.47, 0.27] },
  { names: ['verde', 'green'], rgb: [0.18, 0.49, 0.2] },
  { names: ['amarillo', 'yellow'], rgb: [0.95, 0.77, 0.06] },
  { names: ['naranja', 'orange'], rgb: [0.9, 0.49, 0.13] },
  { names: ['dorado', 'gold'], rgb: [0.79, 0.64, 0.15] },
  { names: ['marron', 'cafe', 'brown'], rgb: [0.42, 0.26, 0.15] },
  { names: ['beige', 'crema', 'cream'], rgb: [0.85, 0.79, 0.66] },
  { names: ['rosa', 'rosado', 'pink'], rgb: [0.89, 0.56, 0.69] },
  { names: ['morado', 'purpura', 'purple'], rgb: [0.42, 0.24, 0.6] },
  { names: ['turquesa', 'turquoise'], rgb: [0.25, 0.77, 0.69] },
  { names: ['cobre', 'copper'], rgb: [0.72, 0.45, 0.2] },
];

/** Convierte un color libre ("Rojo", "#c0392b") en componentes 0..1. */
export const parseVehicleColor = (input?: string | null): Rgb | null => {
  if (!input) return null;
  const raw = input.trim();
  if (!raw) return null;

  const direct = hexToRgb(raw);
  if (direct) return direct;

  const normalized = normalize(raw);
  for (const entry of NAMED_COLORS) {
    if (entry.names.some((name) => normalized.includes(normalize(name)))) {
      return entry.rgb;
    }
  }
  return null;
};

const tintGltf = (gltf: Record<string, unknown>, rgb: Rgb): void => {
  const colorFactor = [rgb[0], rgb[1], rgb[2], 1];
  const materials = gltf.materials as
    | Array<Record<string, unknown>>
    | undefined;

  if (!Array.isArray(materials) || materials.length === 0) {
    gltf.materials = [
      {
        name: 'ColorVehiculo',
        pbrMetallicRoughness: {
          baseColorFactor: colorFactor,
          metallicFactor: 0.15,
          roughnessFactor: 0.55,
        },
      },
    ];
    const meshes = gltf.meshes as
      | Array<{ primitives?: Array<Record<string, unknown>> }>
      | undefined;
    meshes?.forEach((mesh) => {
      mesh.primitives?.forEach((primitive) => {
        if (primitive.material === undefined) primitive.material = 0;
      });
    });
    return;
  }

  materials.forEach((material) => {
    const pbr = (material.pbrMetallicRoughness ??
      (material.pbrMetallicRoughness = {})) as Record<string, unknown>;
    const previous = pbr.baseColorFactor as number[] | undefined;
    const alpha =
      Array.isArray(previous) && typeof previous[3] === 'number'
        ? previous[3]
        : 1;
    pbr.baseColorFactor = [rgb[0], rgb[1], rgb[2], alpha];

    const extensions = material.extensions as
      | Record<string, Record<string, unknown>>
      | undefined;
    const specGloss = extensions?.KHR_materials_pbrSpecularGlossiness;
    if (specGloss) {
      specGloss.diffuseFactor = [rgb[0], rgb[1], rgb[2], alpha];
    }
  });
};

/**
 * Aplica el tinte al primer chunk JSON del GLB y reconstruye el contenedor.
 * Si el archivo no es un GLB valido, se devuelve sin cambios.
 */
export const tintGlbWithVehicleColor = (
  buffer: Buffer,
  color?: string | null,
): Buffer => {
  const rgb = parseVehicleColor(color);
  if (!rgb) return buffer;
  if (buffer.length < 20 || buffer.readUInt32LE(0) !== GLB_MAGIC) {
    return buffer;
  }
  if (buffer.readUInt32LE(4) !== 2) return buffer;

  const declaredLength = buffer.readUInt32LE(8);
  const totalLength = Math.min(declaredLength, buffer.length);

  const chunks: Array<{ type: number; data: Buffer }> = [];
  let jsonData: Buffer | null = null;
  let offset = 12;

  while (offset + 8 <= totalLength) {
    const length = buffer.readUInt32LE(offset);
    const type = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + length;
    if (end > buffer.length) return buffer;
    const data = buffer.subarray(start, end);
    if (type === JSON_CHUNK_TYPE && !jsonData) {
      jsonData = data;
    } else {
      chunks.push({ type, data });
    }
    offset = end;
  }

  if (!jsonData) return buffer;

  let gltf: Record<string, unknown>;
  try {
    gltf = JSON.parse(jsonData.toString('utf8')) as Record<string, unknown>;
  } catch {
    return buffer;
  }

  tintGltf(gltf, rgb);

  const jsonBytes = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonLength = Math.ceil(jsonBytes.length / 4) * 4;
  const jsonChunk = Buffer.alloc(jsonLength, 0x20);
  jsonBytes.copy(jsonChunk);

  const extraLength = chunks.reduce(
    (sum, chunk) => sum + 8 + chunk.data.length,
    0,
  );
  const output = Buffer.alloc(12 + 8 + jsonChunk.length + extraLength);

  output.writeUInt32LE(GLB_MAGIC, 0);
  output.writeUInt32LE(2, 4);
  output.writeUInt32LE(output.length, 8);

  let cursor = 12;
  output.writeUInt32LE(jsonChunk.length, cursor);
  output.writeUInt32LE(JSON_CHUNK_TYPE, cursor + 4);
  jsonChunk.copy(output, cursor + 8);
  cursor += 8 + jsonChunk.length;

  chunks.forEach((chunk) => {
    output.writeUInt32LE(chunk.data.length, cursor);
    output.writeUInt32LE(chunk.type, cursor + 4);
    chunk.data.copy(output, cursor + 8);
    cursor += 8 + chunk.data.length;
  });

  return output;
};

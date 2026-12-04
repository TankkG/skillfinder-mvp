import { describe, expect, it } from 'vitest';
import { parseVehicleColor, tintGlbWithVehicleColor } from './glbColor';

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK_TYPE = 0x4e4f534a;

const buildGlb = (gltf: Record<string, unknown>): Buffer => {
  const jsonBytes = Buffer.from(JSON.stringify(gltf), 'utf8');
  const paddedLength = Math.ceil(jsonBytes.length / 4) * 4;
  const jsonChunk = Buffer.alloc(paddedLength, 0x20);
  jsonBytes.copy(jsonChunk);

  const output = Buffer.alloc(12 + 8 + jsonChunk.length);
  output.writeUInt32LE(GLB_MAGIC, 0);
  output.writeUInt32LE(2, 4);
  output.writeUInt32LE(output.length, 8);
  output.writeUInt32LE(jsonChunk.length, 12);
  output.writeUInt32LE(JSON_CHUNK_TYPE, 16);
  jsonChunk.copy(output, 20);
  return output;
};

const readGltf = (buffer: Buffer): Record<string, any> => {
  const length = buffer.readUInt32LE(12);
  return JSON.parse(buffer.subarray(20, 20 + length).toString('utf8'));
};

describe('tinte del modelo 3D con el color del vehiculo', () => {
  it('reconoce colores en espanol y hexadecimales', () => {
    expect(parseVehicleColor('Rojo')).toEqual([0.78, 0.13, 0.13]);
    expect(parseVehicleColor('azul marino')).toEqual([0.09, 0.19, 0.37]);
    expect(parseVehicleColor('#ff0000')).toEqual([1, 0, 0]);
    expect(parseVehicleColor('color inexistente')).toBeNull();
    expect(parseVehicleColor(null)).toBeNull();
  });

  it('aplica el color al material conservando el alpha original', () => {
    const buffer = buildGlb({
      asset: { version: '2.0' },
      materials: [
        {
          pbrMetallicRoughness: {
            baseColorFactor: [1, 1, 1, 0.6],
          },
        },
      ],
    });

    const tinted = tintGlbWithVehicleColor(buffer, 'Rojo');
    const gltf = readGltf(tinted);

    expect(tinted.subarray(0, 4).toString('ascii')).toBe('glTF');
    expect(
      gltf.materials[0].pbrMetallicRoughness.baseColorFactor,
    ).toEqual([0.78, 0.13, 0.13, 0.6]);
  });

  it('crea un material con color cuando el GLB no trae materiales', () => {
    const buffer = buildGlb({
      asset: { version: '2.0' },
      meshes: [{ primitives: [{ attributes: {} }] }],
    });

    const gltf = readGltf(tintGlbWithVehicleColor(buffer, 'Azul'));

    expect(gltf.materials).toHaveLength(1);
    expect(gltf.materials[0].pbrMetallicRoughness.baseColorFactor).toEqual([
      0.12, 0.35, 0.66, 1,
    ]);
    expect(gltf.meshes[0].primitives[0].material).toBe(0);
  });

  it('no altera el archivo si el color no se reconoce o no es un GLB', () => {
    const buffer = buildGlb({
      asset: { version: '2.0' },
      materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] } }],
    });

    expect(tintGlbWithVehicleColor(buffer, 'inexistente')).toBe(buffer);

    const notGlb = Buffer.from('esto no es un glb');
    expect(tintGlbWithVehicleColor(notGlb, 'Rojo')).toBe(notGlb);
  });
});

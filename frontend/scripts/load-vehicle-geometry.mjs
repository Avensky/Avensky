import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco from 'draco3dgltf';
import { MeshoptDecoder } from 'meshoptimizer';
import { Texture } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

let decoder;

/** Headless diagnostics only. Decode the real vertex/index buffers and retain
 * texture references/material policies, replacing image uploads with textures
 * that have no image. This is not a visual/GPU or texture quality test. */
export async function loadVehicleGeometry(bytes) {
  const io = new NodeIO();
  const input = await io.binaryToJSON(bytes);
  const codecs = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression'];
  // Re-exporting a plain GLB interleaves separate attributes, which makes
  // movable parts such as the Centennial suspension fail their layout check.
  let decoded = bytes;
  if (input.json.extensionsUsed?.some(name => codecs.includes(name))) {
    decoder ??= draco.createDecoderModule();
    await MeshoptDecoder.ready;
    io.registerExtensions(ALL_EXTENSIONS).registerDependencies({
      'draco3d.decoder': await decoder, 'meshopt.decoder': MeshoptDecoder,
    });
    const document = await io.readJSON(input);
    for (const extension of document.getRoot().listExtensionsUsed()) {
      if (codecs.includes(extension.extensionName)) extension.dispose();
    }
    decoded = await io.writeBinary(document);
  }
  const loader = new GLTFLoader();
  loader.register(parser => {
    parser.loadTextureImage = async () => new Texture();
    return { name: 'headless-vehicle-images' };
  });
  return loader.parseAsync(decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength), '');
}

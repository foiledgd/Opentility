import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
async function loadGLB(buffer) {
  return new GLTFLoader().parseAsync(buffer, '');
}
window.A3D = { THREE, loadGLB };

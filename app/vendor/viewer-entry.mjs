import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
async function loadGLB(name){
 const asset = document.getElementById('glb-'+name);
 if(!asset) throw Error('Missing model '+name);
 const bytes=Uint8Array.from(atob(asset.textContent.trim()), c=>c.charCodeAt(0));
 return new GLTFLoader().parseAsync(bytes.buffer, '');
}
window.A3D={THREE,loadGLB};

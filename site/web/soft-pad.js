// Rasterize the same GLB mesh, pose and camera on systems without WebGL 2.
// The controller stays entirely inside the camera frustum at every allowed angle.
function softwarePadRenderer(canvas, T) {
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) throw Error('Canvas unavailable');
  const meshes = new WeakMap(), textures = new WeakMap();
  const vp = new T.Matrix4(), mvp = new T.Matrix4(), normal = new T.Matrix3();
  const color = new T.Color();
  let width, height, pixels, depth, ratio = 1;

  function texture(map) {
    const image = map?.image;
    if (!image?.width) return null;
    if (textures.has(image)) return textures.get(image);
    const sheet = document.createElement('canvas');
    sheet.width = image.width;
    sheet.height = image.height;
    const ctx = sheet.getContext('2d', {willReadFrequently:true});
    ctx.drawImage(image, 0, 0);
    const atlas = ctx.getImageData(0, 0, sheet.width, sheet.height);
    textures.set(image, atlas);
    return atlas;
  }

  function prepare(g) {
    if (meshes.has(g)) return meshes.get(g);
    const p = g.attributes.position, uv = g.attributes.uv, n = g.attributes.normal;
    // Read through the getters only once, including interleaved and quantized data.
    const data = new Float32Array(p.count * 8);
    for (let i=0, k=0; i<p.count; i++, k+=8) {
      data[k]=p.getX(i); data[k+1]=p.getY(i); data[k+2]=p.getZ(i);
      data[k+3]=n.getX(i); data[k+4]=n.getY(i); data[k+5]=n.getZ(i);
      data[k+6]=uv.getX(i); data[k+7]=uv.getY(i);
    }
    const result = {data, coords: new Float32Array(p.count * 7), indices: g.index.array};
    meshes.set(g,result);
    return result;
  }

  function draw(mesh) {
    if (!mesh.isMesh || !mesh.visible) return;
    const mat = mesh.material;
    const atlas = texture(mat.map);
    const tw=atlas?.width || 1, th=atlas?.height || 1;
    const tex=atlas?.data || [195,198,202,255];
    const {data,coords:q,indices} = prepare(mesh.geometry);
    const m = mvp.multiplyMatrices(vp,mesh.matrixWorld).elements;
    const r = normal.getNormalMatrix(mesh.matrixWorld).elements;
    const gloss = mat.roughness < .4 ? 50 : mat.roughness < .55 ? 24 : 10;
    const gain = mat.emissiveIntensity || 0;
    color.copy(mat.emissive).convertLinearToSRGB();
    const red=color.r*gain*220, green=color.g*gain*220, blue=color.b*gain*220;
    for (let i=0,j=0; i<data.length; i+=8,j+=7) {
      const x=data[i], y=data[i+1], z=data[i+2];
      const w=1/(m[3]*x+m[7]*y+m[11]*z+m[15]);
      q[j]   = (1+(m[0]*x+m[4]*y+m[8]*z+m[12])*w)*width*.5;
      q[j+1] = (1-(m[1]*x+m[5]*y+m[9]*z+m[13])*w)*height*.5;
      q[j+2] = w;
      q[j+3] = data[i+6]*(tw-1)*w;
      q[j+4] = data[i+7]*(th-1)*w;
      const a=data[i+3],b=data[i+4],c=data[i+5];
      let nx=r[0]*a+r[3]*b+r[6]*c, ny=r[1]*a+r[4]*b+r[7]*c, nz=r[2]*a+r[5]*b+r[8]*c;
      const inv=1/Math.sqrt(nx*nx+ny*ny+nz*nz || 1);
      nx*=inv; ny*=inv; nz*=inv;
      const key=Math.max(0,-.55*nx+.82*ny-.14*nz);
      const fill=Math.max(0,.22*nx+.44*ny-.87*nz);
      const edge=Math.max(0,.84*nx+.28*ny+.45*nz);
      // The camera looks straight down the Y axis. A soft highlight follows the moving surface.
      const shine=Math.max(0,-.29*nx+.954*ny-.073*nz);
      const rim=Math.max(0,-.26*nx-.64*ny+.72*nz);
      q[j+5]=.49+.38*key+.19*fill+.18*edge+.26*rim;
      q[j+6]=gloss*(shine**24) + 9*(1-Math.abs(ny))**3;
    }
    const out=pixels.data;
    for (let i=0; i<indices.length; i+=3) {
      const a=indices[i]*7, b=indices[i+1]*7, c=indices[i+2]*7;
      const x0=q[a], y0=q[a+1], x1=q[b], y1=q[b+1], x2=q[c], y2=q[c+1];
      const dx=x1-x0,dy=y1-y0,ex=x2-x0,ey=y2-y0,det=dx*ey-ex*dy;
      if (Math.abs(det)<.00001) continue;
      const xMin=Math.max(0, Math.ceil(Math.min(x0,x1,x2)-.5));
      const xMax=Math.min(width-1, Math.floor(Math.max(x0,x1,x2)-.5));
      const yMin=Math.max(0, Math.ceil(Math.min(y0,y1,y2)-.5));
      const yMax=Math.min(height-1, Math.floor(Math.max(y0,y1,y2)-.5));
      if (xMin>xMax || yMin>yMax) continue;
      const db=ey/det, dc=-dy/det;
      const start=xMin+.5-x0;
      for (let y=yMin;y<=yMax;y++) {
        const h=y+.5-y0;
        let lb=start*db-h*ex/det, lc=start*dc+h*dx/det;
        let k=y*width+xMin;
        for (let x=xMin; x<=xMax; x++,k++,lb+=db,lc+=dc) {
          const la=1-lb-lc;
          if (la<-.000001 || lb<-.000001 || lc<-.000001) continue;
          const w=la*q[a+2]+lb*q[b+2]+lc*q[c+2];
          if (w<=depth[k]) continue;
          depth[k]=w;
          const u=Math.round((la*q[a+3]+lb*q[b+3]+lc*q[c+3])/w);
          const v=Math.round((la*q[a+4]+lb*q[b+4]+lc*q[c+4])/w);
          const t=(v*tw+u)*4, off=k*4;
          const light=la*q[a+5]+lb*q[b+5]+lc*q[c+5];
          const shine=la*q[a+6]+lb*q[b+6]+lc*q[c+6];
          out[off]=tex[t]*light+shine+red;
          out[off+1]=tex[t+1]*light+shine+green;
          out[off+2]=tex[t+2]*light*1.025+shine+blue;
          out[off+3]=255;
        }
      }
    }
  }
  return {
    shadowMap: {},
    setClearColor() {},
    setPixelRatio(value) { ratio = value; },
    setSize(w,h) {
      const scale=Math.min(ratio,Math.sqrt(450000/(w*h)));
      const x=Math.max(1, Math.round(w*scale)), y=Math.max(1, Math.round(h*scale));
      if (width===x && height===y) return;
      width=canvas.width=x;
      height=canvas.height=y;
      depth=new Float32Array(width*height);
      pixels=context.createImageData(width,height);
    },
    render(scene,camera) {
      if (!pixels) return;
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      depth.fill(0);
      pixels.data.fill(0);
      scene.traverseVisible(draw);
      context.putImageData(pixels,0,0);
    }
  };
}

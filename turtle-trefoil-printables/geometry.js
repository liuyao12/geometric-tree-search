import * as T from './three.module.min.js';

async function fetchFile(url,type){
  const response=await fetch(url);
  if(!response.ok) throw Error(url);
  return response[type]();
}
export async function loadSet(){
  const [data,buffer]=await Promise.all([fetchFile('models/gallery.json','json'),fetchFile('meshes/board.stl','arrayBuffer')]);
  const stl=new DataView(buffer),n=stl.getUint32(80,true),coords=new Float32Array(n*9);
  for(let i=0;i<n;i++)for(let j=0;j<9;j++)coords[i*9+j]=stl.getFloat32(96+i*50+j*4,true);
  return {...data,board:{regions:[[coords]],color:'#efe3c4'}};
}

// The two indexed regions come from the printable 3MF, in board coordinates.
export function geometryFor({regions,color}){
  const length=regions.reduce((n,[v,indices])=>n+(indices?3*indices.length:v.length),0);
  const positions=new Float32Array(length),colors=new Float32Array(length);
  let offset=0;
  for(const [i,[v,indices]] of regions.entries()){
    const rgb=new T.Color(i?'#1763cb':color);
    const count=indices?indices.length:v.length/3;
    for(let j=0;j<count;j++){
      const index=3*(indices?indices[j]:j);
      for(let k=0;k<3;k++) positions[offset+k]=v[index+k];
      rgb.toArray(colors,offset);offset+=3;
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.BufferAttribute(colors,3));
  geometry.computeVertexNormals();geometry.computeBoundingBox();
  return geometry;
}

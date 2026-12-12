import * as THREE from 'three';

// The house occupies only a small part of the street. A pair of small, filtered
// volumes stores the light falling on its surfaces and the direction it came
// from. Nothing here adds a light, a shadow pass or a postprocess to the street.
// All coordinates are in the finished building, in metres.
const hall=[-9,3,11.42,12.60], living=[-9,-4.74,8.3,12.60], dining=[-5.25,-1.1,8.3,11.97];
const entry=[-1.10,3,8.30,12.60], bed=[-9,-4.95,12.60,16.10];
const kitchen=[-4.95,-1.1,12.13,16.10], study=[-1.1,1,12.60,16.10], bath=[1,3,12.60,16.10];
const engawa=[-8.56,-1.96,16.09,17.08];
const gold=[1,.48,.145], ivory=[1,.685,.397], paper=[1,.563,.236], sky=[.23,.48,1];
const emitters=[
  // x, y, z, radii of the pool, illuminance at the source, tint, room
  [-8.46,1.68,11.25,2.61,2.26,2.37,3.19,gold,living],
  [-8.72,1.90,8.58,1.90,1.88,1.98,2.14,paper,living],
  [-7.05,2.08,9.84,1.91,2.65,1.96,3.61,ivory,living],
  [-6.95,1.24,12.24,1.88,1.37,1.45,3.62,gold,living],
  [-7.36,2.02,8.72,1.84,2.34,1.54,2.54,paper,living],
  [-6.42,1.64,8.47,1.74,1.80,1.37,.75,sky,living],
  [-3.24,2.23,9.67,2.33,2.80,2.1,3.88,paper,dining],
  [-2.66,2.09,8.54,1.65,1.83,1.36,2.06,gold,dining],
  [-4.88,1.49,9.81,1.26,1.71,1.44,1.05,gold,dining],
  [-1.46,1.54,10.33,1.65,1.94,1.76,.66,gold,dining],
  [-3.51,1.79,12.06,3.06,2.24,1.50,1.41,paper,hall],
  [-.31,1.90,12.12,1.82,2.06,1.16,1.34,gold,hall],
  [1.89,1.80,8.56,2.48,2.32,1.85,2.73,paper,entry],
  [2.40,1.30,9.04,1.37,1.68,1.35,2.89,gold,entry],
  [-.62,1.84,9.46,2.24,2.43,1.83,2.68,gold,entry],
  [2.36,1.85,10.85,1.73,1.91,1.59,1.97,paper,entry],
  [.77,.39,10.015,2.09,.62,.69,1.36,gold,entry],
  [-8.32,.71,16.50,1.08,1.32,.83,3.39,gold,engawa],
  [-7.33,1.37,16.19,1.91,1.72,.94,1.14,paper,engawa],
  [-5.04,1.76,16.21,1.57,1.90,.79,1.84,gold,engawa],
  [-2.23,.69,16.50,1.12,1.29,.84,3.46,gold,engawa],
  [-3.52,1.36,16.23,1.42,1.95,.95,1.06,paper,engawa],
  [-7.99,2.35,13.47,1.73,2.68,2.08,1.79,gold,bed],
  [-8.73,1.75,14.63,2.36,2.19,1.52,1.52,paper,bed],
  [-7.12,1.66,15.97,2.61,2.05,1.78,.86,sky,bed],
  [-5.58,1.82,14.64,1.72,2.09,1.70,.99,gold,bed],
  [-4.42,2.49,13.79,1.75,2.11,1.61,2.10,gold,kitchen],
  [-4.65,1.95,15.51,1.79,2.10,1.38,1.78,paper,kitchen],
  [-3.39,2.33,14.45,1.77,2.29,1.77,2.83,ivory,kitchen],
  [-1.69,2.11,14.17,1.48,1.73,1.82,2.81,paper,kitchen],
  [-2.72,1.96,15.70,2.04,1.85,1.34,2.13,ivory,kitchen],
  [-.71,1.84,13.67,1.80,2.27,1.85,2.41,gold,study],
  [.48,1.60,15.52,1.16,1.38,1.10,3.51,ivory,study],
  [-.58,1.96,15.91,1.54,1.95,1.69,1.30,paper,study],
  [2.05,2.01,15.64,1.78,1.95,1.87,2.12,paper,bath],
  [1.32,1.30,15.38,1.08,1.28,1.31,1.56,gold,bath],
  [2.59,1.92,13.42,1.62,2.00,1.28,2.07,ivory,bath],
  [1.14,1.87,14.27,1.06,1.72,1.27,.89,gold,bath]
];

// x, z, width, depth, floor height, distance of penumbra, shadow strength.
// A room keeps its edge shadows when an obstructing partition is cut away.
const contacts=[
  [-8.47,9.88,.88,2.13],[-7.17,9.88,.75,1.27],[-5.30,9.91,.46,1.79],
  [-5.81,8.59,.80,.37],[-6.94,8.62,1.40,.40],[-5.40,11.12,.42,.44],
  [-7.48,12.40,1.74,.37],[-8.57,12.08,.47,.47],[-8.49,11.18,.34,.34],
  [-3.24,9.77,1.41,1.33,.41,.36,.38],[-3.26,8.59,1.77,.39],
  [-7.93,14.54,1.76,2.20],[-6.76,13.45,.49,.44],[-5.31,14.8,.45,1.21],
  [-8.51,15.76,.38,.33],[-1.58,15.48,.77,.84],[-2.83,15.68,1.63,.60],
  [-1.50,14.20,.72,1.63],[-4.62,13.44,.44,1.22],[-3.49,14.40,1.01,.51],
  [2.54,9.48,.48,1.28,.33],[2.49,10.84,.64,.67],[-.68,8.83,.26,.26,.33],
  [.016,15.54,1.62,.58],[.016,14.95,.39,.39],[-.79,13.86,.35,1.02],
  [1.99,15.42,1.51,1.03],[2.66,13.45,.48,.65],[1.39,13.57,.67,.45],
  [-7.73,16.54,.68,.53],[-2.62,16.63,.24,.24],
  [-8.32,16.50,.233,.233],[-2.23,16.50,.233,.233],
  [-9,12.2,.04,7.8],[3,12.2,.04,7.8],[-3,16.1,12,.04],[-3,8.3,12,.04,.34],
  [-7.81,12.60,2.4,.07],[-4.95,14.35,.05,3.50],[-1.10,14.35,.05,3.50],
  [1,14.35,.05,3.50],[-1.10,9.19,.05,1.78,.34]
];
const nx=144,ny=34,nz=106,delta=1/12;
const start=new THREE.Vector3(-9,.27,8.28);
const span=new THREE.Vector3(nx,ny,nz).multiplyScalar(delta);
const clampByte=v=>Math.max(0,Math.min(255,Math.round(v)));
function volume(bytes){
  const texture=new THREE.Data3DTexture(bytes,nx,ny,nz);
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

function bake(){
  const size=nx*ny*nz,energy=new Float32Array(size*3),moment=new Float32Array(size*3);
  const flux=new Uint8Array(size*4),vector=new Uint8Array(size*4);
  const low=(v,base)=>Math.max(0,Math.floor((v-base)/delta));
  const high=(v,base,n)=>Math.min(n,Math.ceil((v-base)/delta));
  const ox=start.x+.5*delta,oy=start.y+.5*delta,oz=start.z+.5*delta;
  for(const [x,y,z,rx,ry,rz,power,tint,[x0,x1,z0,z1]] of emitters){
    const ia=low(Math.max(x0,x-rx),start.x),ib=high(Math.min(x1,x+rx),start.x,nx);
    const ja=low(y-ry,start.y),jb=high(y+ry,start.y,ny);
    const ka=low(Math.max(z0,z-rz),start.z),kb=high(Math.min(z1,z+rz),start.z,nz);
    for(let k=ka;k<kb;k++)for(let j=ja;j<jb;j++){
      const dz=z-oz-k*delta,dy=y-oy-j*delta,q=dz*dz/(rz*rz)+dy*dy/(ry*ry);
      if(q>=1)continue;
      for(let i=ia;i<ib;i++){
        const dx=x-ox-i*delta,d=q+dx*dx/(rx*rx);
        if(d>=1)continue;
        const index=((k*ny+j)*nx+i)*3;
        const e=power*(1-d)*(1-d)/(1+3.3*d);
        const m=e/Math.sqrt(dx*dx+dy*dy+dz*dz+.0625);
        energy[index]+=e*tint[0];energy[index+1]+=e*tint[1];energy[index+2]+=e*tint[2];
        moment[index]+=dx*m;moment[index+1]+=dy*m;moment[index+2]+=dz*m;
      }
    }
  }
  for(let n=0;n<size;n++){
    const a=n*3,b=n*4,r=energy[a]+.28;
    for(let c=0;c<3;c++){
      flux[b+c]=clampByte(Math.sqrt(energy[a+c])*104);
      vector[b+c]=clampByte(127.5+moment[a+c]*126/r);
    }
    flux[b+3]=255;
  }
  for(const [x,z,w,d,base=.41,edge=.208,strength=.55] of contacts){
    const ia=low(x-w*.5-edge,start.x),ib=high(x+w*.5+edge,start.x,nx);
    const ka=low(z-d*.5-edge,start.z),kb=high(z+d*.5+edge,start.z,nz);
    const top=high(base+edge,start.y,ny);
    for(let k=ka;k<kb;k++)for(let i=ia;i<ib;i++){
      const dx=Math.max(0,Math.abs(x-ox-i*delta)-w*.5),dz=Math.max(0,Math.abs(z-oz-k*delta)-d*.5);
      for(let j=0;j<top;j++){
        const dy=Math.max(0,oy+j*delta-base);
        const u=Math.max(0,1-(dx*dx+dz*dz+dy*dy)/(edge*edge));
        const a=4*((k*ny+j)*nx+i)+3;
        // The long thin entries are wall bases, not solid furniture.
        const weight=w<.08||d<.08?.46:1;
        flux[a]=Math.min(flux[a],clampByte(255*(1-weight*strength*u*u)));
      }
    }
  }
  return [volume(flux),volume(vector)];
}

// Cache short-range occlusion before the scene batches the solids. A real
// 3D contact stays under a cushion or a book from every orbit angle; the walls
// and the actor aren't baked in, so hiding them never leaves a silhouette.
export function furnitureContacts(stages,gl){
  // Some WebGL 2 drivers cap a volume at 256 texels per side. In that case
  // keep the original light grid; only the contact layer loses a little detail.
  const scale=gl.getParameter(gl.MAX_3D_TEXTURE_SIZE)>=2*Math.max(nx,ny,nz)?2:1;
  const sx=nx*scale,sy=ny*scale,sz=nz*scale,rate=scale/delta;
  const coverage=new Uint8Array(sx*sy*sz),scratch=new Uint8Array(coverage.length);
  const box=new THREE.Box3();
  for(const {g} of stages){
    if(!g.name.startsWith('Home furniture ·'))continue;
    g.updateWorldMatrix(true,true);
    g.traverse(o=>{
      if(!o.isMesh||!o.material.isMeshStandardMaterial||o.material.transparent||
         o.material.emissiveIntensity>0&&o.material.emissive.getHex()!==0)return;
      const geometry=o.geometry;
      // Leave rod work, curtains and irregular paintings out of the stencil.
      if(!['BoxGeometry','RoundedBoxGeometry','CylinderGeometry','SphereGeometry'].includes(geometry.type))return;
      if(!geometry.boundingBox)geometry.computeBoundingBox();
      box.copy(geometry.boundingBox).applyMatrix4(o.matrixWorld);
      const a=box.min.sub(start).multiplyScalar(rate),b=box.max.sub(start).multiplyScalar(rate);
      if(Math.min(b.x-a.x,b.y-a.y,b.z-a.z)<.34)return;
      const ix=Math.max(0,Math.floor(a.x)),jx=Math.min(sx,Math.ceil(b.x));
      const iy=Math.max(0,Math.floor(a.y)),jy=Math.min(sy,Math.ceil(b.y));
      const iz=Math.max(0,Math.floor(a.z)),jz=Math.min(sz,Math.ceil(b.z));
      for(let k=iz;k<jz;k++)for(let j=iy;j<jy;j++){
        const cut=255*Math.min(1,k+1-a.z,b.z-k)*Math.min(1,j+1-a.y,b.y-j);
        for(let i=ix;i<jx;i++){
          const n=(k*sy+j)*sx+i;
          coverage[n]=Math.max(coverage[n],cut*Math.min(1,i+1-a.x,b.x-i));
        }
      }
    });
  }
  // Five-tap blur, clipped per row, column and slice. Treat the space
  // beyond each edge as empty instead of wrapping into the opposite room.
  function blur(input,output,stride,length){
    const band=stride*length;
    for(let base=0;base<input.length;base+=band){
      for(let j=0;j<length;j++){
        const off=base+j*stride;
        const a=j>1,b=j>0,c=j+1<length,d=j+2<length;
        for(let i=off;i<off+stride;i++){
          output[i]=((a?input[i-2*stride]:0)+4*(b?input[i-stride]:0)+6*input[i]
            +4*(c?input[i+stride]:0)+(d?input[i+2*stride]:0))>>4;
        }
      }
    }
  }
  blur(coverage,scratch,1,sx);blur(scratch,coverage,sx,sy);blur(coverage,scratch,sx*sy,sz);
  const t=new THREE.Data3DTexture(scratch,sx,sy,sz);
  t.format=THREE.RedFormat;t.minFilter=t.magFilter=THREE.LinearFilter;t.needsUpdate=true;
  return t;
}

const lightShader=`
  vec3 hp = vHomePoint;
  vec3 uvh = (hp - homeStart) / homeSpan;
  vec3 edge = min(uvh,1.0-uvh) * homeSpan;
  float interior = smoothstep(-.02,.087,min(edge.x,edge.z)) * smoothstep(.0,.045,edge.y);
  float veranda = smoothstep(16.03,16.20,hp.z);
  interior *= 1.0 - veranda * (1.0 - smoothstep(-8.63,-8.39,hp.x) * (1.0-smoothstep(-2.10,-1.89,hp.x)));
  if (interior > .001) {
    vec3 hn = inverseTransformDirection(normal, viewMatrix);
    vec4 field = texture(homeLight, uvh);
    vec3 axis = texture(homeDirection,uvh).rgb * 2.0 - 1.0;
    vec3 irradiance = (field.rgb * field.rgb * 6.01) * (.60+.49*dot(hn,axis));
    // The switchable bedside lamp and screen bounce respond immediately.
    vec3 toLamp=vec3(-6.842,1.10,13.406)-hp;
    float d2=dot(toLamp,toLamp);
    float room=smoothstep(12.58,12.72,hp.z)*(1.-smoothstep(-5.08,-4.95,hp.x));
    float falloff=max(0.,1.-.21*d2);
    irradiance+=bedLight*room*vec3(1.,.515,.185)*falloff*falloff
      *(.56+.51*dot(hn,toLamp*inversesqrt(.045+d2)))/(.16+1.60*d2);
    vec3 toScreen=vec3(-5.43,1.47,9.91)-hp;
    float screen=tvLight*smoothstep(.0,.25,toScreen.x)*max(.0,1.-.42*dot(toScreen,toScreen));
    irradiance+=screen*vec3(.030,.125,.23);
    vec3 ambient=mix(vec3(.170,.124,.120),vec3(.047,.067,.102),veranda)*(.78+.22*hn.y);
    vec3 reflected=(outgoingLight-totalEmissiveRadiance)*.43;
    vec3 surface=uvh+.068*hn/homeSpan;
    float nearOcclusion=texture(homeContact,surface).r;
    vec3 incident=axis-hn*min(0.,dot(hn,axis));
    float nearShadow=texture(homeContact,surface+.126*incident/homeSpan).r;
    float ao=1.-.43*smoothstep(.075,.72,nearOcclusion);
    float key=1.-.46*smoothstep(.11,.71,nearShadow);
    vec3 local=(diffuseColor.rgb*(ambient+irradiance*key)+reflected)*field.a*ao;
    outgoingLight=mix(outgoingLight,local+totalEmissiveRadiance,interior);
  }
`;

export function lightHome(stages,shell,visuals,contact){
  const [radiance,direction]=bake();
  const uniforms={homeContact:{value:contact},homeLight:{value:radiance},homeDirection:{value:direction},
    homeStart:{value:start},homeSpan:{value:span},bedLight:{value:1},tvLight:{value:1}};
  function compile(shader){
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='varying vec3 vHomePoint;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nvHomePoint = (modelMatrix * vec4(transformed, 1.)).xyz;');
    shader.fragmentShader=`
      varying vec3 vHomePoint;
      uniform highp sampler3D homeLight,homeDirection,homeContact;
      uniform vec3 homeStart,homeSpan;
      uniform float bedLight,tvLight;
    `+shader.fragmentShader.replace('#include <opaque_fragment>',lightShader+'\n#include <opaque_fragment>');
  }
  // Materials from the kit may also occur on the sidewalk. Never patch a
  // shared original. Named prints still refer to the same writable canvases.
  const materials=new Map();
  function shade(m){
    if(!m.isMeshStandardMaterial||m.transparent)return m;
    if(!materials.has(m)){
      const lit=m.clone();lit.onBeforeCompile=compile;
      lit.customProgramCacheKey=()=>'amane-interior-1';materials.set(m,lit);
    }
    return materials.get(m);
  }
  const walls=new Set(shell.walls.map(w=>w.object));
  for(const {g} of stages){
    if(!walls.has(g)&&!g.name.startsWith('Home furniture ·')&&g!==shell.floor&&g!==shell.sills)continue;
    g.traverse(o=>{
      if(o.isMesh&&!o.isInstancedMesh)o.material=Array.isArray(o.material)?o.material.map(shade):shade(o.material);
    });
  }
  materials.clear();
  function sync(){
    uniforms.bedLight.value=Number(visuals.isPowered('bedroom.bedside'));
    uniforms.tvLight.value=Number(visuals.isPowered('living.tv'));
  }
  return {sync,dispose(){radiance.dispose();direction.dispose();contact.dispose();}};
}

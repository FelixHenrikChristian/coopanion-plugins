import * as THREE from 'three';

// Oak, thresholds and rush mats share the same walking plane. Leave a real
// opening for the living room so wood can never show through a tatami seam.
const living={x:-8.91,z:8.386,w:3.60,d:2.754},trim=.054;
export function layHomeFloor(k,parent) {
  const left=-9,back=8.30,width=12,depth=7.80,unit=128;
  const canvas=document.createElement('canvas');
  canvas.width=width*unit;canvas.height=Math.ceil(depth*unit);
  const c=canvas.getContext('2d');
  c.scale(unit,unit);c.translate(-left,-back);
  let seed=17321;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  function rect(x,z,w,h,color){c.fillStyle=color;c.fillRect(x,z,w,h)}
  function region(x0,z0,x1,z1){c.beginPath();c.rect(x0,z0,x1-x0,z1-z0);c.clip()}

  function planks(x0,z0,x1,z1,palette) {
    c.save();region(x0,z0,x1,z1);rect(x0,z0,x1-x0,z1-z0,'#775239');
    const rows=Math.ceil((z1-z0)/.215),pitch=(z1-z0)/rows;
    for(let j=0;j<rows;j++){
      const z=z0+j*pitch;
      for(let x=x0-(j%4)*.53;x<x1;){
        const w=1.59+.78*random(),h=pitch-.011;
        rect(x+.005,z+.005,w-.012,h,palette[Math.floor(random()*palette.length)]);
        rect(x+.009,z+.008,w-.021,.009,'rgba(255,237,206,.18)');
        // The long, slightly wavering lines follow the grain within each board.
        for(let i=0;i<4;i++){
          const y=z+.024+random()*(h-.049),begin=x+.035+random()*.15,end=x+w-.048-random()*.23;
          c.beginPath();c.moveTo(begin,y);c.bezierCurveTo(begin+w*.25,y+.018,begin+w*.5,y-.021,end,y+.005);
          c.strokeStyle=i%2?'rgba(117,77,56,.19)':'rgba(248,202,145,.21)';
          c.lineWidth=.006+random()*.003;c.stroke();
        }
        x+=w;
      }
    }
    c.restore();
  }
  const oak=['#b58861','#ba906a','#c69970','#b5916d','#b58461','#bf956a'];
  planks(-9,8.30,-1.1,12.60,oak);
  planks(-1.1,10.09,3,12.60,oak);
  planks(-4.95,12.60,-1.10,16.10,['#b3825c','#ba9166','#b48764','#bc9169','#b68b60']);

  const {x,z,w,d}=living;
  const sections=[
    [-9,8.30,x-trim,12.60],[x-trim,8.30,x+w+trim,z-trim],
    [x+w+trim,8.30,-1.1,12.60],[x-trim,z+d+trim,x+w+trim,12.60],
    [-1.1,10.09,3,12.60],[-4.95,12.60,-1.1,16.10]
  ];
  const xyz=[],uv=[],y=.410;
  for(const [x0,z0,x1,z1] of sections){
    k.box(parent,(x0+x1)/2,.362,(z0+z1)/2,x1-x0,.092,z1-z0,'#ac8d6c');
    for(const [x,z] of [[x0,z0],[x0,z1],[x1,z1],[x0,z0],[x1,z1],[x1,z0]]){
      xyz.push(x,y,z);uv.push((x-left)/width,1-(z-back)*unit/canvas.height);
    }
  }
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.computeVertexNormals();
  const floor=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:tex,roughness:.80,metalness:.01}));
  floor.name='Oak floors · living, kitchen and passage';floor.receiveShadow=true;parent.add(floor);
  for(const sign of [-1,1]){
    k.box(parent,x+w/2,y-.025,z+d/2+sign*(d+trim)/2,w+2*trim,.05,trim,'#98613c');
    k.box(parent,x+w/2+sign*(w+trim)/2,y-.025,z+d/2,trim,.05,d,'#98613c');
  }
  const materials={rush:tatamiMaterial(),heri:bindingMaterial()};
  // Each entry covers two grid squares. Rotate the grain with the mat and
  // stagger joints, keeping four corners from meeting at the same point.
  layMats(k,parent,materials,'Living',living,4,3,[
    [0,0,1,2],[1,0,2,1],[3,0,1,2],[1,1,2,1],[0,2,2,1],[2,2,2,1]
  ]);
  layMats(k,parent,materials,'Study',{x:-1.1,z:12.60,w:2.10,d:3.50},2,4,[
    [0,0,2,1],[0,1,1,2],[1,1,1,2],[0,3,2,1]
  ]);
  layMats(k,parent,materials,'Bedroom',{x:-9,z:12.60,w:4.05,d:3.50},4,4,[
    [0,0,2,1],[2,0,2,1],[0,1,1,2],[1,1,2,1],
    [3,1,1,2],[1,2,2,1],[0,3,2,1],[2,3,2,1]
  ]);
}

// The diamond weave is mapped only to the two long hems of each mat.
// The bevel and short ends remain separate faces, with no floating decals.
function bindingMaterial(){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=64;
  const c=canvas.getContext('2d');
  c.fillStyle='#3f5057';c.fillRect(0,0,256,64);
  c.fillStyle='#6e796f';c.fillRect(0,4,256,3);c.fillRect(0,57,256,3);
  c.fillStyle='#b2a178';c.fillRect(0,10,256,1);c.fillRect(0,53,256,1);
  c.lineWidth=2.4;c.strokeStyle='#b5a778';c.fillStyle='#968f72';
  for(let x=32;x<256;x+=64){
    c.beginPath();c.moveTo(x-22,32);c.lineTo(x,16);c.lineTo(x+22,32);c.lineTo(x,48);c.closePath();
    c.stroke();c.fillRect(x-4,28,8,8);
  }
  const map=new THREE.CanvasTexture(canvas);
  map.wrapS=THREE.RepeatWrapping;map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
  return new THREE.MeshStandardMaterial({map,roughness:.97,name:'Indigo cotton heri'});
}

// This is one continuous, neutral sample of fine woven fibres. Physical face
// colours live on the geometry, so even the coarsest mip or a grazing ray
// cannot mix dark binding into the pale rushes or the compressed short ends.
function tatamiMaterial(){
  const size=128,tau=Math.PI*2;
  const albedo=new Uint8Array(size*size),relief=new Uint8Array(size*size);
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const u=(x+.5)/size,v=(z+.5)/size;
    const drift=.095*Math.sin(tau*v)+.028*Math.sin(tau*(3*v+u));
    const ridge=Math.cos(tau*(u*8+drift));
    const broad=Math.sin(tau*(2*u-v))*.60+Math.sin(tau*(3*u+v))*.40;
    const cross=Math.cos(tau*(7*v+.02*Math.sin(tau*2*u)));
    const n=z*size+x;
    const stitch=Math.max(0,cross)**5*(.5+.5*Math.sin(tau*(u*4+v*3.5))**2);
    albedo[n]=Math.round(229+21*ridge+5*broad-14*stitch);
    relief[n]=Math.round(128+25*ridge+4*broad+8*stitch);
  }
  function repeat(bytes,monochrome){
    // RGB channel conversion is required for a colour map; bump only reads R.
    const data=monochrome?bytes:new Uint8Array(size*size*4);
    if(!monochrome){for(let i=0;i<bytes.length;i++)data.set([bytes[i],bytes[i],bytes[i],255],i*4);}
    const t=new THREE.DataTexture(data,size,size,monochrome?THREE.RedFormat:THREE.RGBAFormat);
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;
    t.anisotropy=4;t.generateMipmaps=true;t.needsUpdate=true;
    if(!monochrome)t.colorSpace=THREE.SRGBColorSpace;
    return t;
  }
  const mat=new THREE.MeshStandardMaterial({
    color:0xffffff,vertexColors:true,map:repeat(albedo,false),bumpMap:repeat(relief,true),
    bumpScale:.00028,roughness:.94,metalness:0
  });
  mat.name='Igusa rush and pressed straw';
  return mat;
}

// A fitted igusa mat, local X along its long axis and Z along its short
// axis. Long bindings follow the broad face over the bevel and down the side.
// Short ends reveal the pressed fibre and a slim dark fold of bottom paper.
function appendMat(buffers,cx,cz,length,width,across,index){
  const shade=across?[1,.985,.945]:[.882,.925,.878],phase=(index+1)*.173;
  const tone=1+.019*Math.cos((index+1)*53.5);
  const halfL=length/2,halfW=width/2,thick=.050,roll=.0030,lip=.0025,binding=.021,foot=.0009;
  const dyes=['#e9d8a2','#525f61','#b4a381','#8f8978'].map(c=>new THREE.Color(c));
  const light=new THREE.Color(),normal=new THREE.Vector3();
  const v1=new THREE.Vector3(),v2=new THREE.Vector3();
  function quad(a,b,c,d,slot,axis,desired){
    v1.fromArray(b).sub(v2.fromArray(a));v2.fromArray(c).sub(new THREE.Vector3(...a));normal.crossVectors(v1,v2);
    const verts=normal.dot(desired)>=0?[a,b,c,a,c,d]:[a,c,b,a,d,c];
    const dye=dyes[slot],gain=slot<2?tone:1;
    const bound=slot===1&&axis==='floor';
    const {positions,colors,texcoords}=bound?buffers.heri:buffers.rush;
    light.setRGB(dye.r*shade[0]*gain,dye.g*shade[1]*gain,dye.b*shade[2]*gain);
    for(const [x,y,z] of verts){
      positions.push(cx+(across?x:z),y,cz+(across?z:-x));
      if(bound){
        texcoords.push((.5+x/(2*topL))*Math.round(length/.209),(topW-Math.abs(z))/(binding-roll));
        continue;
      }
      colors.push(light.r,light.g,light.b);
      // The rush face has a fine crosswise rib. The edge core uses the same
      // neutral sample running horizontally in shallow compressed layers.
      if(slot===2)texcoords.push(y/.092+phase,z/.22);
      else if(slot===3)texcoords.push((y+x)/.16+phase,z/.18);
      else if(axis==='floor')texcoords.push(x/.183+phase,z/.194+phase*.37);
      else if(axis==='long')texcoords.push(x/.036+phase,(y+z)/.090);
      else texcoords.push(z/.052+phase,(y+x)/.090);
    }
  }
  const up=new THREE.Vector3(0,1,0),down=new THREE.Vector3(0,-1,0);
  const topL=halfL-roll,topW=halfW-roll;
  const zs=(w)=>[-w,-halfW+binding,halfW-binding,w];
  const upper=zs(topW),full=zs(halfW),bottom=zs(halfW-foot);
  for(let i=0;i<3;i++){
    const patch=i===1?0:1;
    quad([-topL,thick,upper[i]],[-topL,thick,upper[i+1]],[topL,thick,upper[i+1]],[topL,thick,upper[i]],patch,'floor',up);
    for(const end of [-1,1]){
      const toward=new THREE.Vector3(end,0,0),x=end*halfL,xt=end*topL;
      quad([xt,thick,upper[i]],[xt,thick,upper[i+1]],[x,thick-lip,full[i+1]],[x,thick-lip,full[i]],patch,'end',toward);
      const shortType=i===1?2:1;
      quad([x,thick-lip,full[i]],[x,thick-lip,full[i+1]],[x,.009,full[i+1]],[x,.009,full[i]],shortType,'end',toward);
      quad([x,.009,full[i]],[x,.009,full[i+1]],[x,.003,full[i+1]],[x,.003,full[i]],i===1?3:1,'end',toward);
      quad([x,.003,full[i]],[x,.003,full[i+1]],[end*(halfL-foot),0,bottom[i+1]],[end*(halfL-foot),0,bottom[i]],3,'end',toward);
    }
  }
  for(const end of [-1,1]){
    const z=end*halfW,zt=end*topW,zb=end*(halfW-foot),toward=new THREE.Vector3(0,0,end);
    quad([-topL,thick,zt],[topL,thick,zt],[halfL,thick-lip,z],[-halfL,thick-lip,z],1,'long',toward);
    quad([-halfL,thick-lip,z],[halfL,thick-lip,z],[halfL,.004,z],[-halfL,.004,z],1,'long',toward);
    quad([-halfL,.004,z],[halfL,.004,z],[halfL-foot,0,zb],[-halfL+foot,0,zb],3,'long',toward);
  }
  quad([-halfL+foot,0,-halfW+foot],[halfL-foot,0,-halfW+foot],[halfL-foot,0,halfW-foot],[-halfL+foot,0,halfW-foot],3,'floor',down);
}

// Batch by room and material, independent of how many mats a room contains.
function layMats(k,parent,materials,name,{x,z,w,d},nx,nz,layout){
  const room=new THREE.Group();room.name=name+' tatami';parent.add(room);
  k.box(room,x+w/2,.342,z+d/2,w,.036,d,'#857758').name='Tatami fitted subfloor';
  const batch=()=>({positions:[],colors:[],texcoords:[]});
  const buffers={rush:batch(),heri:batch()},seam=.002;
  layout.forEach(([col,row,cols,rows],i)=>{
    const a=cols*w/nx,b=rows*d/nz,across=cols>rows;
    appendMat(buffers,x+(col+cols/2)*w/nx,z+(row+rows/2)*d/nz,
      (across?a:b)-seam,(across?b:a)-seam,across,i);
  });
  for(const [key,{positions,texcoords,colors}] of Object.entries(buffers)){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(texcoords,2));
    if(colors.length)geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,materials[key]);
    mesh.name=room.name+' '+key;mesh.position.y=.360;mesh.receiveShadow=true;room.add(mesh);
  }
}

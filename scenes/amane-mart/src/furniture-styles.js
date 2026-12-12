import * as THREE from 'three';

// Each row is a palette for specific, already modeled surfaces, including
// the seat and back, contrasting rails, piping, drawer pulls and placemats.
// Named canvas prints are repainted in place, including during previews.
const groups={
  'bedroom.bed':{
    original:'c49a85 bdc5b1 ad8d70 bfa180',
    default:'c49a85 7c8668 825232 ad7249',
    indigo:'354d68 587d95 805939 9c734e',camellia:'923938 b64943 8e4d31 b06b47'
  },
  'living.sofa':{
    original:'a8ac8c b5b79c c98968 d9b08a a98566 957251 bb9876',
    default:'c08245 e3b46e a23f2a e9b777 765133 673621 a7673e',
    sage:'577964 789680 d5b665 f6dfa9 94664b 865944 b98763',
    persimmon:'b94f36 d36b39 36606a 7baba3 76412f 633e35 965137'
  },
  'bedroom.wardrobe':{
    original:'aa805e 725441 c7a47b b38b64 e2d2ae c4a783 90694d 88674f b8926a c5a179 b68c65 bb9770 ac845f',
    walnut:'6a3e34 452925 955740 8c543c d6ad75 a27054 532e24 542f29 784631 8c533b 643b31 925b43 693d30',
    paper:'d1af79 bf925a e6cfa7 c49969 f6eacb b48d5b be945d ddc193 ebdab4 d7bb8f e4c99b e4c798 af8452'
  },
  'living.rug':{original:'596973',pine:'41594b',sakura:'a36b65'},
  'living.coffeeTable':{
    original:'b07154 ab7853 785045 62887b',plum:'7b4b3b 81553e 512d26 566583',moss:'ab916d caa678 81644c b36345'
  },
  'dining.dining':{
    original:'cdb397 b28f70 576e75 bd9776 477477 7f5c49 996e54 bc9671',
    chestnut:'9a6044 7f4e39 973b32 863935 96392b 4e3027 6b3832 936047',
    ash:'e1c698 d7ae77 385472 627e94 395474 6c827a 3e5467 c7ab80'
  },
  'study.desk':{
    original:'9f785a 926e52 916d50 bd966f b28f70 cdb397 6e8983 477477 317579',
    teak:'744531 603829 6c3e29 915039 844f32 9f7350 7a4027 693325 c58644',
    ink:'54413a 383433 343131 403939 4f4240 6e5547 293f50 9b5738 9a4131'
  }
};
const paper='#f9dfaa';
function circle(c,x,y,r,color){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
}
function flower(c,x,y,r,bg,center){
  for(let i=0;i<5;i++){
    const angle=-Math.PI/2+i*Math.PI*.4;
    circle(c,x+Math.cos(angle)*r*.56,y+Math.sin(angle)*r*.56,r*.5,bg);
  }
  circle(c,x,y,r*.26,center);
}
function fabric(c,key,w,h){
  const [base,thread,trim]={
    indigo:['#273f5b','#7ca0ab','#172b47'],camellia:['#b64739','#edba85','#742738'],
    pine:['#4c7361','#a6b699','#2e4e46'],sakura:['#cf998c','#e7c1a7','#9b605d'],
    plum:['#9e3942','#dfa178','#542d3c'],moss:['#6a794c','#d3c794','#3e5645']
  }[key];
  c.fillStyle=base;c.fillRect(0,0,w,h);
  c.save();c.strokeStyle=thread;c.lineWidth=2.6;
  for(let j=-1;j<13;j++)for(let i=-1;i<12;i++){
    const x=i*64+(j%2)*32,y=j*56;
    if(key==='indigo'){
      c.beginPath();c.arc(i*60,j*60,42.4,0,Math.PI*2);c.stroke();
      if((i+j)%2===0)circle(c,i*60,j*60,3.6,paper);
    }else if(key==='pine'){
      for(const r of [8,16,24,32]){
        c.beginPath();c.arc(x,y*.64,r,Math.PI,Math.PI*2);c.stroke();
      }
    }else if(key==='moss'){
      if(i===0){c.globalAlpha=.4;c.fillStyle=thread;c.fillRect(0,y,w,18);c.fillRect(y,0,18,h);
        c.fillStyle=trim;c.fillRect(0,y+26,w,5);c.fillRect(y+26,0,5,h);}
    }else{
      const spring=key==='sakura';
      if(!spring){
        c.fillStyle=key==='camellia'?'#4c6451':trim;
        c.beginPath();c.ellipse(x+14,y-12,15,7,-.65,0,Math.PI*2);c.fill();
      }
      flower(c,x,y,(i+j)%3===0?17:10,(i+j)%2===0?'#ffedc8':thread,spring?trim:'#e7973c');
    }
  }
  c.restore();
  const rug=key==='pine'||key==='sakura';
  if(rug){
    for(const x of [0,w-54]){
      c.fillStyle=trim;c.fillRect(x,0,54,h);
      c.fillStyle=paper;for(const dx of [6,42,48])c.fillRect(x+dx,0,2,h);
      for(let y=10;y<h+15;y+=24)flower(c,x+24,y,7,thread,trim);
    }
  }else{
    c.fillStyle=trim;c.fillRect(0,h*.8,w,h*.20);
    c.fillStyle=paper;for(const dy of [.81,.83,.964])c.fillRect(0,h*dy,w,3);
    for(let x=18;x<w;x+=36)flower(c,x,h*.902,9,thread,paper);
  }
  c.globalAlpha=.09;
  for(let i=0;i<h;i+=3){c.fillStyle=i%2?'#fdf2d6':'#291719';c.fillRect(0,i,w,1);}
  c.globalAlpha=1;
}
const timber={walnut:'#6c3c2d',paper:'#eddbae',teak:'#94583a',ink:'#423b3c',chestnut:'#915035',ash:'#e2c393',plum:'#906043',moss:'#d9b681'};
function grain(c,key,w,h,name){
  const vertical=name==='quarter sawn cedar';
  c.fillStyle=timber[key];c.fillRect(0,0,w,h);
  if(key==='paper'&&vertical){
    c.fillStyle='#a27748';
    for(let i=1;i<4;i++)c.fillRect(w*i/4,0,5,h);
    for(let i=1;i<9;i++)c.fillRect(0,h*i/9,w,5);
    c.fillStyle='#87643c';c.fillRect(0,h*.72,w,h*.28);
  }else{
    c.save();if(vertical){c.transform(0,1,1,0,0,0);[w,h]=[h,w];}
    for(let i=0;i<h/3+1;i++){
      const y=i*3;
      c.strokeStyle=i%3?'rgba(42,22,18,.15)':'rgba(255,230,188,.21)';
      c.lineWidth=i%5===0?2:1;c.beginPath();c.moveTo(0,y);
      c.bezierCurveTo(w*.25,y+10*Math.sin(.13*i),w*.73,y+8*Math.cos(i*.27),w,y);c.stroke();
    }
    if(name==='chestnut under desk lamp'){
      const light=c.createRadialGradient(103,151,3,103,151,148);
      light.addColorStop(0,'rgba(255,215,140,.65)');light.addColorStop(1,'rgba(255,187,99,0)');
      c.fillStyle=light;c.fillRect(0,0,w,h);
    }
    c.restore();
  }
}
const clothNames=new Set(['apricot hinoki quilt','woven cotton runner','kotatsu indigo wave']);
const woodNames=new Set(['quarter sawn cedar','chestnut under desk lamp','chestnut grain']);

function bindPrint(mesh){
  const source=mesh.material.map,name=source.name;
  if(!clothNames.has(name)&&!woodNames.has(name))return null;
  // The default floor has no rug. Reuse this single canvas on demand.
  if(name==='woven cotton runner')return key=>{
    if(key==='default')return;
    const canvas=source.image;
    fabric(canvas.getContext('2d'),key,canvas.width,canvas.height);
    source.needsUpdate=true;
  };
  const canvas=document.createElement('canvas');
  canvas.width=source.image.width;canvas.height=source.image.height;
  const map=source.clone();map.source=new THREE.Source(canvas);map.needsUpdate=true;
  const material=mesh.material;
  material.map=map;if(material.emissiveMap===source)material.emissiveMap=map;
  return key=>{
    const c=canvas.getContext('2d');c.save();
    if(key==='default')c.drawImage(source.image,0,0);
    else (clothNames.has(name)?fabric:grain)(c,key,canvas.width,canvas.height,name);
    c.restore();map.needsUpdate=true;
  };
}

// Bind after batching. Recolour only the matching vertices, never the shared
// scene material. A removable rug changes the hit area, never the seat height.
export function createFurnitureStyles(getObject,onGeometryChange){
  const bindings=new Map(),applied={};
  for(const [id,group] of Object.entries(groups)){
    const root=getObject(id);if(!root)continue;
    const painters=[],base=group.original.split(' '),tint=new THREE.Color();
    if(id==='living.rug'){
      const runner=root.getObjectByName('Kotatsu runner'),seat=root.getObjectByName('Kotatsu zabuton');
      painters.push((_,key)=>{
        const show=key!=='default';
        if(runner.visible===show)return;
        runner.visible=show;
        // Compress only the underside of the cushion against the woven rug.
        const baseY=show?.023:0;
        seat.scale.z=(.090-baseY)/.090;seat.position.y=(.090+baseY)/2;
        onGeometryChange?.();
      });
    }
    root.traverse(mesh=>{
      if(!mesh.isMesh)return;
      if(mesh.material.map){
        const draw=bindPrint(mesh);if(draw)painters.push((_,key)=>draw(key));return;
      }
      const attr=mesh.geometry.attributes.color;
      if(attr&&mesh.material.vertexColors){
        const slots=new Map();
        for(let i=0;i<attr.count;i++){
          const offset=base.indexOf(tint.fromBufferAttribute(attr,i).getHexString());
          if(offset<0)continue;
          if(!slots.has(offset))slots.set(offset,[]);
          slots.get(offset).push(i);
        }
        if(slots.size)painters.push(colors=>{
          for(const [offset,indices] of slots){
            const {r,g,b}=colors[offset];
            for(const i of indices)attr.setXYZ(i,r,g,b);
          }
          attr.needsUpdate=true;
        });
      }else if(mesh.material.color){
        const offset=base.indexOf(mesh.material.color.getHexString());
        if(offset!==-1){mesh.material=mesh.material.clone();painters.push(colors=>mesh.material.color.copy(colors[offset]));}
      }
    });
    bindings.set(id,key=>{
      const colors=(group[key]??group.original).split(' ').map(v=>new THREE.Color('#'+v));
      for(const draw of painters)draw(colors,key);
      root.userData.styleId=key;
    });
  }
  function apply(styles={}){
    let changed=false;
    for(const [id,paint] of bindings){
      const value=styles?.[id];
      const style=typeof value==='string'&&value!=='original'&&Object.hasOwn(groups[id],value)?value:'default';
      if(style===applied[id])continue;
      paint(style);applied[id]=style;changed=true;
    }
    return changed;
  }
  apply();
  return {apply,get:()=>({...applied})};
}
